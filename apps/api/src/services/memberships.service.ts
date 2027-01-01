import type { DeckOriginOf } from '../domains/deck-origin';
import { can, MEMBER_NAME } from '@gobbit/shared';
import type { InviteCreate, Member, MemberRole, Membership } from '@gobbit/shared';
import type { Language } from '@gobbit/shared/i18n';
import type { DbTx, DeckRow, MembershipRow } from '@gobbit/db';
import type { DeckInvitesRepo } from '../repositories/deck-invites.repo';
import type { WaitlistRepo } from '../repositories/waitlist.repo';
import type { DeckInviteDecisions } from './deck-invites.events';
import type { Env } from '../env';
import type { Mailer } from '../mail/mailer';
import { inviteEmail } from '../mail/templates';
import type { DecksRepo } from '../repositories/decks.repo';
import type { MagicLinksRepo } from '../repositories/magic-links.repo';
import type { MembershipsRepo } from '../repositories/memberships.repo';
import type { UsersRepo } from '../repositories/users.repo';
import type { CurrentUser } from '../types';
import { authorize } from '../access/authorize';
import type { RecentStep } from '../access/recent-step';
import { resolveDeck } from '../lib/resolve-deck';
import { generateToken, hashToken } from '../lib/tokens';
import {
  badRequest,
  conflict,
  notFound,
  PERSONAL_DECK_PROBLEM,
  rateLimited,
} from '../errors/http-errors';
import { rateKeys } from '../lib/rate-window';
import type { RateLimitService } from './rate-limit.service';
import type { DecisionLogger } from '../lib/decision-event';
import type { LogHash } from '../lib/log-hash';
import type { MemberSummaries } from './member-summaries';
import type { ProfileDecisions } from './profile.events';

const DAY_MS = 86_400_000;

/** D185: why a role change is refused (409). */
export const ROLE_CHANGE_PROBLEMS = {
  ownRole: '/problems/own-role',
  implicitOwner: '/problems/implicit-owner',
  invitePending: '/problems/invite-pending',
  lastOwner: '/problems/last-owner',
} as const;

type MemberUser = Pick<CurrentUser, 'id' | 'email' | 'displayName'>;

export function toMembershipDto(m: MembershipRow, user: MemberUser): Membership {
  return {
    id: m.id,
    deckId: m.deckId,
    userId: user.id,
    email: user.email,
    displayName: user.displayName,
    role: m.role,
    invitedAt: m.invitedAt.toISOString(),
    acceptedAt: m.acceptedAt?.toISOString() ?? null,
  };
}

export type MembershipsEnv = Pick<Env, 'API_URL' | 'INVITE_TTL_DAYS' | 'MEMBER_INVITE_TTL_DAYS'>;

