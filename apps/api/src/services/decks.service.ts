import type { DeckOriginOf } from '../domains/deck-origin';
import type { MembershipRow } from '@gobbit/db';
import type { Actor, CurrentUser } from '../types';
import type { DbExecutor } from '@gobbit/db';
import { createDecksRepo } from '../repositories/decks.repo';
import { createMembershipsRepo } from '../repositories/memberships.repo';
import { createUsersRepo } from '../repositories/users.repo';
import * as deckOwnerChanges from '../repositories/deck-owner-changes.repo';
import type { DecisionLogger } from '../lib/decision-event';
import type { Mailer } from '../mail/mailer';
import { deckOwnerEmail } from '../mail/templates';
import type { MemberSummaries } from './member-summaries';
import type { SecondStepDecisions } from './second-step.events';
import type { DeckDecisions, DECK_OWNER_CHANGE_REASONS, DECK_OWNER_REFUSALS } from './decks.events';
import type { DecksRepo } from '../repositories/decks.repo';
import type { CategoriesRepo } from '../repositories/categories.repo';
import type { UsersRepo } from '../repositories/users.repo';
import {
  RESERVED_DECK_SLUG,
  type Deck,
  type DeckWithCategories,
  type DeckCreate,
  type DeckPatch,
  type DeckDetail,
} from '@gobbit/shared';
import type { Language } from '@gobbit/shared/i18n';
import { toDeckDto, toCategoryDto } from '../lib/mappers';
import { toSlug } from '../lib/slug';
import { resolveDeck } from '../lib/resolve-deck';
import { authorize, loweredFrom, roleInForce } from '../access/authorize';
import type { RecentStep } from '../access/recent-step';
import {
  accountOwnerRequired,
  badRequest,
  conflict,
  notFound,
  ownerRequired,
  PERSONAL_DECK_PROBLEM,
  platformAdminRequired,
  unprocessable,
  HttpError,
} from '../errors/http-errors';

type WelcomeMemberships = {
  hasActiveDomain(deckId: string): Promise<boolean>;
  findActive(deckId: string, userId: string): Promise<MembershipRow | null>;
  dismissWelcome(id: string, now: Date): Promise<boolean>;
};

