import type { DbExecutor, DbTx } from '@gobbit/db';
import type { Item, MemberRole, PublicItem } from '@gobbit/shared';
import {
  REPORT_DAILY_CAP,
  REPORT_NOTE_MAX,
  REPORT_VISITOR_DECK_DAILY_CAP,
  REPORTS_LIST_MAX,
  reportInputSchema,
  type CloseReports,
  type MyReport,
  type ReportsList,
} from '@gobbit/shared/reports';
import { authorize, type MembershipLookup } from '../access/authorize';
import { conflict, HttpError, notFound } from '../errors/http-errors';
import type { DecisionLogger } from '../lib/decision-event';
import type { LogHash } from '../lib/log-hash';
import { resolveDeck } from '../lib/resolve-deck';
import type { DecksRepo } from '../repositories/decks.repo';
import type { ReportRow, ReportsRepo } from '../repositories/reports.repo';
import type { Actor } from '../types';
import type { PublicDeckRow, PublicDeckService } from './public-deck.service';
import type { ReportDecisions } from './reports.events';

const DAY_MS = 86_400_000;
// the card read's own detail, so an unreportable card answers exactly like an unreadable one
const ITEM_NOT_FOUND = 'Item not found';

/** A card a visitor may report. */
export type VisitorCard = { deck: PublicDeckRow; item: PublicItem };

export type VisitorOutcome =
  | { kind: 'sent' }
  | { kind: 'not_found' }
  /** `card` only picks the page's language; null = not a card a visitor can see. */
  | { kind: 'limited'; card: VisitorCard | null; retryAfterSeconds?: number }
  | {
      kind: 'invalid';
      card: VisitorCard;
      values: { reason: string; note: string };
      errors: { reason?: 'missing'; note?: 'required' | 'too_long' };
    };

