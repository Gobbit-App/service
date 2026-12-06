import { sql } from 'drizzle-orm';
import type { Db } from '@gobbit/db';
import { BOSS_SCHEMA } from '../jobs/boss.js';

const QUEUE_STATS_TTL_MS = 10_000;

export type QueueStats = {
  depth: { queue: string; state: string; count: number }[];
  /** Only queues with a job waiting in `created`. */
  oldestAgeSeconds: { queue: string; seconds: number }[];
};

export function createUsageRepo(db: Db, now: () => number = Date.now) {
  let cached: { at: number; value: Promise<QueueStats> } | null = null;

  async function loadQueueStats(): Promise<QueueStats> {
    const rows = await db.execute<{
      name: string;
      state: string;
      count: number;
      oldest_age: number | null;
    }>(sql`
      SELECT name, state::text AS state, count(*)::int AS count,
        extract(epoch FROM now() - min(created_on))::float8 AS oldest_age
      FROM ${sql.identifier(BOSS_SCHEMA)}.job
      WHERE state IN ('created', 'retry', 'active')
      GROUP BY name, state
    `);
    const list = rows.rows;
    return {
      depth: list.map((r) => ({ queue: r.name, state: r.state, count: r.count })),
      oldestAgeSeconds: list
        .filter((r) => r.state === 'created' && r.oldest_age !== null)
        .map((r) => ({ queue: r.name, seconds: Math.max(0, r.oldest_age as number) })),
    };
  }

  return {
    async growthCounts(): Promise<{
      users: number;
      decks: number;
      cards: number;
      waitlist: number;
    }> {
      const { rows } = await db.execute<{
        users: number;
        decks: number;
        cards: number;
        waitlist: number;
      }>(sql`
        SELECT
          (SELECT count(*) FROM users WHERE deleted_at IS NULL)::int AS users,
          (SELECT count(*) FROM decks WHERE deleted_at IS NULL)::int AS decks,
          (SELECT count(*) FROM items WHERE deleted_at IS NULL)::int AS cards,
          (SELECT count(*) FROM waitlist_entries WHERE status <> 'removed')::int AS waitlist
      `);
      return rows[0]!;
    },

    async modelSpendToday(
      dayStart: Date,
    ): Promise<{ feature: 'embeddings' | 'ask' | 'extraction'; usd: number }[]> {
      const { rows } = await db.execute<{
        feature: 'embeddings' | 'ask' | 'extraction';
        usd: string;
      }>(sql`
        SELECT CASE WHEN purpose LIKE 'embed_%' THEN 'embeddings'
                    WHEN purpose = 'ask' THEN 'ask' ELSE 'extraction' END AS feature,
               sum(cost_usd)::text AS usd
        FROM llm_calls
        WHERE created_at >= ${dayStart.toISOString()}::timestamptz
        GROUP BY 1
      `);
      return rows.map((r) => ({ feature: r.feature, usd: Number(r.usd) }));
    },

    /** D564/R5: one grouped query, shared by concurrent and fast scrapes for 10 s. */
    queueStats(): Promise<QueueStats> {
      const t = now();
      if (cached && t - cached.at < QUEUE_STATS_TTL_MS) return cached.value;
      const value = loadQueueStats();
      cached = { at: t, value };
      value.catch(() => {
        if (cached?.value === value) cached = null;
      });
      return value;
    },
  };
}

export type UsageRepo = ReturnType<typeof createUsageRepo>;
