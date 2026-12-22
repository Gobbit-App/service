import type { DbExecutor, DbTx } from '@gobbit/db';
import type { Item } from '@gobbit/shared';
import {
  REPORT_DAILY_CAP,
  REPORTS_LIST_MAX,
  reportInputSchema,
  type CloseReports,
  type MyReport,
  type ReportsList,
} from '@gobbit/shared/reports';
import { authorize, type MembershipLookup } from '../access/authorize';
import { conflict, HttpError, notFound } from '../errors/http-errors';
import type { DecisionLogger } from '../lib/decision-event';
import { resolveDeck } from '../lib/resolve-deck';
import type { DecksRepo } from '../repositories/decks.repo';
import type { ReportRow, ReportsRepo } from '../repositories/reports.repo';
import type { Actor } from '../types';
import type { ReportDecisions } from './reports.events';

const DAY_MS = 86_400_000;
// the card read's own detail, so an unreportable card answers exactly like an unreadable one
const ITEM_NOT_FOUND = 'Item not found';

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
  >;
  decks: DecksRepo;
  memberships: MembershipLookup;
  /** The member item read (membership, visibility, reveal: 404). */
  getItem: (actor: Actor, itemId: string) => Promise<Item>;
  decisions: DecisionLogger<ReportDecisions>;
  now: () => Date;
}) {
  const { db, repo, decks, memberships, getItem, decisions, now } = deps;

  /** D632: a readable, published card on a shared or communal deck. */
  async function loadCard(actor: Actor, itemId: string): Promise<Item> {
    const item = await getItem(actor, itemId);
    const deck = await decks.findById(item.deckId);
    if (item.status !== 'published' || !deck || deck.kind === 'personal') {
      throw notFound(ITEM_NOT_FOUND);
    }
    return item;
  }

  return {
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