const toMyReport = (r: ReportRow): MyReport => ({
  id: r.id,
  reason: r.reason,
  note: r.note,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

export function createReportsService(deps: {
  db: DbExecutor;
  repo: Pick<
    ReportsRepo,
    | 'findOpenByMember'
    | 'upsertOpen'
    | 'deleteOpenByMember'
    | 'countCreatedSince'
    | 'listOpenByDeck'
    | 'closeOpenForItem'
    | 'countVisitorSince'
    | 'insertVisitor'
    | 'isReadable'
  >;
  /** A deck's live members with their role, the account's implicit owners included. */
  deckMembers: (deckId: string) => Promise<{ userId: string; role: MemberRole }[]>;
  publicDecks: Pick<PublicDeckService, 'itemById'>;
  logHash: LogHash;
  decks: DecksRepo;
  memberships: MembershipLookup;
  /** The member item read (membership, visibility, reveal: 404). */
  getItem: (actor: Actor, itemId: string) => Promise<Item>;
  decisions: DecisionLogger<ReportDecisions>;
  now: () => Date;
}) {
  const {
    db,
    repo,
    deckMembers,
    decks,
    memberships,
    getItem,
    decisions,
    now,
    publicDecks,
    logHash,
  } = deps;

  /** D632: a readable, published card on a shared or communal deck. */
  async function loadCard(actor: Actor, itemId: string): Promise<Item> {
    const item = await getItem(actor, itemId);
    const deck = await decks.findById(item.deckId);
    if (item.status !== 'published' || !deck || deck.kind === 'personal') {
      throw notFound(ITEM_NOT_FOUND);
    }
    return item;
  }

  /** FR-002: the card page's own visibility, on communal decks only. */
  async function visitorForm(itemId: string): Promise<VisitorCard | null> {
    const found = await publicDecks.itemById(itemId);
    return found?.deck.kind === 'communal' ? found : null;
  }

  /**
   * D638: a stranger's report, in the contract's order. Nothing about them is stored; events
   * carry a keyed hash of the address only.
   */
  async function visitorSubmit(input: {
    itemId: string;
    /** Set on a deck's own host: only that deck's cards answer there. */
    hostSlug?: string;
    body: Record<string, unknown>;
    ip: string;
    requestId: string;
    /** Counts the address; seconds to wait when it is over its limit. */
    checkIp: () => number | null;
  }): Promise<VisitorOutcome> {
    const who = {
      channel: 'visitor',
      requestId: input.requestId,
      ipHash: logHash('ip', input.ip),
    };
    const findCard = async () => {
      const found = await visitorForm(input.itemId);
      return !found || (input.hostSlug && found.deck.slug !== input.hostSlug) ? null : found;
    };

    if (input.body.website) {
      decisions.record('report.submit', { outcome: 'dropped', reason: 'honeypot', ...who });
      return { kind: 'sent' };
    }
    const retryAfterSeconds = input.checkIp();
    if (retryAfterSeconds !== null) {
      decisions.record('report.submit', { outcome: 'refused', reason: 'per_ip', ...who });
      return { kind: 'limited', card: await findCard(), retryAfterSeconds };
    }
    const found = await findCard();
    if (!found) {
      decisions.record('report.submit', { outcome: 'refused', reason: 'not_found', ...who });
      return { kind: 'not_found' };
    }
    const card = { ...who, deckId: found.deck.id, itemId: found.item.id };

    const parsed = reportInputSchema.safeParse(input.body);
    if (!parsed.success) {
      decisions.record('report.submit', { outcome: 'refused', reason: 'invalid', ...card });
      const text = (v: unknown) => (typeof v === 'string' ? v : '');
      const values = { reason: text(input.body.reason), note: text(input.body.note) };
      const failed = new Set(parsed.error.issues.map((i) => i.path[0]));
      return {
        kind: 'invalid',
        card: found,
        values,
        errors: {
          ...(failed.has('reason') && { reason: 'missing' as const }),
          ...(failed.has('note') && {
            // CRLF from the form counts once, as it is stored
            note:
              [...values.note.replace(/\r/g, '').trim()].length > REPORT_NOTE_MAX
                ? ('too_long' as const)
                : ('required' as const),
          }),
        },
      };
    }

    // shortcut: concurrent submits can pass the ceiling by a few; lock per deck if that matters
    const since = new Date(now().getTime() - DAY_MS);
    if ((await repo.countVisitorSince(found.deck.id, since)) >= REPORT_VISITOR_DECK_DAILY_CAP) {
      decisions.record('report.submit', { outcome: 'refused', reason: 'deck_ceiling', ...card });
      return { kind: 'limited', card: found };
    }

    const reportId = await repo.insertVisitor({
      ...parsed.data,
      deckId: found.deck.id,
      itemId: found.item.id,
    });
    decisions.record('report.submit', {
      outcome: 'accepted',
      ...card,
      reportId,
      reportReason: parsed.data.reason,
    });
    return { kind: 'sent' };
  }

  /** D639: each reporter's own access decides their notice, never the curator's. */
  async function recordNotices(
    requestId: string,
    deckId: string,
    itemId: string,
    closed: Awaited<ReturnType<ReportsRepo['closeOpenForItem']>>,
  ): Promise<void> {
    const roles = new Map((await deckMembers(deckId)).map((m) => [m.userId, m.role]));
    // readability depends on the role alone: one query per role, however many reporters
    const readable = new Map<MemberRole, boolean>();
    for (const { id, reporterUserId, fromVisitor } of closed) {
      const who = {
        requestId,
        reportId: id,
        ...(reporterUserId && { reporterId: reporterUserId }),
      };
      const role = reporterUserId ? roles.get(reporterUserId) : undefined;
      if (role && !readable.has(role)) readable.set(role, await repo.isReadable(itemId, role));
      if (fromVisitor) {
        decisions.record('report.notice', { outcome: 'skipped', reason: 'visitor', ...who });
      } else if (!reporterUserId) {
        decisions.record('report.notice', { outcome: 'skipped', reason: 'former_member', ...who });
      } else if (!role || !readable.get(role)) {
        decisions.record('report.notice', { outcome: 'skipped', reason: 'no_access', ...who });
      } else {
        decisions.record('report.notice', { outcome: 'created', ...who });
      }
    }
  }

  return {
    visitorForm,
    visitorSubmit,

    async getMine(actor: Actor, itemId: string): Promise<{ report: MyReport | null }> {
      const item = await loadCard(actor, itemId);
      const row = await repo.findOpenByMember(item.id, actor.user.id);
      return { report: row && toMyReport(row) };
    },

    async submit(
      actor: Actor,
      itemId: string,
      body: unknown,
    ): Promise<{ report: MyReport; created: boolean }> {
      const who = { requestId: actor.requestId!, actorId: actor.user.id };
      let item: Item;
      try {
        item = await loadCard(actor, itemId);
      } catch (e) {
        if (e instanceof HttpError && e.status === 404) {
          decisions.record('report.submit', { outcome: 'refused', reason: 'not_found', ...who });
        }
        throw e;
      }
      const card = { ...who, deckId: item.deckId, itemId: item.id };

      const input = reportInputSchema.safeParse(body);
      if (!input.success) {
        decisions.record('report.submit', { outcome: 'refused', reason: 'invalid', ...card });
        throw input.error;
      }

      const existing = await repo.findOpenByMember(item.id, actor.user.id);
      if (!existing) {
        // shortcut: concurrent submits can pass the cap by a few; lock per member if that matters
        const since = new Date(now().getTime() - DAY_MS);
        const { count, oldest } = await repo.countCreatedSince(actor.user.id, since);
        if (count >= REPORT_DAILY_CAP) {
          decisions.record('report.submit', { outcome: 'refused', reason: 'daily_limit', ...card });
          const wait = Math.ceil((oldest!.getTime() + DAY_MS - now().getTime()) / 1000);
          throw new HttpError(
            429,
            '/problems/report-limit',
            'Too Many Requests',
            'You have reached the daily report limit, try again later',
            undefined,
            { headers: { 'Retry-After': String(Math.max(1, wait)) } },
          );
        }
      }

      const row = await repo.upsertOpen({
        ...input.data,
        deckId: item.deckId,
        itemId: item.id,
        reporterUserId: actor.user.id,
      });
      decisions.record('report.submit', {
        outcome: 'accepted',
        reason: existing ? 'updated' : 'new',
        ...card,
        reportId: row.id,
        reportReason: row.reason,
      });
      return { report: toMyReport(row), created: !existing };
    },

    async withdraw(actor: Actor, itemId: string): Promise<void> {
      const item = await loadCard(actor, itemId);
      const row = await repo.findOpenByMember(item.id, actor.user.id);
      if (!row || !(await repo.deleteOpenByMember(item.id, actor.user.id))) {
        throw notFound(ITEM_NOT_FOUND);
      }
      decisions.record('report.withdraw', {
        outcome: 'accepted',
        requestId: actor.requestId!,
        actorId: actor.user.id,
        itemId: item.id,
        reportId: row.id,
      });
    },

    /** D634: open reports grouped by card, for publishers. */
    async listForDeck(actor: Actor, idOrSlug: string): Promise<ReportsList> {
      const deck = await resolveDeck(decks, idOrSlug, actor.user);
      await authorize(actor.user, deck, 'item.publish', memberships);
      const groups = await repo.listOpenByDeck(deck.id, REPORTS_LIST_MAX + 1);
      return {
        data: groups.slice(0, REPORTS_LIST_MAX).map(({ item, latestAt, reports }) => ({
          item: { ...item, href: `/i/${item.id}` },
          latestAt: latestAt.toISOString(),
          reports: reports.map((r) => ({
            id: r.id,
            reason: r.reason,
            note: r.note,
            createdAt: r.createdAt.toISOString(),
            reporter: r.fromVisitor
              ? { kind: 'visitor' as const }
              : r.name === null
                ? { kind: 'former_member' as const }
                : { kind: 'member' as const, name: r.name },
          })),
        })),
        truncated: groups.length > REPORTS_LIST_MAX,
      };
    },

    /** D635: one close answers every open report on the card. */
    async close(
      actor: Actor,
      itemId: string,
      outcome: CloseReports['outcome'],
    ): Promise<{ closed: number }> {
      // not loadCard: a card archived meanwhile must answer 409, not 404
      const item = await getItem(actor, itemId);
      const card = {
        requestId: actor.requestId!,
        actorId: actor.user.id,
        deckId: item.deckId,
        itemId: item.id,
      };
      const deck = await decks.findById(item.deckId);
      if (!deck) throw notFound(ITEM_NOT_FOUND);
      try {
        await authorize(actor.user, deck, 'item.publish', memberships, ITEM_NOT_FOUND);
      } catch (e) {
        if (e instanceof HttpError && e.status === 403) {
          decisions.record('report.close', { outcome: 'refused', reason: 'forbidden', ...card });
        }
        throw e;
      }

      const closed = await repo.closeOpenForItem(db, item.id, outcome, actor.user.id);
      if (closed.length === 0) {
        decisions.record('report.close', {
          outcome: 'refused',
          reason: 'no_open_reports',
          ...card,
        });
        throw conflict('This card has no open reports', '/problems/no-open-reports');
      }
      decisions.record('report.close', { outcome, ...card, count: closed.length });
      if (outcome === 'fixed') {
        await recordNotices(card.requestId, item.deckId, item.id, closed);
      }
      return { closed: closed.length };
    },

    /**
     * D636: closes a card's open reports inside the removal's own transaction. Run it as the last
     * hook, so a failing earlier one leaves no record of a close that rolled back.
     */
    async closeForRemoval(tx: DbTx, itemId: string, actor: Actor): Promise<void> {
      const closed = await repo.closeOpenForItem(tx, itemId, 'card_removed', actor.user.id);
      if (closed.length === 0) return;
      decisions.record('report.close', {
        outcome: 'card_removed',
        requestId: actor.requestId ?? 'internal',
        actorId: actor.user.id,
        itemId,
        count: closed.length,
      });
    },
  };
}

export type ReportsService = ReturnType<typeof createReportsService>;