export function createMembershipsService(deps: {
  env: MembershipsEnv;
  now: () => Date;
  mailer: Mailer;
  deckOrigin?: DeckOriginOf;
  decks: DecksRepo;
  memberships: MembershipsRepo;
  recentStep: Pick<RecentStep, 'forDeck'>;
  magicLinks: MagicLinksRepo;
  users: UsersRepo;
  deckInvites: DeckInvitesRepo;
  waitlist: Pick<WaitlistRepo, 'detachDeckInvite'>;
  inviteDecisions: DecisionLogger<DeckInviteDecisions>;
  transaction: <T>(fn: (tx: DbTx) => Promise<T>) => Promise<T>;
  summaries: Pick<MemberSummaries, 'summaries'>;
  logHash: LogHash;
  decisions: DecisionLogger<ProfileDecisions>;
  rateLimits: Pick<RateLimitService, 'check'>;
  lookupRatePerHour: number;
}) {
  const { env, now, mailer, decks, memberships, magicLinks, users } = deps;

  /** Profile fields of a member list, from the shared summary builder (no email, initials via initialsFor). */
  async function profileOf(ids: string[]) {
    const map = await deps.summaries.summaries(ids);
    return (id: string) => {
      const s = map.get(id);
      return {
        email: null, // FR-004: a member list never carries an address, not even your own
        username: s?.username ?? null,
        initials: s?.initials ?? '',
        photo: s?.photo ?? null,
      };
    };
  }

  /** D37: a fresh single-use link bound to the membership or address invite, landing on the deck. */
  async function sendInvite(
    inviter: CurrentUser,
    deck: DeckRow,
    to: { email: string; role: MemberRole; expiresAt: Date; ttlDays: number },
    bound: { membershipId: string } | { deckInviteId: string },
    requestId: string,
  ): Promise<void> {
    const token = generateToken();
    const host = deps.deckOrigin ? await deps.deckOrigin(deck.id) : null;
    await magicLinks.create({
      email: to.email,
      tokenHash: hashToken(token),
      purpose: 'invite',
      ...bound,
      domainId: host?.domainId,
      next: `/d/${deck.slug}`,
      expiresAt: to.expiresAt,
    });

    const link = `${host?.deckHost ? `${host.url}/api` : env.API_URL}/auth/callback?token=${encodeURIComponent(token)}`;
    await mailer.send({
      kind: 'invite',
      requestId,
      to: to.email,
      ...inviteEmail({
        link,
        deckName: deck.name,
        inviterName: inviter.displayName,
        role: to.role,
        ttlDays: to.ttlDays,
        language: deck.language as Language,
      }),
    });
  }

  return {
    /** Implicit owners (the owner account's users) first, then membership rows. */
    async list(user: CurrentUser, idOrSlug: string): Promise<Member[]> {
      const deck = await resolveDeck(decks, idOrSlug, user);
      const viewerRole = await authorize(user, deck, 'member.list', memberships);

      const owners = deck.ownerAccountId ? await users.listByAccount(deck.ownerAccountId) : [];
      const rows = await memberships.listByDeck(deck.id);
      const invites = await deps.deckInvites.listForDeck(deck.id);
      const at = now();

      const profile = await profileOf([...owners.map((o) => o.id), ...rows.map((r) => r.user.id)]);

      const shownNames = new Map<string, string>([
        ...owners.map((o) => [o.id, o.displayName] as const),
        ...rows
          .filter((r) => r.membership.acceptedAt)
          .map((r) => [r.user.id, r.user.displayName] as const),
      ]);
      const canManage = can(viewerRole, 'member.invite');

      return [
        ...owners.map((o) => ({
          userId: o.id,
          displayName: o.displayName,
          ...profile(o.id),
          role: 'owner' as const,
          invitedAt: null,
          invitedBy: null,
          inviteId: null,
          acceptedAt: null,
          implicit: true,
          expired: false,
        })),
        ...rows.map(({ membership, user: u }) => {
          // D462: a pending typed-address row is anonymous to everyone.
          const anon = !membership.acceptedAt && membership.invitedByEmail;
          const p = profile(u.id);
          return {
            userId: u.id,
            inviteId: null,
            displayName: anon ? MEMBER_NAME : u.displayName,
            ...p,
            ...(anon ? { username: null, initials: '', photo: null } : {}),
            // D461: only the current inviter sees the address, while pending.
            email: anon && membership.invitedBy === user.id ? u.email : null,
            role: membership.role,
            invitedAt: membership.invitedAt.toISOString(),
            // D463: the inviter's shown name, for those who manage members.
            invitedBy:
              !membership.acceptedAt && can(viewerRole, 'member.invite')
                ? (shownNames.get(membership.invitedBy ?? '') ?? MEMBER_NAME)
                : null,
            acceptedAt: membership.acceptedAt?.toISOString() ?? null,
            implicit: false,
            expired: !membership.acceptedAt && !!membership.expiresAt && membership.expiresAt <= at,
          };
        }),
        // D461/D462: nothing derived from the address goes to anyone but the inviter.
        ...invites.map((i) => ({
          userId: null,
          inviteId: i.id,
          email: i.invitedByEmail && i.invitedBy === user.id ? i.email : null,
          displayName: MEMBER_NAME,
          username: null,
          initials: '',
          photo: null,
          role: i.role,
          invitedAt: i.invitedAt.toISOString(),
          invitedBy: canManage ? (shownNames.get(i.invitedBy ?? '') ?? MEMBER_NAME) : null,
          acceptedAt: null,
          implicit: false,
          expired: i.expiresAt <= at,
        })),
      ];
    },

    /**
     * D185: an owner changes an accepted member's role. Never their own, an implicit owner's or a
     * pending invite's (re-invite instead); never the last owner when the account has no users.
     */
    async changeRole(
      user: CurrentUser,
      idOrSlug: string,
      userId: string,
      role: MemberRole,
    ): Promise<Member> {
      const deck = await resolveDeck(decks, idOrSlug, user);
      await authorize(user, deck, 'member.invite', memberships);
      deps.recentStep.forDeck(user, deck, true);

      if (userId === user.id) {
        throw conflict('You cannot change your own role', ROLE_CHANGE_PROBLEMS.ownRole);
      }
      const target = await users.findById(userId);
      if (target?.accountId === deck.ownerAccountId) {
        throw conflict(
          'Owners of the deck account always stay owners',
          ROLE_CHANGE_PROBLEMS.implicitOwner,
        );
      }
      const membership = await memberships.findActive(deck.id, userId);
      if (!membership || !target) {
        throw notFound('Member not found');
      }
      if (!membership.acceptedAt) {
        throw conflict(
          'The invite is still pending; invite again with the new role',
          ROLE_CHANGE_PROBLEMS.invitePending,
        );
      }

      let updated = membership;
      if (membership.role !== role) {
        const demotesOwner = membership.role === 'owner';
        const guardLastOwner =
          demotesOwner &&
          (!deck.ownerAccountId || (await users.listByAccount(deck.ownerAccountId)).length === 0);
        const result = await memberships.updateRole(membership.id, deck.id, role, {
          guardLastOwner,
        });
        if (result === 'last-owner') {
          throw conflict('A deck needs at least one owner', ROLE_CHANGE_PROBLEMS.lastOwner);
        }
        updated = result;
      }
      const profile = await profileOf([target.id]);
      return {
        userId: target.id,
        displayName: target.displayName,
        ...profile(target.id),
        role: updated.role,
        invitedAt: updated.invitedAt.toISOString(),
        invitedBy: null,
        inviteId: null,
        acceptedAt: updated.acceptedAt?.toISOString() ?? null,
        implicit: false,
        expired: false,
      };
    },

    async remove(
      user: CurrentUser,
      idOrSlug: string,
      userId: string,
      ctx: { requestId: string },
    ): Promise<void> {
      const deck = await resolveDeck(decks, idOrSlug, user);
      await authorize(user, deck, 'member.remove', memberships);
      deps.recentStep.forDeck(user, deck, true);

      if (userId === user.id) {
        throw badRequest('You cannot remove yourself from a deck');
      }
      const target = await users.findById(userId);
      if (target?.accountId === deck.ownerAccountId) {
        throw badRequest('Owners of the deck account cannot be removed');
      }

      const membership = await memberships.findActive(deck.id, userId);
      if (!membership) {
        throw notFound('Member not found');
      }
      await memberships.softDelete(membership.id, now());
      if (!membership.acceptedAt) {
        deps.inviteDecisions.record('deck_invite.cancel', {
          outcome: 'cancelled',
          requestId: ctx.requestId,
          deckId: deck.id,
          membershipId: membership.id,
          actorId: user.id,
        });
      }
    },

    /** Owners cancel an address invite; every miss is the same 404. */
    async cancelInvite(
      user: CurrentUser,
      idOrSlug: string,
      inviteId: string,
      ctx: { requestId: string },
    ): Promise<void> {
      const deck = await resolveDeck(decks, idOrSlug, user);
      await authorize(user, deck, 'member.remove', memberships);
      deps.recentStep.forDeck(user, deck, true);

      const at = now();
      const cancelled = await deps.transaction((tx) =>
        deps.deckInvites.cancel(tx, { deckId: deck.id, inviteId, actorId: user.id, now: at }),
      );
      if (!cancelled) {
        throw notFound('Invite not found');
      }
      await magicLinks.expireUnusedForDeckInvite(inviteId, at);
      deps.inviteDecisions.record('deck_invite.cancel', {
        outcome: 'cancelled',
        requestId: ctx.requestId,
        deckId: deck.id,
        inviteId,
        actorId: user.id,
      });
    },

    /**
     * D503/D509: an address with no account gets a deck invite (no user is created); an existing
     * account or username gets a pending membership. Resending replaces the earlier invite: the
     * new role applies and every older invite link stops working (D37).
     */
    async invite(
      user: CurrentUser,
      idOrSlug: string,
      input: InviteCreate,
      ctx: { requestId: string },
    ): Promise<{ member: Member; created: boolean }> {
      const deck = await resolveDeck(decks, idOrSlug, user);
      await authorize(user, deck, 'member.invite', memberships);
      deps.recentStep.forDeck(user, deck, true);

      const byUsername = 'username' in input;
      let email = byUsername ? undefined : input.email.toLowerCase();
      const record = (
        outcome: 'sent' | 'resent' | 'refused',
        reason: DeckInviteDecisions['deck_invite.send']['reason'],
        extra: Record<string, string | boolean | null | undefined> = {},
      ) =>
        deps.inviteDecisions.record('deck_invite.send', {
          outcome,
          reason,
          requestId: ctx.requestId,
          deckId: deck.id,
          actorId: user.id,
          role: input.role,
          ...(email ? { emailHash: deps.logHash('email', email) } : {}),
          ...extra,
        });
      const refuse = (reason: 'already_member' | 'own_address' | 'personal_deck') =>
        record('refused', reason);

      // Phase 3B: the personal deck is never shared (D33: owner-only, no memberships).
      if (deck.isDefault) {
        refuse('personal_deck');
        throw conflict("The personal deck can't be shared", PERSONAL_DECK_PROBLEM);
      }

      let invitee: Awaited<ReturnType<typeof users.findByEmail>>;
      if ('username' in input) {
        // Same budget as /members/lookup, so inviting cannot enumerate usernames past it.
        const gate = await deps.rateLimits.check(
          rateKeys.profileLookupUser(user.id),
          deps.lookupRatePerHour,
        );
        if (!gate.allowed) {
          deps.decisions.record('profile.lookup', {
            outcome: 'refused',
            reason: 'rate_limited',
            kind: 'username',
            queryHash: deps.logHash('username', input.username),
            requestId: ctx.requestId,
            userId: user.id,
          });
          throw rateLimited(gate.retryAfterSeconds);
        }
        // D425: the address stays inside; a miss is the same 404 whatever the reason.
        const found = await users.findByUsername(input.username.toLowerCase());
        if (!found) {
          deps.decisions.record('profile.lookup', {
            outcome: 'not_found',
            kind: 'username',
            queryHash: deps.logHash('username', input.username),
            requestId: ctx.requestId,
            userId: user.id,
          });
          throw notFound('Member not found');
        }
        email = found.email;
        invitee = await users.findByEmail(email);
      } else {
        invitee = await users.findByEmail(email!);
      }
      const to = email!;

      if (invitee?.id === user.id) {
        refuse('own_address');
        throw badRequest('You cannot invite yourself');
      }
      if (invitee && invitee.accountId === deck.ownerAccountId) {
        refuse('already_member');
        throw badRequest('Users of the deck owner account are already owners');
      }

      const at = now();
      const base = { invitedBy: user.id, invitedByEmail: !byUsername, now: at };
      const shownBy = user.displayName;

      const addressExpiresAt = new Date(at.getTime() + env.INVITE_TTL_DAYS * DAY_MS);
      // The address lock orders this against a registration of the same address (D505).
      const opened = invitee
        ? null
        : await deps.transaction(async (tx) => {
            await users.lockAddress(tx, to);
            if (await users.findByEmail(to)) return null;
            const res = await deps.deckInvites.upsert(tx, {
              deckId: deck.id,
              email: to,
              role: input.role,
              invitedBy: user.id,
              invitedByEmail: true,
              expiresAt: addressExpiresAt,
            });
            await deps.waitlist.detachDeckInvite(tx, res.invite.id);
            return res;
          });
      invitee ??= await users.findByEmail(to);

      if (opened) {
        const { invite, wasExpired } = opened;
        await magicLinks.expireUnusedForDeckInvite(invite.id, at);
        await sendInvite(
          user,
          deck,
          {
            email: to,
            role: invite.role,
            expiresAt: invite.expiresAt,
            ttlDays: env.INVITE_TTL_DAYS,
          },
          { deckInviteId: invite.id },
          ctx.requestId,
        );
        record(wasExpired ? 'resent' : 'sent', 'address', { inviteId: invite.id, wasExpired });
        return {
          created: true,
          member: {
            userId: null,
            inviteId: invite.id,
            email: to,
            displayName: MEMBER_NAME,
            username: null,
            initials: '',
            photo: null,
            role: invite.role,
            invitedAt: invite.invitedAt.toISOString(),
            invitedBy: shownBy,
            acceptedAt: null,
            implicit: false,
            expired: false,
          },
        };
      }

      if (!invitee) throw notFound('Member not found');
      const existing = await memberships.findActive(deck.id, invitee.id);
      if (existing?.acceptedAt) {
        refuse('already_member');
        throw conflict('This user is already a member of the deck', '/problems/already-member');
      }

      const expiresAt = new Date(at.getTime() + env.MEMBER_INVITE_TTL_DAYS * DAY_MS);
      let membership;
      if (existing) {
        await magicLinks.expireUnusedForMembership(existing.id, at);
        membership = await memberships.reinvite(existing.id, {
          role: input.role,
          ...base,
          expiresAt,
        });
      } else {
        membership = await memberships.create({
          deckId: deck.id,
          userId: invitee.id,
          role: input.role,
          ...base,
          expiresAt,
        });
      }

      await sendInvite(
        user,
        deck,
        { email: to, role: membership.role, expiresAt, ttlDays: env.MEMBER_INVITE_TTL_DAYS },
        { membershipId: membership.id },
        ctx.requestId,
      );
      const wasExpired = !!existing?.expiresAt && existing.expiresAt <= at;
      record(existing ? 'resent' : 'sent', 'account', { membershipId: membership.id, wasExpired });

      // D462: a typed address never shows the name; a username invite never echoes the address.
      const p = (await profileOf([invitee.id]))(invitee.id);
      return {
        created: !existing,
        member: {
          userId: invitee.id,
          inviteId: null,
          ...p,
          ...(byUsername ? {} : { username: null, initials: '', photo: null, email: to }),
          displayName: byUsername ? invitee.displayName : MEMBER_NAME,
          role: membership.role,
          invitedAt: membership.invitedAt.toISOString(),
          invitedBy: shownBy,
          acceptedAt: null,
          implicit: false,
          expired: false,
        },
      };
    },
  };
}

export type MembershipsService = ReturnType<typeof createMembershipsService>;
