import type { DeckOriginOf } from '../domains/deck-origin';
import { ACCOUNT_UNDO_DAYS, type DeletionConfirm, type DeletionPreview } from '@gobbit/shared';
import type { DbExecutor, DeckRow } from '@gobbit/db';
import type { Language } from '@gobbit/shared/i18n';
import type { DecisionLogger } from '../lib/decision-event';
import { generateToken, hashToken } from '../lib/tokens';
import { rateKeys } from '../lib/rate-window';
import type { RateLimitService } from './rate-limit.service';
import {
  HttpError,
  conflict,
  gone,
  serviceUnavailable,
  unprocessableField,
} from '../errors/http-errors';
import { accountClosedEmail, deckOwnerEmail, deckWaitingEmail } from '../mail/templates';
import type { Mailer } from '../mail/mailer';
import type { PlatformAdmins } from '../access/platform-admin';
import { createRecentStep } from '../access/recent-step';
import type { DecksRepo } from '../repositories/decks.repo';
import type { MembershipsRepo, MembershipWithUser } from '../repositories/memberships.repo';
import type { SessionsRepo } from '../repositories/sessions.repo';
import type { AccountDeletionsRepo } from '../repositories/account-deletions.repo';
import type { CurrentUser } from '../types';
import type { AccountDecisions, ACCOUNT_DELETE_REFUSALS } from './account.events';
import type { DeckDecisions } from './decks.events';
import type { DecksService } from './decks.service';

const DAY_MS = 86_400_000;

export interface CloseTx {
  tx: DbExecutor;
  decks: Pick<DecksRepo, 'listByOwner' | 'lockLive' | 'softDelete'>;
  memberships: Pick<MembershipsRepo, 'listByDeck'>;
  sessions: Pick<SessionsRepo, 'revokeAllForUser'>;
  deletions: AccountDeletionsRepo;
}

export interface AccountDeps {
  decks: Pick<DecksRepo, 'listByOwner'>;
  memberships: Pick<MembershipsRepo, 'listByDeck'>;
  deckService: Pick<DecksService, 'handOver' | 'startWaiting'>;
  platformAdmins: Pick<PlatformAdmins, 'is'>;
  adminEmails: readonly string[];
  /** D734: `SENSITIVE_SECOND_CHECK_WINDOW`. */
  sensitiveWindowHours: number;
  transaction<T>(fn: (t: CloseTx) => Promise<T>): Promise<T>;
  mailer: Pick<Mailer, 'send'>;
  origin: string;
  deckOrigin?: DeckOriginOf;
  purgeDeck(deckId: string): void;
  rateLimits: Pick<RateLimitService, 'enforce'>;
  reopenPerIpPerHour: number;
  openSession(userId: string, userAgent: string | null): Promise<{ token: string }>;
  decisions: DecisionLogger<AccountDecisions>;
  deckDecisions: DecisionLogger<DeckDecisions>;
  now: () => Date;
}

type Refusal = (typeof ACCOUNT_DELETE_REFUSALS)[number];
type PlanDeck = DeletionPreview['decks'][number] & { row: DeckRow; rows: MembershipWithUser[] };

/** D577: records `started` and mails every platform admin (best effort; no admins, no mail). */
async function announceWaiting(
  deps: {
    deckDecisions: DecisionLogger<DeckDecisions>;
    mailer: Pick<Mailer, 'send'>;
    adminEmails: readonly string[];
    origin: string;
  },
  corr: { requestId: string } | { jobId: string },
  decks: { deckId: string; name: string; members: number }[],
): Promise<void> {
  for (const d of decks) {
    deps.deckDecisions.record('deck.owner_waiting', {
      outcome: 'started',
      deckId: d.deckId,
      ...corr,
    });
    for (const to of deps.adminEmails) {
      try {
        await deps.mailer.send({
          to,
          ...deckWaitingEmail({
            link: `${deps.origin}/admin/decks`,
            deckName: d.name,
            members: d.members,
          }),
          kind: 'other',
          ...corr,
        });
      } catch {
        // the deck still waits; the daily `still` event keeps it visible
      }
    }
  }
}

