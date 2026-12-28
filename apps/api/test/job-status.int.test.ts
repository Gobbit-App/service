import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PgBoss } from 'pg-boss';
import { withTestDb } from '@gobbit/db/test';
import { BOSS_SCHEMA, createBoss } from '../src/jobs/boss';
import { ensureQueues } from '../src/jobs/ensure-queues';
import { QUEUES } from '../src/jobs/queues';
import { createUsageRepo } from '../src/repositories/usage.repo';

const SECRET = 'payload-marker';
const INTERNAL = '__pgboss__send-it';

describe('usage repo jobStatus (071, D699, D703)', () => {
  const t = withTestDb();
  let boss: PgBoss;

  beforeAll(async () => {
    boss = createBoss(t.url, 'sender');
    await boss.start();
    await ensureQueues(boss);
  });

  afterAll(async () => {
    await boss?.stop({ graceful: false });
  });

  // a new repo per read: the 10 s cache would otherwise serve stale rows
  const read = () => createUsageRepo(t.db).jobStatus();
  const status = async (queue: string) => (await read()).find((s) => s.queue === queue)!;

  async function run(queue: string, outcome: 'complete' | 'fail', retryLimit = 0) {
    await boss.send(queue, { marker: SECRET }, { retryLimit, retryDelay: 0 });
    await attempt(queue, outcome);
  }

  async function attempt(queue: string, outcome: 'complete' | 'fail') {
    const [job] = await boss.fetch(queue);
    expect(job).toBeDefined();
    await boss[outcome](queue, job!.id, { marker: SECRET });
  }

  it('reports a never-run queue with zeros and nothing else', async () => {
    expect(await status(QUEUES.pruneWaitlist)).toEqual({
      queue: QUEUES.pruneWaitlist,
      lastSuccess: null,
      lastResult: null,
      failed: 0,
      failedLastHour: 0,
      scheduledSince: null,
    });
  });

  it('keeps the last success when a later job fails, and the newest result wins', async () => {
    const before = Date.now() / 1000;
    await run(QUEUES.embedSweep, 'complete');
    const ok = await status(QUEUES.embedSweep);
    expect(ok).toMatchObject({ lastResult: 1, failed: 0, failedLastHour: 0 });
    expect(ok.lastSuccess).toBeGreaterThan(before - 60);
    expect(ok.lastSuccess).toBeLessThan(before + 60);

    await run(QUEUES.embedSweep, 'fail');
    expect(await status(QUEUES.embedSweep)).toMatchObject({
      lastSuccess: ok.lastSuccess,
      lastResult: 0,
      failed: 1,
      failedLastHour: 1,
    });

    await run(QUEUES.ingestSweep, 'fail');
    await run(QUEUES.ingestSweep, 'complete');
    expect(await status(QUEUES.ingestSweep)).toMatchObject({ lastResult: 1, failed: 1 });
  });

  it('counts a job once, and only after its last try', async () => {
    const queue = QUEUES.usagePoll;
    await run(queue, 'fail', 2);
    expect(await status(queue)).toMatchObject({ lastResult: null, failed: 0, failedLastHour: 0 });
    await attempt(queue, 'fail');
    expect(await status(queue)).toMatchObject({ lastResult: null, failed: 0 });
    await attempt(queue, 'fail');
    expect(await status(queue)).toMatchObject({ lastResult: 0, failed: 1, failedLastHour: 1 });
  });

  it('drops a failure older than an hour from failedLastHour only', async () => {
    const queue = QUEUES.mediaSweep;
    await run(queue, 'fail');
    await t.pool.query(
      `update ${BOSS_SCHEMA}.job set completed_on = now() - interval '61 minutes' where name = $1`,
      [queue],
    );
    expect(await status(queue)).toMatchObject({ lastResult: 0, failed: 1, failedLastHour: 0 });
  });

  it('keeps scheduledSince across a re-schedule', async () => {
    const queue = QUEUES.pruneSignIns;
    await boss.schedule(queue, '0 0 1 1 *');
    await t.pool.query(
      `update ${BOSS_SCHEMA}.schedule set created_on = now() - interval '3 days' where name = $1`,
      [queue],
    );
    const first = (await status(queue)).scheduledSince;
    expect(first).toBeLessThan(Date.now() / 1000 - 2 * 86_400);
    await boss.schedule(queue, '0 0 2 1 *');
    expect((await status(queue)).scheduledSince).toBe(first);
  });

  it('leaves out other queues and never selects job data or output', async () => {
    await boss.createQueue(INTERNAL);
    await run(INTERNAL, 'complete');
    await boss.schedule(INTERNAL, '0 0 1 1 *');
    const query = vi.spyOn(t.pool, 'query');

    const all = await read();

    // only app queue names, so the gauges never raise a label overflow
    expect(all.map((s) => s.queue)).toEqual(Object.values(QUEUES));
    expect(JSON.stringify(all)).not.toContain(SECRET);
    const sent = JSON.stringify(query.mock.calls);
    expect(sent).toContain('completed_on');
    expect(sent).not.toMatch(/\b(data|output)\b|\*\s+FROM/i);
    query.mockRestore();
  });

  it('shares one load for 10 s', async () => {
    let at = 0;
    const repo = createUsageRepo(t.db, () => at);
    const first = repo.jobStatus();
    at = 9_999;
    expect(repo.jobStatus()).toBe(first);
    at = 10_000;
    expect(repo.jobStatus()).not.toBe(first);
    await repo.jobStatus();
  });

  it('does not cache a failed load', async () => {
    const repo = createUsageRepo(t.db);
    const query = vi.spyOn(t.pool, 'query').mockRejectedValue(new Error('down') as never);
    await expect(repo.jobStatus()).rejects.toThrow();
    query.mockRestore();
    await expect(repo.jobStatus()).resolves.toHaveLength(Object.values(QUEUES).length);
  });
});
