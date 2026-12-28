import { sql } from 'drizzle-orm';
import type { Db } from '@gobbit/db';
import { BOSS_SCHEMA } from '../jobs/boss.js';
import { QUEUES } from '../jobs/queues.js';

const QUEUE_STATS_TTL_MS = 10_000;
const QUEUE_LIST: readonly string[] = Object.values(QUEUES);

export type QueueStats = {
  depth: { queue: string; state: string; count: number }[];
  /** Only queues with a job waiting in `created`. */
  oldestAgeSeconds: { queue: string; seconds: number }[];
};

/** Times are unix seconds, null when there is none. */
export type JobStatus = {
  queue: string;
  lastSuccess: number | null;
  /** 1 completed, 0 failed (no tries left). */
  lastResult: 0 | 1 | null;
  failed: number;
  failedLastHour: number;
  scheduledSince: number | null;
};

export function createUsageRepo(db: Db, now: () => number = Date.now) {
  /** One load shared by concurrent and fast scrapes for 10 s; a failed one is not kept. */
  function cache<T>(load: () => Promise<T>): () => Promise<T> {
    let cached: { at: number; value: Promise<T> } | null = null;
    return () => {
      const t = now();
      if (cached && t - cached.at < QUEUE_STATS_TTL_MS) return cached.value;
      const value = load();
      cached = { at: t, value };
      value.catch(() => {
        if (cached?.value === value) cached = null;
      });
      return value;
    };
  }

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

  async function loadJobStatus(): Promise<JobStatus[]> {
    const [jobs, schedules] = await Promise.all([
      db.execute<{
        name: string;
        last_success: number | null;
        last_state: string;
        failed: number;
        failed_last_hour: number;
      }>(sql`
        SELECT name,
          extract(epoch FROM max(completed_on) FILTER (WHERE state = 'completed'))::float8
            AS last_success,
          (array_agg(state::text ORDER BY completed_on DESC))[1] AS last_state,
          count(*) FILTER (WHERE state = 'failed')::int AS failed,
          count(*) FILTER (
            WHERE state = 'failed' AND completed_on > now() - interval '1 hour'
          )::int AS failed_last_hour
        FROM ${sql.identifier(BOSS_SCHEMA)}.job
        WHERE state IN ('completed', 'failed') AND name IN ${QUEUE_LIST}
        GROUP BY name
      `),
      db.execute<{ name: string; since: number }>(sql`
        SELECT name, extract(epoch FROM min(created_on))::float8 AS since
        FROM ${sql.identifier(BOSS_SCHEMA)}.schedule
        WHERE name IN ${QUEUE_LIST}
        GROUP BY name
      `),
    ]);
    const byName = new Map(jobs.rows.map((r) => [r.name, r]));
    const since = new Map(schedules.rows.map((r) => [r.name, r.since]));
    return QUEUE_LIST.map((queue) => {
      const r = byName.get(queue);
      return {
        queue,
        lastSuccess: r?.last_success ?? null,
        lastResult: r ? (r.last_state === 'completed' ? 1 : 0) : null,
        failed: r?.failed ?? 0,
        failedLastHour: r?.failed_last_hour ?? 0,
        scheduledSince: since.get(queue) ?? null,
      };
    });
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

    /** D564/R5: one grouped query. */
    queueStats: cache(loadQueueStats),

    /** D699, D703: one entry per app queue; never reads job data or output. */
    jobStatus: cache(loadJobStatus),
  };
}

export type UsageRepo = ReturnType<typeof createUsageRepo>;
