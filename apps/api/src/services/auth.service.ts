import {
  HANDOFF_TTL_MS,
  RATE_MAGIC_LINK_PER_EMAIL,
  SESSION_TOUCH_INTERVAL_MS,
  type SessionKind,
} from '@gobbit/shared';
import type { RegistrationMode } from '@gobbit/shared/auth';
import type { Language } from '@gobbit/shared/i18n';
import type { DbTx, DeckInviteLinkRow, DeckRow, MagicLinkRow, SessionRow } from '@gobbit/db';
import type { DeckInvitesRepo } from '../repositories/deck-invites.repo';
import { inviterStillOwner } from '../access/inviter';
import type { AcceptUser, InviteAcceptResult } from '../repositories/invite-links.repo';
import type { Env } from '../env';
import type { GoogleClient } from '../google/client';
import { checkIdToken, codeChallenge, newCodeVerifier, newNonce, newState } from '../google/claims';
import type { GoogleSignInRepo } from '../repositories/google-sign-in.repo';
import type { Mailer } from '../mail/mailer';
import { setPasswordEmail, signInEmail } from '../mail/templates';
import { hashPassword } from '../auth/password-hash';
import type { PasswordCredentialsRepo } from '../repositories/password-credentials.repo';
import type { SessionsRepo } from '../repositories/sessions.repo';
import type { MagicLinksRepo } from '../repositories/magic-links.repo';
import type { MembershipsRepo } from '../repositories/memberships.repo';
import type { DecksRepo } from '../repositories/decks.repo';
import type { DeckDomainsRepo } from '../repositories/deck-domains.repo';
import type { createWaitlistRepo } from '../repositories/waitlist.repo';
import type { PlatformAdmins } from '../access/platform-admin';
import { lockAddress, type UsersRepo } from '../repositories/users.repo';
import type { Authenticated, CredentialSource, UserIdentity, ResolvedHost } from '../types';
import { resolveDeck } from '../lib/resolve-deck';
import { heldRole } from '../access/authorize';
import { generateToken, hashesEqual, hashToken } from '../lib/tokens';
import { rateKeys } from '../lib/rate-window';
import { safeNextPath } from '../lib/next-path';
import {
  cookieSessionRequired,
  gone,
  notFound,
  passwordLinkMainOnly,
  rateLimited,
  sessionInvalid,
} from '../errors/http-errors';
import { findPgError } from '../errors/pg-error-map';
import {
  AccountClosed,
  normalizeEmail,
  RegistrationClosed,
  type UsersService,
} from './users.service';
import type { ReaderLanguageDoor } from './reader-language.events';
import type { RateLimitService } from './rate-limit.service';
import type { WaitlistService } from './waitlist.service';
import { lineSink } from '../lib/logger';
import type { LogHash } from '../lib/log-hash';
import { decisionLogger, type DecisionLogger } from '../lib/decision-event';
import {
  AUTH_DECISION_LEVELS,
  PASSWORD_SET_REASONS,
  type AuthDecisions,
  type CallbackFailureReason,
  type HandoffRefusal,
  type GOOGLE_CALLBACK_REASONS,
  type GOOGLE_IDENTITY_RESULTS,
} from './auth.events';
import { DECK_INVITE_DECISION_LEVELS, type DeckInviteDecisions } from './deck-invites.events';
import type { SecondStepDecisions } from './second-step.events';

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

/** D222: `closed` = a `sign_in` link for an email with no user while the mode is `waitlist`. */
export type MagicLinkFailureReason = CallbackFailureReason;

/** A magic link that can't be consumed; the route decides between redirect and problem (D26). */
export class MagicLinkFailure extends Error {
  constructor(
    public readonly reason: MagicLinkFailureReason,
    /** Set for an invite door's refusal: the `deck_invite.open` reason (D531 `inviter_gone`). */
    public readonly openReason?: DeckInviteOpenReason,
    /** Set for a waitlist door's refusal: the `waitlist.registered` event to record. */
    public readonly waitlistRefusal?: { entryId: string; reason: WaitlistRefusal },
  ) {
    super(`Magic link ${reason}`);
    this.name = 'MagicLinkFailure';
  }
}

/** 065: a password request whose link is not one for it (D647, D648). */
class PasswordLinkRefusal extends Error {
  constructor(public readonly reason: 'invalid' | 'wrong_kind' | 'address_mismatch') {
    super(`Password link ${reason}`);
  }
}

type GoogleReason = (typeof GOOGLE_CALLBACK_REASONS)[number] | 'unknown_address';

/**
 * A Google trip that ends without a session. `reason` is the decision-event reason;
 * `errorReason` is the `/auth/error` code the route redirects to (058 contract).
 * `unknown_address` is a branch, not a failure: the registration half handles it (US2).
 */
export class GoogleSignInFailure extends Error {
  constructor(
    public readonly reason: GoogleReason,
    public readonly errorReason: string,
  ) {
    super(`Google sign-in ${reason}`);
    this.name = 'GoogleSignInFailure';
  }
}

type WaitlistRefusal = 'expired' | 'removed' | 'inviter_gone';
type DeckInviteOpenReason = Extract<DeckInviteDecisions['deck_invite.open']['reason'], string>;

/** D587: a door's adoption, recorded once its transaction commits. */
type Adoption = { outcome: 'set' | 'kept'; deckId: string; door: ReaderLanguageDoor };

/**
 * Why `consume` returned nothing, from the row it couldn't update (D23). D505: an expired link
 * whose invite was re-sent after the link was made is `replaced`.
 */
export function classifyMagicLinkFailure(
  row: (Pick<MagicLinkRow, 'usedAt'> & { createdAt?: Date }) | null,
  invitedAt?: Date | null,
): MagicLinkFailureReason {
  if (!row) return 'invalid';
  if (row.usedAt) return 'used';
  return invitedAt && row.createdAt && invitedAt > row.createdAt ? 'replaced' : 'expired';
}

export type AuthEnv = Pick<
  Env,
  | 'API_URL'
  | 'MAGIC_LINK_TTL_MINUTES'
  | 'SESSION_TTL_DAYS'
  | 'MAGIC_LINK_PER_IP_PER_HOUR'
  | 'CALLBACK_PER_IP_PER_HOUR'
  | 'GOOGLE_CLIENT_ID'
  | 'GOOGLE_ISSUER_URL'
> &
  Partial<Pick<Env, 'APP_URL'>>;