export function createAccountService(deps: AccountDeps) {
  const { platformAdmins, decisions, now } = deps;
  const recentStep = createRecentStep({
    windowHours: deps.sensitiveWindowHours,
    isAdmin: (u) => platformAdmins.is(u),
    now,
  });

  /** The decks the person owns (never the personal one) and what happens to each by default. */
  async function plan(
    user: CurrentUser,
    r: Pick<AccountDeps, 'decks' | 'memberships'>,
    lock?: (id: string) => Promise<DeckRow | null>,
  ): Promise<PlanDeck[]> {
    const owned = (await r.decks.listByOwner(user.accountId)).filter((d) => d.kind !== 'personal');
    const out: PlanDeck[] = [];
    for (const listed of owned) {
      const row = lock ? await lock(listed.id) : listed;
      if (!row) continue;
      const rows = (await r.memberships.listByDeck(row.id))
        .filter((m) => m.membership.acceptedAt && m.user.id !== user.id)
        .sort(
          (a, b) =>
            Number(b.membership.role === 'owner') - Number(a.membership.role === 'owner') ||
            a.membership.acceptedAt!.getTime() - b.membership.acceptedAt!.getTime(),
        );
      const heir = rows.find((m) => m.membership.role === 'owner');
      out.push({
        deckId: row.id,
        name: row.name,
        outcome: heir ? 'handover' : rows.length ? 'waiting' : 'removed',
        members: rows.map((m) => ({
          userId: m.user.id,
          name: m.user.displayName,
          role: m.membership.role,
        })),
        heirUserId: heir?.user.id ?? null,
        row,
        rows,
      });
    }
    return out;
  }

  return {
    async preview(user: CurrentUser): Promise<DeletionPreview> {
      if (platformAdmins.is(user)) return { blocked: 'platform_admin', decks: [] };
      const decks = (await plan(user, deps)).map(({ row: _row, rows: _rows, ...d }) => d);
      return { blocked: null, decks };
    },

    /** D575: undo from the mail's token; any miss is the same 410. */
    async reopen(
      token: string,
      ip: string,
      requestId: string,
      userAgent: string | null,
    ): Promise<{ token: string }> {
      try {
        await deps.rateLimits.enforce(rateKeys.reopenIp(ip), deps.reopenPerIpPerHour);
      } catch (err) {
        if (err instanceof HttpError && err.status === 429) {
          decisions.record('account.reopen', {
            outcome: 'refused',
            reason: 'rate_limited',
            requestId,
          });
        }
        throw err;
      }
      const out = await deps.transaction(async (t) => {
        const claim = await t.deletions.claimUndo(hashToken(token), now());
        if (!claim) return null;
        return { ...claim, deckIds: await t.deletions.reopenUser(claim.userId) };
      });
      if (!out) {
        decisions.record('account.reopen', { outcome: 'refused', reason: 'gone', requestId });
        throw gone('This account no longer exists', '/problems/account-gone');
      }
      out.deckIds.forEach((id) => deps.purgeDeck(id));
      decisions.record('account.reopen', {
        outcome: 'reopened',
        userId: out.userId,
        deletionId: out.deletionId,
        requestId,
      });
      return deps.openSession(out.userId, userAgent);
    },

    async close(user: CurrentUser, confirm: DeletionConfirm, requestId: string): Promise<void> {
      const refuse = (reason: Refusal, err: HttpError): HttpError => {
        decisions.record('account.delete', {
          outcome: 'refused',
          reason,
          requestId,
          userId: user.id,
        });
        return err;
      };
      const changed = () =>
        refuse(
          'changed',
          conflict('Your decks changed, review them again', '/problems/deletion-changed'),
        );
      if (platformAdmins.is(user)) {
        throw refuse(
          'platform_admin',
          new HttpError(
            403,
            '/problems/platform-admin',
            'Forbidden',
            'A platform admin account cannot be deleted',
          ),
        );
      }

      const at = now();
      const eraseAfter = new Date(at.getTime() + ACCOUNT_UNDO_DAYS * DAY_MS);
      const actor = { user, via: 'session' as const, requestId };

      const done = await deps.transaction(async (t) => {
        if (await t.deletions.lockUserClosed(user.id)) return null;
        const decks = await plan(user, t, (id) => t.decks.lockLive(id));
        // D730, D734: closing can remove or hand over these decks
        if (decks.length) recentStep.require(user);
        const byId = new Map(decks.map((d) => [d.deckId, d]));
        if (
          confirm.decks.length !== decks.length ||
          byId.size !== new Set(confirm.decks.map((c) => c.deckId)).size ||
          confirm.decks.some((c) => !byId.has(c.deckId))
        ) {
          throw changed();
        }
        for (const c of confirm.decks) {
          const d = byId.get(c.deckId)!;
          if (c.outcome === 'waiting' && d.outcome === 'handover') {
            throw refuse(
              'co_owner_must_inherit',
              unprocessableField('decks', 'co_owner_must_inherit'),
            );
          }
          const allowed =
            c.outcome === 'handover'
              ? d.members.some((m) => m.userId === c.heirUserId)
              : c.outcome === d.outcome;
          if (!allowed) throw changed();
        }
        if (!confirm.acknowledged && confirm.decks.some((c) => c.outcome !== 'handover')) {
          throw refuse('not_acknowledged', unprocessableField('acknowledged', 'not_acknowledged'));
        }

        const choices = confirm.decks.map((c) => ({ ...c, deck: byId.get(c.deckId)! }));
        const count = (o: string) => choices.filter((c) => c.outcome === o).length;
        const counts = {
          handedOver: count('handover'),
          waiting: count('waiting'),
          removed: count('removed'),
        };
        const token = generateToken();
        const deletionId = await t.deletions.insert({
          userId: user.id,
          closedAt: at,
          eraseAfter,
          undoTokenHash: hashToken(token),
          decksHandedOver: counts.handedOver,
          decksWaiting: counts.waiting,
          decksRemoved: counts.removed,
        });

        // before users.deleted_at: the hand-over needs the person still live (D576)
        const handovers: {
          deck: PlanDeck;
          heirId: string;
          reason: 'deletion_default' | 'deletion_choice';
        }[] = [];
        for (const c of choices) {
          if (c.outcome === 'handover') {
            const heirId = c.heirUserId!;
            const reason = heirId === c.deck.heirUserId ? 'deletion_default' : 'deletion_choice';
            await deps.deckService.handOver(t.tx, {
              deckId: c.deckId,
              toUserId: heirId,
              actor,
              reason,
              deletionId,
              keepFormerOwner: true,
            });
            handovers.push({ deck: c.deck, heirId, reason });
          } else if (c.outcome === 'waiting') {
            await deps.deckService.startWaiting(t.tx, {
              deckId: c.deckId,
              actor,
              deletionId,
              requestId,
            });
          } else {
            await t.decks.softDelete(c.deckId, at);
          }
        }

        await t.deletions.markUserClosed(user.id, at);
        const ended = await t.sessions.revokeAllForUser(user.id, at);
        await t.deletions.dropCredentials(user.id, at);
        await t.deletions.cancelInvites(user, at);

        // last, so a failed send rolls everything back (D573)
        try {
          await deps.mailer.send({
            to: user.email,
            ...accountClosedEmail({
              link: `${deps.origin}/account/reopen?t=${token}`,
              eraseDate: eraseAfter.toLocaleDateString('en-GB', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
                timeZone: 'UTC',
              }),
              ...counts,
            }),
            kind: 'other',
            allowClosed: true,
            idempotencyKey: deletionId,
            requestId,
          });
        } catch {
          throw serviceUnavailable('We could not send the confirmation email, try again');
        }
        const waiting = choices
          .filter((c) => c.outcome === 'waiting')
          .map((c) => ({ deckId: c.deckId, name: c.deck.name, members: c.deck.members.length }));
        return {
          deletionId,
          counts,
          handovers,
          waiting,
          touched: decks.map((d) => d.row.id),
          devicesForgotten: ended.devices,
        };
      });

      if (!done) return;
      for (const { deck, heirId, reason } of done.handovers) {
        deps.deckDecisions.record('deck.owner_change', {
          outcome: 'changed',
          reason,
          requestId,
          deckId: deck.deckId,
          deletionId: done.deletionId,
        });
        const heir = deck.rows.find((m) => m.user.id === heirId)!;
        try {
          await deps.mailer.send({
            to: heir.user.email,
            ...deckOwnerEmail({
              link: `${(await deps.deckOrigin?.(deck.deckId))?.url ?? deps.origin}/d/${deck.row.slug}`,
              deckName: deck.name,
              handedBy: user.displayName,
              language: deck.row.language as Language,
            }),
            kind: 'other',
            requestId,
          });
        } catch {
          // the hand-over stands; the heir sees the deck in the app
        }
      }
      await announceWaiting(deps, { requestId }, done.waiting);
      done.touched.forEach((id) => deps.purgeDeck(id));
      decisions.record('account.delete', {
        outcome: 'closed',
        requestId,
        userId: user.id,
        deletionId: done.deletionId,
        ...done.counts,
        devicesForgotten: done.devicesForgotten,
      });
    },
  };
}

