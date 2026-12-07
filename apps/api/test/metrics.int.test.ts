import { createServer } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PgBoss } from 'pg-boss';
import { createDeck } from '@gobbit/db/test';
import { createBoss } from '../src/jobs/boss';
import { ensureQueues } from '../src/jobs/ensure-queues';
import { QUEUES } from '../src/jobs/queues';
import { createAnonRateLimiter } from '../src/lib/anon-rate-limiter';
import { registerQueueGauges, withJobMetrics } from '../src/metrics/job-metrics';
import { initMetrics } from '../src/metrics/registry';
import { startMetricsServer, type MetricsServer } from '../src/metrics/server';
import { createUsageRepo } from '../src/repositories/usage.repo';
import { captureLogger } from './capture-logger';
import { setupApiTest } from './helpers';

const IP_HEADER = 'x-test-client-ip';
const IP = '10.9.8.7';

// the worker registry is created first so the app (built in setupApiTest) picks up the api one
const workerRegistry = initMetrics({ process: 'worker' });
const apiRegistry = initMetrics({ process: 'api' });

const freePort = () =>
  new Promise<number>((resolve) => {
    const s = createServer().listen(0, () => {
      const { port } = s.address() as { port: number };
      s.close(() => resolve(port));
    });
  });

async function scrape(port: number): Promise<string> {
  const res = await fetch(`http://127.0.0.1:${port}/metrics`);
  expect(res.status).toBe(200);
  return res.text();
}

const value = (out: string, series: string) =>
  Number(new RegExp(`^${series.replace(/[{}]/g, '\\$&')} (\\S+)$`, 'm').exec(out)?.[1] ?? NaN);

const REFUSED = 'gobbit_decisions_total{event="rate_limit.refused",outcome="refused"}';
const log = captureLogger();

describe('metrics (059)', () => {
  const ctx = setupApiTest({
    env: { CLIENT_IP_HEADER: IP_HEADER },
    anonLimiter: createAnonRateLimiter({ limit: 1 }),
    // limit 0 refuses the first request, so each bucket trips on its own
    anonSearchLimiter: createAnonRateLimiter({ limit: 0 }),
    waitlistLimiter: createAnonRateLimiter({ limit: 0 }),
    logger: log.logger,
  });
  let boss: PgBoss;
  let apiServer: MetricsServer | undefined;
  let workerServer: MetricsServer | undefined;
  let apiPort: number;
  let workerPort: number;

  beforeAll(async () => {
    boss = createBoss(ctx.t.url, 'sender');
    await boss.start();
    await ensureQueues(boss);
    registerQueueGauges(workerRegistry, createUsageRepo(ctx.t.db));
    apiPort = await freePort();
    workerPort = await freePort();
    apiServer = startMetricsServer({ METRICS_PORT: apiPort }, apiRegistry);
    workerServer = startMetricsServer({ METRICS_PORT: workerPort }, workerRegistry);
    await vi.waitFor(() => scrape(apiPort));
    await createDeck(ctx.t.db, ctx.world.owner, {
      slug: 'metrics-deck',
      kind: 'communal',
      isPublic: true,
    });
  });

  afterAll(async () => {
    await apiServer?.close();
    await workerServer?.close();
    await boss?.stop({ graceful: false });
  });

  it('counts a 200, a 404 and a rate-limited request without identifying anyone', async () => {
    const headers = { [IP_HEADER]: IP };
    const get = (path: string) => ctx.app.request(path, { headers });
    expect((await get('/health')).status).toBe(200);
    expect((await get('/no-such-route')).status).toBe(404);
    expect((await get('/public/metrics-deck')).status).toBe(200);
    expect((await get('/public/metrics-deck')).status).toBe(429);

    const out = await scrape(apiPort);
    expect(out).toMatch(/^gobbit_build_info\{[^}]*process="api"[^}]*\} 1$/m);
    const req = (route: string, cls: string) =>
      value(out, `gobbit_http_requests_total{route="${route}",status_class="${cls}"}`);
    expect(req('/public/:slug', '2xx')).toBe(1);
    expect(req('/public/:slug', '4xx')).toBe(1);
    expect(req('unmatched', '4xx')).toBeGreaterThanOrEqual(1);
    expect(value(out, REFUSED)).toBe(1);
    await log.flush();
    expect(log.lines.filter((l) => l.event === 'rate_limit.refused').map((l) => l.bucket)).toEqual([
      'public_read',
    ]);
    expect(out).not.toContain('@');
    expect(out).not.toContain(IP);
    expect(out).not.toContain(ctx.world.owner.id);
    expect(out).not.toContain('metrics-deck');
  });

  it.each([
    ['public_search', 'GET', '/public/metrics-deck/search?q=x', undefined],
    ['waitlist', 'POST', '/waitlist', { email: 'someone@example.com' }],
  ])('counts a %s refusal in gobbit_decisions_total', async (bucket, method, path, body) => {
    const before = value(await scrape(apiPort), REFUSED);
    const res = await ctx.app.request(path, {
      method,
      headers: { [IP_HEADER]: '10.9.8.6', 'content-type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    expect(res.status).toBe(429);
    expect(value(await scrape(apiPort), REFUSED)).toBe(before + 1);
    await log.flush();
    const last = log.lines.filter((l) => l.event === 'rate_limit.refused').at(-1);
    expect(last).toMatchObject({ bucket, outcome: 'refused' });
  });

  it('answers 404 for /metrics on the main app', async () => {
    expect((await ctx.app.request('/metrics')).status).toBe(404);
  });

  it('reads queue depth and oldest age from the real pg-boss schema, and counts job runs', async () => {
    await boss.send(QUEUES.embedSweep, {});
    const out = await scrape(workerPort);
    expect(out).toMatch(/^gobbit_build_info\{[^}]*process="worker"[^}]*\} 1$/m);
    expect(
      value(out, `gobbit_queue_depth{queue="${QUEUES.embedSweep}",state="created"}`),
    ).toBeGreaterThanOrEqual(1);
    expect(
      value(out, `gobbit_queue_oldest_age_seconds{queue="${QUEUES.embedSweep}"}`),
    ).toBeGreaterThanOrEqual(0);

    await withJobMetrics(workerRegistry, QUEUES.embedSweep, async () => undefined)();
    const after = await scrape(workerPort);
    expect(value(after, `gobbit_job_runs_total{queue="${QUEUES.embedSweep}",result="ok"}`)).toBe(1);
    expect(after).not.toContain('@');
    expect(after).not.toContain(ctx.world.owner.id);
  });
});