/** The repositories a magic-link callback reads and writes, bound to one transaction (Phase 3B). */
export interface CallbackRepos {
  sessions: SessionsRepo;
  magicLinks: MagicLinksRepo;
  memberships: MembershipsRepo;
  decks: DecksRepo;
  users: UsersRepo;
  google: GoogleSignInRepo;
  credentials: Pick<PasswordCredentialsRepo, 'findForUpdate' | 'upsert'>;
  usersService: UsersService;
  /** 055: the transaction handle the deck-invite repo and address lock need (D505). */
  tx: DbTx;
  deckInvites: DeckInvitesRepo;
  waitlist: ReturnType<typeof createWaitlistRepo>;
  /** 052: accept an invite link inside this transaction. */
  acceptInvite: (v: {
    by: { id: string };
    user: (link: DeckInviteLinkRow) => Promise<AcceptUser>;
    now: Date;
  }) => Promise<InviteAcceptResult>;
}

/** Runs `fn` with repos bound to one transaction; a throw from `fn` rolls every write back. */
export type CallbackTransaction = <T>(fn: (repos: CallbackRepos) => Promise<T>) => Promise<T>;

export function createAuthService(deps: {
  env: AuthEnv;
  now: () => Date;
  mailer: Mailer;
  sessions: SessionsRepo;
  magicLinks: MagicLinksRepo;
  transaction: CallbackTransaction;
  /** 062 D601: who may be handed off to which deck host. */
  handoff: {
    decks: Pick<DecksRepo, 'findById' | 'findBySlug' | 'findDefaultForAccount'>;
    memberships: Pick<MembershipsRepo, 'findActive'>;
    domains: Pick<DeckDomainsRepo, 'findByDeck'>;
  };
  rateLimits: RateLimitService;
  /** D222: the request-time gate looks users up and lists unknown emails. */
  usersService: Pick<UsersService, 'findExisting' | 'isClosed' | 'recordLanguageAdopted'>;
  waitlist: Pick<WaitlistService, 'join'>;
  /** 052: tells whether an invite token still waits (D472). */
  deckInvites: Pick<DeckInvitesRepo, 'waitingFor'>;
  /** D531: the inviter of a deck invite still resolves to owner of its deck. */
  inviterStillOwner: (inviterId: string | null, deckId: string) => Promise<boolean>;
  /** D531: a waitlist invite works only while its admin is still a platform admin. */
  platformAdmins: Pick<PlatformAdmins, 'is'>;
  /** D512: an unknown address with an unexpired invited entry may ask for a link. */
  waitlistEntries: Pick<ReturnType<typeof createWaitlistRepo>, 'findInvitedUnexpired'>;
  invites: {
    findWaiting(token: string): Promise<{ id: string; language: Language } | null>;
    recordJoin(
      r: { result: string; link: { id: string; deckId: string } | null },
      ctx: { userId: string; requestId: string; via: 'sign_in' },
    ): void;
  };
  /** 058: absent when Google sign-in is off. */
  googleClient?: GoogleClient;
  googleSignIns: GoogleSignInRepo;
  mode: RegistrationMode;
  logHash: LogHash;
  decisions?: DecisionLogger<
    AuthDecisions & DeckInviteDecisions & Pick<SecondStepDecisions, 'auth.second_step_change'>
  >;
  log?: (message: string, err?: unknown) => void;
}) {
  const { env, now, mailer, sessions, magicLinks, transaction, log = lineSink('auth') } = deps;
  const { logHash, mode } = deps;
  const decisions =
    deps.decisions ??
    decisionLogger<
      AuthDecisions & DeckInviteDecisions & Pick<SecondStepDecisions, 'auth.second_step_change'>
    >('auth', {
      levels: { ...AUTH_DECISION_LEVELS, ...DECK_INVITE_DECISION_LEVELS },
    });
  const sessionTtlMs = env.SESSION_TTL_DAYS * DAY_MS;

  async function openSessionWith(
    sessionsRepo: SessionsRepo,
    userId: string,
    kind: SessionKind,
    userAgent: string | null,
    domainId: string | null = null,
    secondStepAt: Date | null = null,
  ): Promise<{ token: string; session: SessionRow }> {
    const token = generateToken();
    const at = now();
    const session = await sessionsRepo.create({
      userId,
      tokenHash: hashToken(token),
      kind,
      expiresAt: new Date(at.getTime() + sessionTtlMs),
      userAgent,
      now: at,
      domainId,
      secondStepAt,
    });
    return { token, session };
  }

  /** `repo` lets a caller open the session inside its own transaction. */
  const openSession = (
    userId: string,
    kind: SessionKind,
    userAgent: string | null,
    repo: SessionsRepo = sessions,
  ) => openSessionWith(repo, userId, kind, userAgent);

  /** D531: an invite is its inviter's delegated authority; gone once they can't invite. */
  const inviterGone = async (r: CallbackRepos, inviterId: string | null, deck: DeckRow) =>
    !(await inviterStillOwner(r, inviterId, deck));

  const refuse = (reason: MagicLinkFailureReason, open: DeckInviteOpenReason): never => {
    throw new MagicLinkFailure(reason, open);
  };

  /** D587: joining a Hebrew deck by invite; call only when this sign-in accepted the membership. */
  async function adopt(
    r: CallbackRepos,
    deck: { id: string; language: string },
    userId: string,
    door: ReaderLanguageDoor,
  ): Promise<Adoption | undefined> {
    if (deck.language !== 'he') return undefined;
    const outcome = await r.usersService.adoptInviteLanguage(r, userId);
    return { outcome, deckId: deck.id, door };
  }

  function recordAdoption(
    { outcome, ...adoption }: Adoption,
    userId: string,
    requestId: string,
  ): void {
    deps.usersService.recordLanguageAdopted(outcome, { ...adoption, userId, requestId });
  }

  /** D533: a membership-bound invite signs in the person it was made for and accepts it. */
  async function inviteUser(
    r: CallbackRepos,
    membershipId: string,
  ): Promise<{ user: UserIdentity; membershipId: string; adopted?: Adoption }> {
    const membership = await r.memberships.findById(membershipId);
    if (!membership || membership.deletedAt) return refuse('invite_gone', 'cancelled');
    const deck = await r.decks.findById(membership.deckId);
    if (!deck || deck.deletedAt) return refuse('invite_gone', 'deck_gone');
    if (membership.expiresAt && membership.expiresAt <= now()) return refuse('expired', 'expired');
    if (await inviterGone(r, membership.invitedBy, deck)) {
      return refuse('invite_gone', 'inviter_gone');
    }
    const user = await r.users.findById(membership.userId);
    if (!user) throw new MagicLinkFailure('invalid');
    const joined = await r.memberships.accept(membership.id, now());
    const adopted = joined ? await adopt(r, deck, user.id, 'membership_invite') : undefined;
    return { user, membershipId, adopted };
  }

  /** D505 steps 2-5 for a link that still points at its invite; the address lock is already held. */
  async function deckInviteUser(
    r: CallbackRepos,
    row: MagicLinkRow,
    requestId: string,
  ): Promise<{
    user: UserIdentity;
    created: boolean;
    next: string;
    inviteId: string;
    converted: Awaited<ReturnType<DeckInvitesRepo['convertForAddress']>>;
    adopted?: Adoption;
  }> {
    const invite = await r.deckInvites.lockById(r.tx, row.deckInviteId!);
    // A converted invite skipped as already_member (no membership id) still lands the member.
    if (!invite || invite.cancelledAt || invite.membershipId) {
      return refuse('invite_gone', 'cancelled');
    }
    const deck = await r.decks.findById(invite.deckId);
    if (!deck || deck.deletedAt) return refuse('invite_gone', 'deck_gone');
    if (invite.expiresAt <= now()) return refuse('expired', 'expired');
    if (await inviterGone(r, invite.invitedBy, deck)) return refuse('invite_gone', 'inviter_gone');

    let created = false;
    let user = await r.usersService.findExisting(row.email);
    if (!user) {
      if (invite.convertedAt) return refuse('invite_gone', 'cancelled');
      try {
        ({ user } = await r.usersService.register(row.email, 'deck_invite', {
          requestId,
          actorId: invite.invitedBy ?? undefined,
        }));
        created = true;
      } catch (err) {
        if (err instanceof RegistrationClosed || err instanceof AccountClosed) {
          throw new MagicLinkFailure('closed');
        }
        throw err;
      }
    }
    const converted = invite.convertedAt
      ? []
      : await r.deckInvites.convertForAddress(r.tx, {
          email: row.email,
          userId: user.id,
          now: now(),
        });
    const membershipId =
      converted.find((c) => c.inviteId === invite.id)?.membershipId ??
      (await r.memberships.findActive(deck.id, user.id))?.id;
    if (!membershipId) {
      if (invite.convertedAt) return refuse('invite_gone', 'cancelled');
      throw new MagicLinkFailure('invalid');
    }
    const joined = await r.memberships.accept(membershipId, now());
    const adopted = joined ? await adopt(r, deck, user.id, 'deck_invite') : undefined;
    return { user, created, next: `/d/${deck.slug}`, inviteId: invite.id, converted, adopted };
  }

  /** D510: a waitlist invite link registers (or signs in) its address and takes the ride-along. */
  async function waitlistUser(
    r: CallbackRepos,
    row: MagicLinkRow,
    requestId: string,
  ): Promise<{
    user: UserIdentity;
    created: boolean;
    next: string;
    entryId: string;
    adopted?: Adoption;
  }> {
    const entryId = row.waitlistEntryId!;
    const refuseEntry = (reason: MagicLinkFailureReason, why: WaitlistRefusal): never => {
      throw new MagicLinkFailure(reason, undefined, { entryId, reason: why });
    };
    const entry = await r.waitlist.lockById(entryId);
    if (!entry || entry.status !== 'invited') return refuseEntry('invite_gone', 'removed');
    if (entry.inviteExpiresAt && entry.inviteExpiresAt <= now()) {
      return refuseEntry('expired', 'expired');
    }
    const admin = entry.invitedBy ? await r.users.findById(entry.invitedBy) : null;
    if (!admin || !deps.platformAdmins.is(admin)) return refuseEntry('invite_gone', 'inviter_gone');

    let user = await r.usersService.findExisting(row.email);
    let created = false;
    if (!user) {
      try {
        ({ user, created } = await r.usersService.register(row.email, 'waitlist_invite', {
          requestId,
          actorId: admin.id,
        }));
      } catch (err) {
        if (err instanceof RegistrationClosed || err instanceof AccountClosed) {
          throw new MagicLinkFailure('closed');
        }
        throw err;
      }
    }
    let invite = entry.deckInviteId ? await r.deckInvites.findById(entry.deckInviteId) : null;
    if (invite && !invite.cancelledAt && !invite.convertedAt) {
      await r.deckInvites.convertForAddress(r.tx, {
        email: row.email,
        userId: user.id,
        now: now(),
      });
      invite = await r.deckInvites.findById(invite.id);
    }
    const membership = invite?.membershipId
      ? await r.memberships.findById(invite.membershipId)
      : null;
    const deck =
      membership && !membership.deletedAt ? await r.decks.findById(membership.deckId) : null;
    await r.usersService.ensurePersonalDeck(user);
    let slug = 'me';
    let adopted: Adoption | undefined;
    if (membership && deck && !deck.deletedAt) {
      const joined = await r.memberships.accept(membership.id, now());
      slug = deck.slug;
      if (joined) adopted = await adopt(r, deck, user.id, 'waitlist_invite');
    }
    const markedId = created
      ? null
      : await r.waitlist.markRegistered(r.tx, { email: row.email, now: now() });
    return { user, created, next: `/d/${slug}`, entryId: markedId ?? '', adopted };
  }

  /**
   * Phase 3B: the personal deck must exist before the session opens. A failure is logged and
   * fails the sign-in (the transaction rolls back, so the link stays usable for a retry).
   */
  async function ensureOnboarding(usersService: UsersService, user: UserIdentity): Promise<void> {
    try {
      await usersService.ensurePersonalDeck(user);
    } catch (err) {
      log('onboarding failed', err);
      throw new MagicLinkFailure('onboarding');
    }
  }

  /** D222: the user a `sign_in` link signs in; registering a new one may be `closed`. */
  async function signInUser(
    r: CallbackRepos,
    email: string,
    requestId: string,
    closedReason: MagicLinkFailureReason = 'closed',
    method: 'mail' | 'google' = 'mail',
  ): Promise<{ user: UserIdentity; created: boolean; via?: string }> {
    const existing = await r.usersService.findExisting(email);
    if (existing) return { user: existing, created: false };
    // D512: an unknown address with a live invite (deck invite or waitlist entry, newest first)
    // registers as its invitee; nothing is accepted. A ride-along counts as its entry.
    await lockAddress(r.tx, email);
    const entry = await r.waitlist.findInvitedUnexpired(email, now());
    const adminOk = !!entry && deps.platformAdmins.is({ email: entry.inviterEmail ?? '' });
    const candidates: { at: Date; via: 'deck_invite' | 'waitlist_invite'; by: string | null }[] =
      [];
    if (entry && adminOk) {
      candidates.push({
        at: entry.invitedAt ?? entry.createdAt,
        via: 'waitlist_invite',
        by: entry.invitedBy,
      });
    }
    for (const inv of await r.deckInvites.waitingFor(email, now())) {
      if (entry && inv.id === entry.deckInviteId) continue;
      const deck = await r.decks.findById(inv.deckId);
      if (deck && !(await inviterGone(r, inv.invitedBy, deck))) {
        candidates.push({ at: inv.invitedAt, via: 'deck_invite', by: inv.invitedBy });
      }
    }
    candidates.sort((a, b) => b.at.getTime() - a.at.getTime());
    const pick = candidates[0];
    try {
      const via = pick?.via ?? 'open_sign_in';
      const res = await r.usersService.register(email, via, {
        requestId,
        ...(pick && { actorId: pick.by ?? undefined }),
        ...(method !== 'mail' && { method }),
      });
      return { ...res, via };
    } catch (err) {
      if (err instanceof RegistrationClosed) throw new MagicLinkFailure(closedReason);
      // Google shows its own closed error page (D572).
      if (err instanceof AccountClosed && method === 'mail')
        throw new MagicLinkFailure(closedReason);
      throw err;
    }
  }

  /** 052: a link made for an invite joins the deck; a stopped one signs in only (D472). */
  async function inviteLinkUser(
    r: CallbackRepos,
    row: Pick<MagicLinkRow, 'email' | 'inviteLinkId' | 'next'>,
    requestId: string,
    method: 'mail' | 'google' = 'mail',
  ): Promise<{
    user: UserIdentity;
    created: boolean;
    next: string | null;
    join: InviteAcceptResult;
    adopted?: Adoption;
  }> {
    let registered: { user: UserIdentity; created: boolean } | undefined;
    // D505: the address lock comes before the link row is locked, like the deck-invite door.
    await lockAddress(r.tx, row.email);
    const res = await r.acceptInvite({
      by: { id: row.inviteLinkId! },
      now: now(),
      user: async (link) => {
        registered =
          (await r.usersService
            .findExisting(row.email)
            .then((u) => u && { user: u, created: false })) ||
          (await r.usersService
            .register(row.email, 'link_invite', {
              requestId,
              actorId: link.createdBy ?? undefined,
              ...(method !== 'mail' && { method }),
            })
            .catch((err) => {
              throw err instanceof AccountClosed && method === 'mail'
                ? new MagicLinkFailure('invalid')
                : err;
            }));
        return registered.user;
      },
    });
    if (registered) {
      const slug = 'deck' in res ? res.deck.slug : null;
      const adopted =
        res.result === 'accepted'
          ? await adopt(r, res.deck, registered.user.id, 'link_invite')
          : undefined;
      return { ...registered, next: slug && `/d/${slug}`, join: res, adopted };
    }
    if ('deck' in res) {
      const user = (await r.usersService.findExisting(row.email))!;
      return { user, created: false, next: `/d/${res.deck.slug}`, join: res };
    }
    const joinNext = res.link ? `/join?t=${encodeURIComponent(res.link.token)}` : row.next;
    return {
      ...(await signInUser(
        r,
        row.email,
        requestId,
        method === 'mail' ? 'invite_gone' : 'closed',
        method,
      )),
      next: joinNext,
      join: res,
    };
  }

  async function consume(input: {
    token: string;
    userAgent: string | null;
    requestId: string;
    host?: ResolvedHost;
    /** 065: set this password together with the use of the link. */
    password?: { email: string; hash: string };
  }): Promise<{
    token: string;
    next: string | null;
    user: UserIdentity;
    created: boolean;
    passwordSet?: { replaced: boolean; sessionsRevoked: number; devicesForgotten: number };
  }> {
    const { password } = input;
    const tokenHash = hashToken(input.token);
    const hostDeck = input.host?.kind === 'deck' ? input.host : null;
    let handoffDomain: string | null = null;
    let join: InviteAcceptResult | undefined;
    let opened: { inviteId?: string; membershipId?: string; registered: boolean } | undefined;
    let converted: Awaited<ReturnType<DeckInvitesRepo['convertForAddress']>> = [];
    let waitlistMarked: string | undefined;
    let adopted: Adoption | undefined;
    const out = await transaction(async (r) => {
      join = undefined;
      opened = undefined;
      converted = [];
      waitlistMarked = undefined;
      adopted = undefined;
      // D505: the address lock comes before the link is touched, so a concurrent conversion
      // (which re-points unused links) never waits on a row we hold while we wait on the lock.
      let peek = await r.magicLinks.findByTokenHash(tokenHash);
      // 065 D647: the two kinds of link never stand in for each other, and neither is used up.
      if (password) {
        if (!peek) throw new PasswordLinkRefusal('invalid');
        if (!peek.setsPassword) throw new PasswordLinkRefusal('wrong_kind');
        if (peek.email !== password.email) throw new PasswordLinkRefusal('address_mismatch');
        // D653: two password links of one address must not wait on each other's rows; re-read,
        // so the loser is classified by what the winner left.
        await lockAddress(r.tx, peek.email);
        peek = await r.magicLinks.findByTokenHash(tokenHash);
      } else if (peek?.setsPassword) {
        throw new MagicLinkFailure('invalid');
      }
      handoffDomain = peek?.purpose === 'handoff' ? peek.domainId : null;
      // D600: a link works only on the host it was made for; checked before use, so it stays usable there.
      if (peek && (peek.domainId ?? null) !== (hostDeck?.domainId ?? null)) {
        throw new MagicLinkFailure('wrong_host');
      }
      // D728: a hand-off too, so a removal or reset cannot pass between its use and its session.
      if (peek?.deckInviteId || peek?.waitlistEntryId || handoffDomain) {
        await lockAddress(r.tx, peek!.email);
      }
      const row = await r.magicLinks.consume(tokenHash, now());
      if (!row) {
        let invitedAt: Date | null | undefined;
        if (peek?.purpose === 'invite') {
          const target = peek.membershipId
            ? await r.memberships.findById(peek.membershipId)
            : await r.deckInvites.findById(peek.deckInviteId!);
          // Cancelling expires the links, so a gone invite is told apart here, not as expired.
          const gone = target && ('deletedAt' in target ? target.deletedAt : target.cancelledAt);
          if (!peek.usedAt && gone) throw new MagicLinkFailure('invite_gone', 'cancelled');
          invitedAt = target?.invitedAt;
        }
        if (peek?.waitlistEntryId && !peek.usedAt) {
          const resent = await r.magicLinks.hasNewerForWaitlistEntry(
            peek.waitlistEntryId,
            peek.createdAt,
          );
          if (resent) invitedAt = now();
        }
        const reason = classifyMagicLinkFailure(peek, invitedAt);
        throw new MagicLinkFailure(
          reason,
          peek?.purpose === 'invite' && (reason === 'expired' || reason === 'replaced')
            ? reason
            : undefined,
        );
      }

      let next = row.next;
      let resolved: { user: UserIdentity | null; created: boolean };
      if (row.purpose === 'invite' && row.membershipId) {
        const res = await inviteUser(r, row.membershipId);
        resolved = { user: res.user, created: false };
        adopted = res.adopted;
        opened = { membershipId: res.membershipId, registered: false };
      } else if (row.purpose === 'invite' && row.deckInviteId) {
        const res = await deckInviteUser(r, row, input.requestId);
        resolved = res;
        next = res.next;
        converted = res.converted;
        adopted = res.adopted;
        opened = { inviteId: res.inviteId, registered: res.created };
      } else if (row.purpose === 'invite') {
        resolved = { user: null, created: false };
      } else if (row.purpose === 'handoff') {
        // D601: membership is re-checked now, not trusted from when the link was made.
        const user = await r.usersService.findExisting(row.email);
        const deck = hostDeck ? await r.decks.findById(hostDeck.deckId) : null;
        const role =
          user && deck && !deck.deletedAt
            ? heldRole(user, deck, await r.memberships.findActive(deck.id, user.id))
            : null;
        if (!user || !role) throw new MagicLinkFailure('not_member');
        resolved = { user, created: false };
      } else if (row.waitlistEntryId && !row.requestedIp) {
        // shortcut: a null requested_ip marks the admin-mailed link (self-requested ones carry the IP); add a column if another mailer appears
        // A link the admin mailed (no request ip); one the person asked for signs in only (D512).
        const res = await waitlistUser(r, row, input.requestId);
        resolved = res;
        next = res.next;
        if (res.entryId) waitlistMarked = res.entryId;
        adopted = res.adopted;
      } else if (row.inviteLinkId) {
        const res = await inviteLinkUser(r, row, input.requestId);
        resolved = res;
        next = res.next;
        join = res.join;
        adopted = res.adopted;
      } else {
        resolved = await signInUser(r, row.email, input.requestId);
      }
      const { user, created } = resolved;
      if (!user) {
        throw new MagicLinkFailure('invalid');
      }

      await ensureOnboarding(r.usersService, user);
      // D653: in this order. Expiring first waits for a hand-off in use, so revoking sees its session.
      let passwordSet:
        { replaced: boolean; sessionsRevoked: number; devicesForgotten: number } | undefined;
      if (password) {
        const replaced = !!(await r.credentials.findForUpdate(user.id));
        await r.credentials.upsert(user.id, password.hash);
        await r.magicLinks.expireUnusedForPasswordSet(row.email, now());
        const ended = await r.sessions.revokeAllForUser(user.id, now());
        passwordSet = {
          replaced,
          sessionsRevoked: ended.sessions,
          devicesForgotten: ended.devices,
        };
      }
      const { token } = await openSessionWith(
        r.sessions,
        user.id,
        'cookie',
        input.userAgent,
        hostDeck?.domainId ?? null,
        // D728: set on hand-off rows only; every other link opens a pending session.
        row.secondStepAt,
      );
      return { token, next, user, created, passwordSet };
    }).catch((err) => {
      if (handoffDomain && err instanceof MagicLinkFailure) {
        decisions.record('auth.handoff', {
          outcome: 'refused',
          reason: err.reason as HandoffRefusal,
          domainId: handoffDomain,
          requestId: input.requestId,
        });
      }
      throw err;
    });
    if (handoffDomain) {
      decisions.record('auth.handoff', {
        outcome: 'accepted',
        userId: out.user.id,
        domainId: handoffDomain,
        requestId: input.requestId,
      });
    }
    if (opened) {
      decisions.record('deck_invite.open', {
        outcome: 'accepted',
        userId: out.user.id,
        requestId: input.requestId,
        ...opened,
      });
      for (const c of converted) {
        decisions.record('deck_invite.convert', {
          outcome: c.outcome,
          reason: c.reason,
          inviteId: c.inviteId,
          membershipId: c.membershipId ?? undefined,
          userId: out.user.id,
          requestId: input.requestId,
        });
      }
    }
    if (waitlistMarked) {
      decisions.record('waitlist.registered', {
        outcome: 'registered',
        entryId: waitlistMarked,
        userId: out.user.id,
        via: 'waitlist_invite',
        requestId: input.requestId,
      });
    }
    if (join) {
      deps.invites.recordJoin(join, {
        userId: out.user.id,
        requestId: input.requestId,
        via: 'sign_in',
      });
    }
    if (adopted) recordAdoption(adopted, out.user.id, input.requestId);
    return out;
  }

  /** 058: one Google trip's second half; the Google call itself runs with no transaction open. */
  async function finishGoogle(input: {
    ip: string;
    userAgent: string | null;
    requestId: string;
    cookieState: string | undefined;
    state: string | undefined;
    code: string | undefined;
    error: string | undefined;
  }): Promise<{ token: string; next: string | null; user: UserIdentity; created: boolean }> {
    const subject = { requestId: input.requestId, ipHash: logHash('ip', input.ip) };
    const fail = (reason: GoogleReason, errorReason = 'google_failed'): never => {
      throw new GoogleSignInFailure(reason, errorReason);
    };
    try {
      const limit = await deps.rateLimits.check(
        rateKeys.googleCallbackIp(input.ip),
        env.CALLBACK_PER_IP_PER_HOUR,
      );
      if (!limit.allowed) fail('per_ip');
      const google = deps.googleClient;
      if (!google) fail('off', 'google_off');
      if (input.error === 'access_denied') fail('denied', 'google_cancelled');
      if (input.error) fail('provider_error');
      if (!input.code) fail('cancelled', 'google_cancelled');
      if (
        !input.state ||
        !input.cookieState ||
        !hashesEqual(hashToken(input.state), hashToken(input.cookieState))
      ) {
        fail('state_mismatch');
      }
      // A fresh clock: the attempt's ten minutes are real time, not the injected one.
      const attempt = await deps.googleSignIns.consumeAttempt(hashToken(input.state!), new Date());
      if (!attempt) fail('replayed');

      let idToken: string;
      try {
        idToken = await google!.exchangeCode({
          code: input.code!,
          verifier: attempt!.codeVerifier,
        });
      } catch (err) {
        log('google token exchange failed', err);
        return fail('provider_error');
      }
      const claims = checkIdToken(idToken, {
        clientId: env.GOOGLE_CLIENT_ID ?? '',
        nonce: attempt!.nonce,
        issuer: env.GOOGLE_ISSUER_URL.replace(/\/+$/, ''),
      });
      if (!claims.ok) {
        return claims.reason === 'unverified'
          ? fail('unverified', 'google_unverified')
          : fail('claims_invalid');
      }
      const email = normalizeEmail(claims.email);

      let identity: (typeof GOOGLE_IDENTITY_RESULTS)[number] = 'matched';
      let join: InviteAcceptResult | undefined;
      let adopted: Adoption | undefined;
      const out = await transaction(async (r) => {
        identity = 'matched';
        join = undefined;
        adopted = undefined;
        let user: UserIdentity | null = null;
        const bySub = await r.google.findIdentityBySubject(claims.sub);
        if (bySub) {
          user = await r.users.findById(bySub.identity.userId);
          if (user && normalizeEmail(user.email) !== email) {
            const other = await r.usersService.findExisting(email);
            if (other && other.id !== user.id) identity = 'mismatch';
          }
        } else {
          const existing = await r.usersService.findExisting(email);
          if (existing) {
            if (await r.google.findIdentityByUser(existing.id)) fail('identity_conflict');
            // A racing second subject for this user trips google_identities_user_uq.
            const linked = await r.google.linkIdentity(existing.id, claims.sub).catch((err) => {
              if (findPgError(err)?.code === '23505') return null;
              throw err;
            });
            if (!linked) fail('identity_conflict');
            identity = 'linked';
            user = existing;
          }
        }
        let via: string | undefined;
        let created = false;
        let next = attempt!.next;
        if (!user) {
          const reg = attempt!.inviteLinkId
            ? await inviteLinkUser(
                r,
                { email, inviteLinkId: attempt!.inviteLinkId, next: attempt!.next },
                input.requestId,
                'google',
              )
            : await signInUser(r, email, input.requestId, 'closed', 'google');
          user = reg.user;
          created = reg.created;
          if ('join' in reg) {
            join = reg.join;
            adopted = reg.adopted;
            next = reg.next;
            via = created ? 'link_invite' : undefined;
          } else via = reg.via;
          // A stale row for this subject (deleted user) is replaced by linkIdentity.
          if (created || !(await r.google.findIdentityByUser(user.id))) {
            await r.google.linkIdentity(user.id, claims.sub);
            identity = 'linked';
          }
        }
        try {
          await ensureOnboarding(r.usersService, user);
        } catch (err) {
          if (err instanceof MagicLinkFailure) fail('onboarding');
          throw err;
        }
        const { token } = await openSessionWith(r.sessions, user.id, 'cookie', input.userAgent);
        return { token, next, user, created, via };
      }).catch(async (err) => {
        // The registration rolled back; the join runs on its own transaction after it.
        if (err instanceof AccountClosed) throw new GoogleSignInFailure('closed', 'closed');
        if (!(err instanceof MagicLinkFailure && err.reason === 'closed')) throw err;
        try {
          await deps.waitlist.join({
            email,
            kind: 'other',
            source: 'sign_in',
            ip: input.ip,
            proven: true,
            skipRateLimits: true,
            requestId: input.requestId,
          });
        } catch (joinErr) {
          log('google waitlist join failed', joinErr);
          throw new GoogleSignInFailure('provider_error', 'google_failed');
        }
        decisions.record('auth.google_callback', { outcome: 'waitlisted', ...subject });
        throw new GoogleSignInFailure('unknown_address', 'waitlisted');
      });
      decisions.record('auth.google_callback', {
        outcome: out.created ? 'registered' : 'signed_in',
        userId: out.user.id,
        created: out.created,
        ...(out.via && { via: out.via }),
        identity,
        ...subject,
      });
      if (join) {
        deps.invites.recordJoin(join, {
          userId: out.user.id,
          requestId: input.requestId,
          via: 'sign_in',
        });
      }
      if (adopted) recordAdoption(adopted, out.user.id, input.requestId);
      return out;
    } catch (err) {
      if (err instanceof GoogleSignInFailure && err.reason !== 'unknown_address') {
        decisions.record('auth.google_callback', {
          outcome: 'failed',
          reason: err.reason,
          ...subject,
        });
      }
      throw err;
    }
  }

  return {
    openSession,

    /**
     * 058: begins one Google trip. Returns Google's authorize URL and the state for the attempt
     * cookie; throws `GoogleSignInFailure` (off, per-IP limit, discovery) for the route to redirect.
     */
    async startGoogle(input: {
      ip: string;
      next?: string;
      invite?: string;
      requestId: string;
    }): Promise<{ url: string; state: string }> {
      const subject = {
        requestId: input.requestId,
        ipHash: logHash('ip', input.ip),
        surface: input.invite ? ('invite' as const) : ('sign_in' as const),
      };
      const refuse = (reason: 'off' | 'per_ip' | 'provider_error', errorReason: string): never => {
        decisions.record('auth.google_start', { outcome: 'refused', reason, ...subject });
        throw new GoogleSignInFailure(reason, errorReason);
      };
      if (!deps.googleClient) refuse('off', 'google_off');
      const limit = await deps.rateLimits.check(
        rateKeys.googleStartIp(input.ip),
        env.MAGIC_LINK_PER_IP_PER_HOUR,
      );
      if (!limit.allowed) refuse('per_ip', 'google_failed');

      const waiting = input.invite ? await deps.invites.findWaiting(input.invite) : null;
      const state = newState();
      const nonce = newNonce();
      const verifier = newCodeVerifier();
      let url: string;
      try {
        url = await deps.googleClient!.authorizeUrl({
          state,
          nonce,
          challenge: codeChallenge(verifier),
        });
        await deps.googleSignIns.createAttempt(
          {
            stateHash: hashToken(state),
            nonce,
            codeVerifier: verifier,
            // An off-site or malformed next is dropped, never stored (D26).
            next: safeNextPath(
              input.invite ? `/join?t=${encodeURIComponent(input.invite)}` : input.next,
            ),
            inviteLinkId: waiting?.id,
          },
          new Date(),
        );
      } catch (err) {
        log('google start failed', err);
        return refuse('provider_error', 'google_failed');
      }
      decisions.record('auth.google_start', {
        outcome: 'started',
        ...(waiting && { linkId: waiting.id }),
        ...subject,
      });
      return { url, state };
    },

    finishGoogle,

    /** 058: a callback whose query failed validation never reaches `finishGoogle`. */
    recordGoogleInvalidQuery(input: { ip: string; requestId: string }): void {
      decisions.record('auth.google_callback', {
        outcome: 'failed',
        reason: 'invalid_query',
        requestId: input.requestId,
        ipHash: logHash('ip', input.ip),
      });
    },

    /**
     * 062 D601: a short-lived link that signs a member of the deck in on its custom host. The
     * caller is a main-domain session (the route class `account` refuses scoped ones).
     */
    async createHandoff(input: {
      user: UserIdentity;
      sessionId: string;
      deck: string;
      next?: string;
      requestId: string;
    }): Promise<{ url: string }> {
      const { user } = input;
      const deck = await resolveDeck(deps.handoff.decks, input.deck, user);
      const base = { userId: user.id, requestId: input.requestId };
      const refuse = (reason: 'not_member' | 'no_domain', domainId?: string): never => {
        decisions.record('auth.handoff', { outcome: 'refused', reason, domainId, ...base });
        throw notFound('Deck not found');
      };
      const membership =
        deck.ownerAccountId === user.accountId
          ? null
          : await deps.handoff.memberships.findActive(deck.id, user.id);
      if (deck.deletedAt || !heldRole(user, deck, membership)) refuse('not_member');
      const domain = await deps.handoff.domains.findByDeck(deck.id);
      if (!domain || domain.status !== 'active') return refuse('no_domain');

      const token = generateToken();
      // D728: read again under the lock a removal takes, so the link cannot outlive the pass.
      await transaction(async (r) => {
        await lockAddress(r.tx, user.email);
        // ended while this request ran (reset, new password): no new way in from it
        const passedAt = await r.sessions.findSecondStepAt(input.sessionId);
        if (passedAt === undefined) throw sessionInvalid();
        await r.magicLinks.create({
          email: user.email,
          tokenHash: hashToken(token),
          purpose: 'handoff',
          expiresAt: new Date(now().getTime() + HANDOFF_TTL_MS),
          domainId: domain.id,
          next: safeNextPath(input.next),
          secondStepAt: passedAt,
        });
      });
      decisions.record('auth.handoff', { outcome: 'issued', domainId: domain.id, ...base });
      const app = new URL(env.APP_URL ?? env.API_URL);
      const origin = `${app.protocol}//${domain.hostname}${app.port ? `:${app.port}` : ''}`;
      return { url: `${origin}/api/auth/callback?token=${encodeURIComponent(token)}` };
    },

    /** D29: bearer wins over cookie; D27: slides `expires_at` at most once per interval. */
    async authenticate(credentials: {
      bearer?: string;
      cookie?: string;
    }): Promise<Authenticated | null> {
      const via: CredentialSource | null = credentials.bearer
        ? 'bearer'
        : credentials.cookie
          ? 'cookie'
          : null;
      const token = via === 'bearer' ? credentials.bearer : credentials.cookie;
      if (!via || !token) return null;

      const tokenHash = hashToken(token);
      const at = now();
      const found = await sessions.findActiveByTokenHash(tokenHash, at);
      if (!found || !hashesEqual(found.session.tokenHash, tokenHash)) return null;

      let session = found.session;
      if (at.getTime() - session.lastSeenAt.getTime() > SESSION_TOUCH_INTERVAL_MS) {
        // D27 slides the expiry forward but never shortens it: the seeded smoke session (D43)
        // starts with 365 days and must not collapse to SESSION_TTL_DAYS on first use.
        const expiresAt = new Date(
          Math.max(session.expiresAt.getTime(), at.getTime() + sessionTtlMs),
        );
        await sessions.touch(session.id, at, expiresAt);
        session = { ...session, lastSeenAt: at, expiresAt };
      }

      return { user: found.user, session, via };
    },

    async logout(session: SessionRow): Promise<void> {
      await sessions.revoke(session.id, now());
    },

    async logoutAll(userId: string, requestId: string): Promise<void> {
      const { devices } = await sessions.revokeAllForUser(userId, now());
      if (devices > 0) {
        decisions.record('auth.second_step_change', {
          outcome: 'devices_forgotten',
          reason: 'signed_out_everywhere',
          requestId,
          userId,
          devicesForgotten: devices,
        });
      }
    },

    /** D30: only a cookie session may mint a bearer, and the bearer is a new, separate row. */
    async exchangeForBearer(
      auth: Authenticated,
      userAgent: string | null,
    ): Promise<{ token: string; expiresAt: Date }> {
      if (auth.via !== 'cookie' || auth.session.kind !== 'cookie') {
        throw cookieSessionRequired();
      }
      // D728: read again under the lock a removal takes, so it cannot leave this one confirmed.
      const { token, session } = await transaction(async (r) => {
        await lockAddress(r.tx, auth.user.email);
        const passedAt = await r.sessions.findSecondStepAt(auth.session.id);
        if (passedAt === undefined) throw sessionInvalid();
        return openSessionWith(r.sessions, auth.user.id, 'bearer', userAgent, null, passedAt);
      });
      return { token, expiresAt: session.expiresAt };
    },

    /**
     * D22/D39: always succeeds for a well-formed address (no enumeration) unless rate limited.
     * D222: in `waitlist` mode an email without a user gets the waitlist mail instead of a link;
     * the caller can't tell the two apart. Records `auth.magic_link`.
     */
    async requestMagicLink(input: {
      email: string;
      ip: string;
      next?: string;
      invite?: string;
      requestId: string;
      host?: ResolvedHost;
      setPassword?: true;
    }): Promise<void> {
      const email = normalizeEmail(input.email);
      const hostDeck = input.host?.kind === 'deck' ? input.host : null;
      const subject = {
        requestId: input.requestId,
        emailHash: logHash('email', email),
        ipHash: logHash('ip', input.ip),
        ...(input.setPassword && { intent: 'password' as const }),
      };
      if (input.setPassword && hostDeck) {
        decisions.record('auth.magic_link', {
          outcome: 'refused',
          reason: 'wrong_host',
          ...subject,
        });
        throw passwordLinkMainOnly();
      }
      const limits = [
        ['per_email', rateKeys.magicLinkEmail(hashToken(email)), RATE_MAGIC_LINK_PER_EMAIL],
        ['per_ip', rateKeys.magicLinkIp(input.ip), env.MAGIC_LINK_PER_IP_PER_HOUR],
      ] as const;
      for (const [reason, key, limit] of limits) {
        const result = await deps.rateLimits.check(key, limit);
        if (!result.allowed) {
          decisions.record('auth.magic_link', { outcome: 'refused', reason, ...subject });
          throw rateLimited(result.retryAfterSeconds);
        }
      }

      if (await deps.usersService.isClosed(email)) {
        decisions.record('auth.magic_link', {
          outcome: 'dropped',
          reason: 'account_closed',
          requestId: input.requestId,
          emailHash: subject.emailHash,
          intent: subject.intent,
        });
        return;
      }

      const existing = await deps.usersService.findExisting(email);
      let deckInviteWaiting = false;
      let entryWaiting: { id: string; deckInviteId: string | null } | undefined;
      if (!existing) {
        const entry = await deps.waitlistEntries.findInvitedUnexpired(email, now());
        if (entry && deps.platformAdmins.is({ email: entry.inviterEmail ?? '' })) {
          entryWaiting = entry;
        }
        for (const inv of await deps.deckInvites.waitingFor(email, now())) {
          if (
            inv.id !== entryWaiting?.deckInviteId &&
            (await deps.inviterStillOwner(inv.invitedBy, inv.deckId))
          ) {
            deckInviteWaiting = true;
            break;
          }
        }
      }
      // D496: the mail follows the invite deck's language, for existing accounts too.
      const found = input.invite ? await deps.invites.findWaiting(input.invite) : null;
      // D472: an existing account lands on the join page; an unknown one carries the waiting link.
      const waiting = existing ? null : found;
      if (!existing && !waiting && !deckInviteWaiting && !entryWaiting && mode === 'waitlist') {
        // The magic-link limits above already bound this path (D222).
        await deps.waitlist.join({
          email,
          kind: 'other',
          source: 'sign_in',
          ip: input.ip,
          skipRateLimits: true,
          requestId: input.requestId,
        });
        decisions.record('auth.magic_link', { outcome: 'waitlisted', ...subject });
        return;
      }

      const token = generateToken();
      await magicLinks.create({
        email,
        tokenHash: hashToken(token),
        purpose: 'sign_in',
        expiresAt: new Date(now().getTime() + env.MAGIC_LINK_TTL_MINUTES * MINUTE_MS),
        requestedIp: input.ip,
        domainId: hostDeck?.domainId,
        // An off-site or malformed next is dropped, never stored (the callback re-checks it).
        next: safeNextPath(
          existing && input.invite ? `/join?t=${encodeURIComponent(input.invite)}` : input.next,
        ),
        inviteLinkId: waiting?.id,
        waitlistEntryId: waiting ? undefined : entryWaiting?.id,
        setsPassword: input.setPassword,
      });

      const language = hostDeck?.language ?? found?.language ?? 'en';
      const ttlMinutes = env.MAGIC_LINK_TTL_MINUTES;
      // D600: on a deck host the link is built from the stored origin, never from the request Host.
      const link = `${hostDeck ? `${hostDeck.origin}/api` : env.API_URL}/auth/callback?token=${encodeURIComponent(token)}`;
      await mailer.send({
        kind: 'sign_in',
        requestId: input.requestId,
        to: email,
        ...(input.setPassword
          ? setPasswordEmail({
              appUrl: env.APP_URL ?? env.API_URL,
              token,
              email,
              ttlMinutes,
              language,
            })
          : signInEmail({ link, email, ttlMinutes, language })),
      });
      decisions.record('auth.magic_link', {
        outcome: 'sent',
        userId: existing?.id,
        ...(waiting && { via: 'invite_link', linkId: waiting.id }),
        ...(!waiting && entryWaiting && { via: 'waitlist_invite' }),
        ...(!waiting && !entryWaiting && deckInviteWaiting && { via: 'deck_invite' }),
        ...subject,
      });
    },

    /**
     * 065 D646: the only way a password is written. Limit, then hash outside the transaction, then
     * the link is used exactly as a sign-in link is. Every refusal of a link is the same 410.
     */
    async setPassword(input: {
      token: string;
      email: string;
      password: string;
      ip: string;
      userAgent: string | null;
      requestId: string;
    }): Promise<{ token: string; next: string | null; created: boolean }> {
      const subject = { requestId: input.requestId, ipHash: logHash('ip', input.ip) };
      const limit = await deps.rateLimits.check(
        rateKeys.passwordSetIp(input.ip),
        env.CALLBACK_PER_IP_PER_HOUR,
      );
      if (!limit.allowed) {
        decisions.record('auth.password_set', { outcome: 'failed', reason: 'per_ip', ...subject });
        throw rateLimited(limit.retryAfterSeconds);
      }
      const hash = await hashPassword(input.password);
      try {
        const result = await consume({
          token: input.token,
          userAgent: input.userAgent,
          requestId: input.requestId,
          password: { email: normalizeEmail(input.email), hash },
        });
        decisions.record('auth.password_set', {
          outcome: 'set',
          userId: result.user.id,
          created: result.created,
          ...result.passwordSet,
          ...subject,
        });
        return { token: result.token, next: result.next, created: result.created };
      } catch (err) {
        if (!(err instanceof MagicLinkFailure || err instanceof PasswordLinkRefusal)) throw err;
        decisions.record('auth.password_set', {
          outcome: 'failed',
          // A link replaced by a resend is, to this event, an expired one.
          reason:
            PASSWORD_SET_REASONS.find((r) => r === err.reason) ??
            (err.reason === 'replaced' ? 'expired' : 'invalid'),
          ...subject,
        });
        throw gone('This link no longer works');
      }
    },

    /**
     * D23/D26/D37: consumes the link once and opens a cookie session for its user. Phase 3B:
     * consume, user resolution, personal-deck onboarding and session creation share one
     * transaction, so any failure leaves the link unconsumed and no session open. D222: a
     * `sign_in` link for an email without a user registers it only in `open` mode, else fails
     * as `closed`. Records `auth.callback`.
     */
    async consumeMagicLink(input: {
      token: string;
      ip: string;
      userAgent: string | null;
      requestId: string;
      host?: ResolvedHost;
    }): Promise<{ token: string; next: string | null; user: UserIdentity }> {
      await deps.rateLimits.enforce(rateKeys.callbackIp(input.ip), env.CALLBACK_PER_IP_PER_HOUR);

      const subject = { requestId: input.requestId, ipHash: logHash('ip', input.ip) };
      try {
        const result = await consume(input);
        decisions.record('auth.callback', {
          outcome: 'signed_in',
          userId: result.user.id,
          created: result.created,
          ...subject,
        });
        return { token: result.token, next: result.next, user: result.user };
      } catch (err) {
        if (err instanceof MagicLinkFailure) {
          decisions.record('auth.callback', { outcome: 'failed', reason: err.reason, ...subject });
          if (err.waitlistRefusal) {
            decisions.record('waitlist.registered', {
              outcome: 'refused',
              ...err.waitlistRefusal,
              ...subject,
            });
          }
          if (err.openReason) {
            decisions.record('deck_invite.open', {
              outcome: 'refused',
              reason: err.openReason,
              ...subject,
            });
          }
        }
        throw err;
      }
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