export interface EraseTx {
  tx: DbExecutor;
  decks: Pick<DecksRepo, 'lockLive'>;
  memberships: Pick<MembershipsRepo, 'listByDeck'>;
  deletions: AccountDeletionsRepo;
}

export interface AccountEraseDeps {
  deletions: Pick<AccountDeletionsRepo, 'claimErase' | 'subject' | 'ownedDecks'>;
  transaction<T>(fn: (t: EraseTx) => Promise<T>): Promise<T>;
  deckService: Pick<DecksService, 'startWaiting'>;
  deckDecisions: DecisionLogger<DeckDecisions>;
  mailer: Pick<Mailer, 'send'>;
  adminEmails: readonly string[];
  origin: string;
  deleteDeckMedia(deckId: string): Promise<void>;
  deleteAvatar(userId: string): Promise<void>;
  usernameHoldDays: number;
  purgeDeck?(deckId: string): void;
  now: () => Date;
}

/**
 * D571: erases one closed account whose undo window has passed. Kept apart from the API service so
 * the worker needs none of the mail and session wiring. Throws on failure; the claim stays set and
 * the next run takes it again. Returns false when undo (or another run) already won the row.
 */
export function createAccountEraser(deps: AccountEraseDeps) {
  const { now } = deps;
  return {
    async erase(
      deletionId: string,
      jobId: string,
    ): Promise<false | { decksRemoved: number; decksWaiting: number }> {
      const userId = await deps.deletions.claimErase(deletionId, now());
      if (!userId) return false;
      const subject = await deps.deletions.subject(userId);
      if (!subject) throw new Error('user_missing');

      // Under lock: a live shared deck that gained another accepted member since close waits instead.
      const doomed = await deps.transaction(async (t) => {
        const ids: string[] = [];
        const waiting: { deckId: string; name: string; members: number }[] = [];
        for (const d of await t.deletions.ownedDecks(subject.accountId)) {
          if (d.kind === 'personal' || d.deletedAt) {
            ids.push(d.id);
            continue;
          }
          const live = await t.decks.lockLive(d.id);
          if (!live) continue;
          const others = (await t.memberships.listByDeck(d.id)).filter(
            (m) => m.membership.acceptedAt && m.user.id !== subject.id,
          );
          if (!others.length) {
            ids.push(d.id);
            continue;
          }
          await deps.deckService.startWaiting(t.tx, {
            deckId: d.id,
            actor: {
              // No session: the erase job acts for a closed account.
              user: {
                ...subject,
                displayName: '',
                secondStepAt: null,
                hasMethod: false,
                stepPassed: false,
              },
              via: 'session',
              requestId: jobId,
            },
            deletionId,
            requestId: jobId,
          });
          waiting.push({ deckId: d.id, name: live.name, members: others.length });
        }
        return { ids, waiting };
      });
      await announceWaiting(deps, { jobId }, doomed.waiting);

      // media first: each step is idempotent, so a crash retries cleanly
      for (const id of doomed.ids) await deps.deleteDeckMedia(id);
      await deps.deleteAvatar(subject.id);

      const at = now();
      await deps.transaction((t) =>
        t.deletions.erase({
          deletionId,
          userId: subject.id,
          accountId: subject.accountId,
          email: subject.email,
          username: subject.username,
          holdUntil: new Date(at.getTime() + deps.usernameHoldDays * DAY_MS),
          at,
        }),
      );
      doomed.ids.forEach((id) => deps.purgeDeck?.(id));
      return { decksRemoved: doomed.ids.length, decksWaiting: doomed.waiting.length };
    },
  };
}

export type AccountService = ReturnType<typeof createAccountService>;