export function createDecksService({
  decks,
  categories,
  memberships,
  recentStep,
  users,
  decisions,
  summaries,
  gateDecisions,
  isPlatformAdmin = () => false,
  now = () => new Date(),
  deleteMedia = async () => undefined,
  purgeDeck = () => {},
  removeDomain,
  transaction,
  mailer,
  origin = '',
  deckOrigin,
}: {
  decks: DecksRepo;
  categories: CategoriesRepo;
  memberships: WelcomeMemberships;
  recentStep: Pick<RecentStep, 'forDeck' | 'require'>;
  users: Pick<UsersRepo, 'ownDeckNoteDue' | 'findById'>;
  decisions: DecisionLogger<DeckDecisions>;
  summaries?: Pick<MemberSummaries, 'summaries'>;
  /** D721: records a deck opened with a lowered role; unset in the worker, which opens none. */
  gateDecisions?: DecisionLogger<Pick<SecondStepDecisions, 'auth.second_step_gate'>>;
  /** Only a platform admin may create a communal deck. */
  isPlatformAdmin?: (user: CurrentUser) => boolean;
  now?: () => Date;
  /** D158: drops the deck's stored images once the delete has committed; never throws. */
  deleteMedia?: (deckId: string) => Promise<void>;
  /** D180: drop the deck's cached public pages after each committed write. */
  purgeDeck?: (deckId: string) => void;
  /** D576: hand-over runs in one transaction and mails the new owner; unset in the worker. */
  transaction?: <T>(fn: (tx: DbExecutor) => Promise<T>) => Promise<T>;
  /** D604: drops the deck's custom domain inside the soft-delete transaction; returns the after-commit step. */
  removeDomain?: (
    tx: DbExecutor,
    deckId: string,
    actorId: string,
    ctx: { requestId: string },
  ) => Promise<() => Promise<void>>;
  mailer?: Pick<Mailer, 'send'>;
  origin?: string;
  /** 062: the deck's own host, for links in mails. */
  deckOrigin?: DeckOriginOf;
}) {
  return {
    /** D33: owned ∪ member-of, each with the caller's role. */
    async list(user: CurrentUser): Promise<Deck[]> {
      const rows = await decks.listForUser(user.id, user.accountId);
      return rows
        .filter(({ deck }) => !user.scope || deck.id === user.scope.deckId)
        .map(({ deck, heldRole }) =>
          toDeckDto(deck, roleInForce(heldRole, deck.kind, user.stepPassed), origin, heldRole),
        );
    },

    async create(
      user: CurrentUser,
      input: DeckCreate,
      ctx: { requestId: string },
    ): Promise<DeckWithCategories> {
      if (input.kind === 'communal' && !isPlatformAdmin(user)) {
        decisions.record('deck.create', {
          outcome: 'refused',
          reason: 'not_platform_admin',
          actorId: user.id,
          requestId: ctx.requestId,
        });
        throw platformAdminRequired('Only a platform admin can create a communal deck');
      }
      // a platform admin's power, so it needs a recent second step like their other changes
      if (input.kind === 'communal') recentStep.require(user);

      const slug = input.slug ?? toSlug(input.name);
      if (slug === '') {
        throw badRequest('Could not derive a slug from the name; provide "slug" explicitly', [
          { path: 'slug', message: 'Required' },
        ]);
      }
      if (slug === RESERVED_DECK_SLUG) {
        throw badRequest(
          `The slug "${RESERVED_DECK_SLUG}" is reserved; provide "slug" explicitly`,
          [{ path: 'slug', message: `"${RESERVED_DECK_SLUG}" is reserved` }],
        );
      }

      const kind = input.kind ?? 'personal';
      const isPublic = input.isPublic ?? false;

      const created = await decks.create({
        kind,
        slug,
        name: input.name,
        isPublic,
        ownerAccountId: user.accountId,
      });

      const role = roleInForce('owner', created.kind, user.stepPassed);
      const cats = await categories.listByDeck(created.id, role);

      return {
        ...toDeckDto(created, role, origin, 'owner'),
        categories: cats.map(toCategoryDto),
      };
    },

    /** D479: `welcome` is set only for an accepted, undismissed member outside the owning account. */
    async get(user: CurrentUser, idOrSlug: string, requestId = 'unknown'): Promise<DeckDetail> {
      const deck = await resolveDeck(decks, idOrSlug, user);
      const role = await authorize(user, deck, 'deck.read', memberships);
      const m =
        deck.ownerAccountId === user.accountId
          ? null
          : await memberships.findActive(deck.id, user.id);
      const held = loweredFrom(user, deck, m);
      if (held) {
        gateDecisions?.record('auth.second_step_gate', {
          outcome: 'lowered',
          reason: 'not_set_up',
          requestId,
          userId: user.id,
          deckId: deck.id,
          heldRole: held,
        });
      }
      const dto = toDeckDto(deck, role, origin, held);
      const closed = { ...dto, welcome: null, ownDeckNote: null };
      if (!m?.acceptedAt) return closed;
      if (m.welcomeDismissedAt) {
        // D535/D539: the own-deck note follows the closed welcome, only for a shared deck
        // Nor on a deck host: the note points at the personal deck, which isn't served there.
        const due =
          !user.scope && deck.kind !== 'personal' && (await users.ownDeckNoteDue(user.id));
        return {
          ...closed,
          ownDeckNote: due ? { welcomeClosedAt: m.welcomeDismissedAt.toISOString() } : null,
        };
      }
      const inviter = m.invitedBy
        ? ((await summaries?.summaries([m.invitedBy]))?.get(m.invitedBy) ?? null)
        : null;
      return { ...dto, welcome: { membershipId: m.id, inviter }, ownDeckNote: null };
    },

    /** D480, D481: idempotent; the real outcome is logged, the client sees the same answer. */
    async dismissWelcome(
      user: CurrentUser,
      idOrSlug: string,
      ctx: { requestId: string },
    ): Promise<void> {
      const deck = await resolveDeck(decks, idOrSlug, user);
      await authorize(user, deck, 'deck.read', memberships);
      const base = { userId: user.id, deckId: deck.id, requestId: ctx.requestId };
      const m =
        deck.ownerAccountId === user.accountId
          ? null
          : await memberships.findActive(deck.id, user.id);
      if (!m) {
        decisions.record('deck.welcome_dismiss', { outcome: 'no_membership', ...base });
        return;
      }
      const changed = await memberships.dismissWelcome(m.id, now());
      decisions.record('deck.welcome_dismiss', {
        outcome: changed ? 'dismissed' : 'already_dismissed',
        membershipId: m.id,
        ...base,
      });
    },

    async update(
      user: CurrentUser,
      idOrSlug: string,
      patch: DeckPatch,
      ctx?: { requestId: string },
    ): Promise<Deck> {
      const deck = await resolveDeck(decks, idOrSlug, user);
      const role = await authorize(user, deck, 'deck.update', memberships);
      const base = { userId: user.id, deckId: deck.id, role };
      const refuse = (reason: 'not_owner' | 'personal_deck') => {
        if (ctx) {
          decisions.record('deck.update', { outcome: 'refused', reason, ...base, ...ctx });
        }
      };
      // Phase 3B: the personal deck's address and visibility are fixed; its name can change.
      if (
        (deck.isDefault && (patch.slug !== undefined || patch.isPublic !== undefined)) ||
        (deck.kind === 'personal' && patch.language !== undefined)
      ) {
        refuse('personal_deck');
        throw conflict(
          deck.isDefault && patch.language === undefined
            ? "The personal deck's address and visibility can't be changed"
            : "The personal deck's address, visibility and language can't be changed",
          PERSONAL_DECK_PROBLEM,
        );
      }
      // D176: making a deck public (or private again) is an owner decision.
      if (patch.isPublic !== undefined && role !== 'owner') {
        refuse('not_owner');
        throw ownerRequired();
      }
      // D192: publishing shares directly is an owner decision too (the personal deck included).
      if (patch.autoPublishShares !== undefined && role !== 'owner') {
        refuse('not_owner');
        throw ownerRequired('Only a deck owner can change whether shares publish directly');
      }
      if (patch.language !== undefined && role !== 'owner') {
        refuse('not_owner');
        throw ownerRequired('Only a deck owner can change the deck language');
      }
      if (patch.surveysPublic !== undefined) {
        const reason =
          role !== 'owner' ? 'not_owner' : deck.kind !== 'communal' ? 'not_communal' : null;
        if (reason) {
          if (ctx) {
            decisions.record('deck.survey_visitors', {
              outcome: 'refused',
              reason,
              ...base,
              ...ctx,
            });
          }
          throw reason === 'not_owner'
            ? ownerRequired('Only a deck owner can change whether visitors may answer surveys')
            : unprocessable(
                'Visitor surveys are only available on communal decks',
                '/problems/surveys-public-communal-only',
              );
        }
      }
      // D734: by field in the body, whether or not the value changes
      recentStep.forDeck(
        user,
        deck,
        patch.slug !== undefined ||
          patch.isPublic !== undefined ||
          patch.surveysPublic !== undefined ||
          patch.autoPublishShares !== undefined,
      );
      const updated = await decks.update(deck.id, patch);
      purgeDeck(deck.id);
      const changes = (Object.keys(patch) as (keyof DeckPatch)[]).filter(
        (k) => patch[k] !== deck[k],
      );
      if (ctx && changes.length > 0) {
        decisions.record('deck.update', {
          outcome: 'updated',
          changes,
          ...(changes.includes('language') && { language: patch.language }),
          ...base,
          ...ctx,
        });
      }
      if (ctx && patch.surveysPublic !== undefined && patch.surveysPublic !== deck.surveysPublic) {
        decisions.record('deck.survey_visitors', {
          outcome: 'changed',
          from: deck.surveysPublic,
          enabled: patch.surveysPublic,
          ...base,
          ...ctx,
        });
      }
      return toDeckDto(updated, role, origin);
    },

    /**
     * D576: moves ownership to a live accepted member inside the caller's transaction; the caller
     * mails the new owner, purges the deck and records `deck.owner_change` after commit.
     */
    async handOver(
      tx: DbExecutor,
      v: {
        deckId: string;
        toUserId: string;
        actor: Actor;
        reason: (typeof DECK_OWNER_CHANGE_REASONS)[number];
        deletionId?: string;
        keepFormerOwner: boolean;
      },
    ): Promise<void> {
      const txDecks = createDecksRepo(tx);
      const txMemberships = createMembershipsRepo(tx);
      const deck = await txDecks.lockLive(v.deckId);
      if (!deck) throw notFound('Deck not found');
      if (deck.kind === 'personal') {
        throw conflict("A personal deck can't change owner", PERSONAL_DECK_PROBLEM);
      }
      if (v.toUserId === v.actor.user.id) {
        throw unprocessable('Choose another member', '/problems/handover-self');
      }
      const target = await txMemberships.findLiveAccepted(deck.id, v.toUserId);
      if (!target) {
        throw unprocessable('The new owner must be a member of the deck', '/problems/not-a-member');
      }
      const former = deck.ownerAccountId
        ? ((await createUsersRepo(tx).listByAccount(deck.ownerAccountId))[0] ?? null)
        : null;
      const at = now();
      await txMemberships.softDelete(target.id, at);
      await txDecks.setOwner(deck.id, target.accountId, null);
      if (former && v.keepFormerOwner) {
        await txMemberships.upsertAcceptedOwner(deck.id, former.id, at);
      }
      await deckOwnerChanges.insert(tx, {
        deckId: deck.id,
        fromUserId: former?.id ?? null,
        toUserId: v.toUserId,
        actorUserId: v.actor.user.id,
        reason: v.reason,
        deletionId: v.deletionId ?? null,
        requestId: v.actor.requestId ?? null,
      });
    },

    /** D577: the deck loses its owner account; the former owner stays as a (hidden-while-closed) co-owner. */
    async startWaiting(
      tx: DbExecutor,
      v: { deckId: string; actor: Actor; deletionId: string; requestId: string },
    ): Promise<void> {
      const txDecks = createDecksRepo(tx);
      const deck = await txDecks.lockLive(v.deckId);
      if (!deck?.ownerAccountId || deck.kind === 'personal') {
        throw conflict('Only an owned shared deck can start waiting', PERSONAL_DECK_PROBLEM);
      }
      const at = now();
      await txDecks.setOwner(deck.id, null, at);
      await createMembershipsRepo(tx).upsertAcceptedOwner(deck.id, v.actor.user.id, at);
      await deckOwnerChanges.insert(tx, {
        deckId: deck.id,
        fromUserId: v.actor.user.id,
        actorUserId: v.actor.user.id,
        reason: 'waiting',
        deletionId: v.deletionId,
        requestId: v.requestId,
      });
    },

    /** D576: the deck's account owner hands it to a live member and stays on as a co-owner. */
    async changeOwner(actor: Actor, idOrSlug: string, toUserId: string): Promise<void> {
      const { user } = actor;
      const deck = await resolveDeck(decks, idOrSlug, user);
      await authorize(user, deck, 'deck.read', memberships);
      const requestId = actor.requestId ?? 'unknown';
      const base = { deckId: deck.id, userId: user.id, requestId };
      const refuse = (reason: (typeof DECK_OWNER_REFUSALS)[number], err: unknown): never => {
        decisions.record('deck.owner_change', { outcome: 'refused', reason, ...base });
        throw err;
      };
      if (deck.ownerAccountId !== user.accountId) {
        refuse('not_account_owner', accountOwnerRequired('deck.delete'));
      }
      recentStep.forDeck(user, deck, true);
      try {
        await transaction!((tx) =>
          this.handOver(tx, {
            deckId: deck.id,
            toUserId,
            actor,
            reason: 'owner',
            keepFormerOwner: true,
          }),
        );
      } catch (e) {
        const reasons: Record<string, (typeof DECK_OWNER_REFUSALS)[number]> = {
          [PERSONAL_DECK_PROBLEM]: 'personal_deck',
          '/problems/not-a-member': 'not_member',
          '/problems/handover-self': 'self',
        };
        const reason = e instanceof HttpError ? reasons[e.type] : undefined;
        if (reason) refuse(reason, e);
        throw e;
      }
      decisions.record('deck.owner_change', { outcome: 'changed', reason: 'owner', ...base });
      purgeDeck(deck.id);
      const heir = await users.findById(toUserId);
      if (heir && mailer) {
        try {
          await mailer.send({
            to: heir.email,
            ...deckOwnerEmail({
              link: `${(await deckOrigin?.(deck.id))?.url ?? origin}/d/${deck.slug}`,
              deckName: deck.name,
              handedBy: user.displayName,
              language: deck.language as Language,
            }),
            kind: 'other',
            requestId,
          });
        } catch {
          // the hand-over stands; the new owner sees the deck in the app
        }
      }
    },

    async remove(user: CurrentUser, idOrSlug: string, requestId = 'unknown'): Promise<void> {
      const deck = await resolveDeck(decks, idOrSlug, user);
      await authorize(user, deck, 'deck.delete', memberships);
      // Phase 3B: every user keeps their personal deck.
      if (deck.isDefault) {
        throw conflict("The personal deck can't be deleted", PERSONAL_DECK_PROBLEM);
      }
      // D50: co-owners (owner memberships) may not delete; only the owner account's users.
      if (deck.ownerAccountId !== user.accountId) throw accountOwnerRequired('deck.delete');
      recentStep.forDeck(user, deck, true);
      let afterCommit: (() => Promise<void>) | undefined;
      const deleted =
        removeDomain && transaction
          ? await transaction(async (tx) => {
              const done = await createDecksRepo(tx).softDelete(deck.id);
              if (done) afterCommit = await removeDomain(tx, deck.id, user.id, { requestId });
              return done;
            })
          : await decks.softDelete(deck.id);
      if (deleted) {
        await afterCommit?.();
        purgeDeck(deck.id);
        await deleteMedia(deck.id);
      }
    },
  };
}

export type DecksService = ReturnType<typeof createDecksService>;
