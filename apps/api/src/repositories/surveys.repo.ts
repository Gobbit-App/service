import { asc, eq, sql } from 'drizzle-orm';
import { decks, items, surveyResponses, users, type Db, type DbTx } from '@gobbit/db';
import { conflict } from '../errors/http-errors';
import { findPgError } from '../errors/pg-error-map';

export const SURVEY_ALREADY_ANSWERED_PROBLEM = '/problems/survey-already-answered';

export interface SurveyCounts {
  /** answer index to number of responses that picked it */
  counts: Record<number, number>;
  other: number;
  total: number;
  mine: { choices: number[]; other: string | null } | null;
}

export type SurveysRepo = ReturnType<typeof createSurveysRepo>;

export function createSurveysRepo(db: Db) {
  return {
    async hasResponses(itemId: string): Promise<boolean> {
      const [row] = await db
        .select({ one: sql<number>`1` })
        .from(surveyResponses)
        .where(eq(surveyResponses.itemId, itemId))
        .limit(1);
      return !!row;
    },

    async insertResponse(
      tx: DbTx,
      v: { itemId: string; userId: string; choices: number[]; other: string | null },
    ) {
      try {
        await tx.insert(surveyResponses).values(v);
      } catch (err) {
        if (findPgError(err)?.constraint === 'survey_responses_once_uq') {
          throw conflict('You already answered this survey', SURVEY_ALREADY_ANSWERED_PROBLEM);
        }
        throw err;
      }
    },

    async statesFor(userId: string, itemIds: string[]): Promise<Map<string, SurveyCounts>> {
      const out = new Map<string, SurveyCounts>();
      if (itemIds.length === 0) return out;
      const rows = await db.execute<{
        item_id: string;
        total: number;
        others: number;
        counts: Record<string, number> | null;
        mine: number[] | null;
        mine_other: string | null;
      }>(sql`
        SELECT r.item_id,
          count(*)::int AS total,
          count(r.other)::int AS others,
          (SELECT jsonb_object_agg(x.idx, x.n) FROM (
             SELECT u.idx, count(*)::int AS n
             FROM survey_responses r2, unnest(r2.choices) AS u(idx)
             WHERE r2.item_id = r.item_id GROUP BY u.idx) x) AS counts,
          (jsonb_agg(to_jsonb(r.choices)) FILTER (WHERE r.user_id = ${userId}::uuid)) -> 0 AS mine,
          (array_agg(r.other) FILTER (WHERE r.user_id = ${userId}::uuid))[1] AS mine_other
        FROM survey_responses r
        WHERE r.item_id IN (${sql.join(
          itemIds.map((i) => sql`${i}::uuid`),
          sql`, `,
        )})
        GROUP BY r.item_id`);
      for (const r of rows.rows) {
        out.set(r.item_id, {
          counts: Object.fromEntries(
            Object.entries(r.counts ?? {}).map(([k, n]): [number, number] => [Number(k), n]),
          ),
          other: r.others,
          total: r.total,
          mine: r.mine ? { choices: r.mine, other: r.mine_other } : null,
        });
      }
      return out;
    },

    /** Every response with its member's username (null when removed), ordered by Other text, never by time. */
    async resultsDetail(itemId: string) {
      return db
        .select({
          choices: surveyResponses.choices,
          other: surveyResponses.other,
          username: users.username,
        })
        .from(surveyResponses)
        .leftJoin(users, eq(users.id, surveyResponses.userId))
        .where(eq(surveyResponses.itemId, itemId))
        .orderBy(asc(surveyResponses.other), asc(users.username));
    },

    /** 'update' for edits that must see a stable response set, 'share' for an answer being inserted. */
    async lockItem(tx: DbTx, itemId: string, mode: 'update' | 'share') {
      const [row] = await tx
        .select({
          id: items.id,
          deckId: items.deckId,
          status: items.status,
          deletedAt: items.deletedAt,
          payload: items.payload,
          publicSurveys: sql<boolean>`exists (select 1 from ${decks} d where d.id = ${items.deckId} and d.deleted_at is null and d.is_public and d.surveys_public and d.kind = 'communal')`,
          now: sql<Date>`now()`.mapWith((v) => new Date(v)),
        })
        .from(items)
        .where(eq(items.id, itemId))
        .for(mode);
      return row ?? null;
    },

    async usernameOf(tx: DbTx, userId: string): Promise<string | null> {
      const [row] = await tx
        .select({ username: users.username })
        .from(users)
        .where(eq(users.id, userId));
      return row?.username ?? null;
    },
  };
}
