import { Registry } from 'prom-client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../env';
import { createUsagePollService } from './usage-poll.service';

const now = new Date('2026-12-06T10:00:00.000Z');
const nowSeconds = now.getTime() / 1000;
const DAY = 86_400_000;

const CLOUDINARY = 'https://api.cloudinary.com/v1_1/demo/usage';
const OPENROUTER = 'https://openrouter.ai/api/v1/credits';

const cloudinaryBody = {
  credits: { usage: 4.5, limit: 25 },
  storage: { usage: 1000 },
  bandwidth: { usage: 2000 },
  transformations: { usage: 300 },
};
const openrouterBody = { data: { total_credits: 10, total_usage: 3.25 } };

const baseEnv = {
  RESEND_DAILY_LIMIT: 100,
  RESEND_MONTHLY_LIMIT: 3000,
  CLOUDINARY_CREDITS_LIMIT: 25,
  CLOUDINARY_URL: 'cloudinary://key:secret@demo',
  OPENROUTER_MANAGEMENT_KEY: 'mgmt',
  MODEL_DAILY_BUDGET_USD: 5,
} as unknown as Env;

type Reply = { status: number | null; json: unknown; error: string | null } | 'hang';
type Replies = { cloudinary: Reply; openrouter: Reply };
const ok = (json: unknown): Reply => ({ status: 200, json, error: null });
const happy = (): Replies => ({ cloudinary: ok(cloudinaryBody), openrouter: ok(openrouterBody) });

/** Fake `safe-fetch` (JSON mode with request headers); records every URL it is asked for. */
function fakeSafeFetch(replies: () => Replies) {
  const urls: string[] = [];
  const fn = vi.fn(async (url: string, _init?: { headers?: Record<string, string> }) => {
    urls.push(url);
    const r = url.startsWith(CLOUDINARY) ? replies().cloudinary : replies().openrouter;
    if (r === 'hang') return new Promise<never>(() => {});
    return { ms: 1, ...r };
  });
  return { fn, urls };
}

function setup(opts: { env?: Partial<Env>; replies?: () => Replies } = {}) {
  const registry = new Registry();
  const decisions = { record: vi.fn() };
  const safe = fakeSafeFetch(opts.replies ?? happy);
  const mailRepo = {
    countSentSince: vi.fn(async (since: Date) =>
      since.getUTCDate() === 1
        ? [
            { kind: 'sign_in', count: 20 },
            { kind: 'invite', count: 5 },
          ]
        : [{ kind: 'sign_in', count: 3 }],
    ),
    pruneOlderThan: vi.fn(async () => 7),
  };
  const usageRepo = {
    growthCounts: vi.fn(async () => ({ users: 5, decks: 6, cards: 70, waitlist: 8 })),
    modelSpendToday: vi.fn(async () => [
      { feature: 'ask' as const, usd: 1.5 },
      { feature: 'embeddings' as const, usd: 0.25 },
    ]),
  };
  const svc = createUsagePollService({
    env: { ...baseEnv, ...opts.env } as Env,
    registry,
    safeFetch: safe.fn,
    mailRepo,
    usageRepo,
    decisions,
    now: () => now,
    timeoutMs: 20,
  });
  return { svc, registry, decisions, safe, mailRepo, usageRepo };
}

async function value(registry: Registry, name: string, labels: Record<string, string> = {}) {
  const metric = registry.getSingleMetric(name);
  const { values } = await (metric as { get(): Promise<{ values: any[] }> } | undefined)!.get();
  return values.find((v) => Object.entries(labels).every(([k, want]) => v.labels[k] === want))
    ?.value as number | undefined;
}

const events = (d: { record: ReturnType<typeof vi.fn> }, name: string) =>
  d.record.mock.calls.filter(([e]) => e === name).map(([, f]) => f);

afterEach(() => vi.restoreAllMocks());

describe('usage poll service', () => {
  it('sets used and limit gauges for every source and records ok events', async () => {
    const globalFetch = vi.spyOn(globalThis, 'fetch');
    const { svc, registry, decisions, safe } = setup();

    expect(await svc.run('job-1')).toEqual({ result: 'ok', ok: 5, failed: 0 });

    const used = (resource: string) => value(registry, 'gobbit_usage_used', { resource });
    const limit = (resource: string) => value(registry, 'gobbit_usage_limit', { resource });
    expect(await used('mail_day')).toBe(3);
    expect(await limit('mail_day')).toBe(100);
    expect(await used('mail_month')).toBe(25);
    expect(await limit('mail_month')).toBe(3000);
    expect(await value(registry, 'gobbit_mail_sent', { kind: 'invite', window: 'month' })).toBe(5);
    expect(await value(registry, 'gobbit_mail_sent', { kind: 'sign_in', window: 'day' })).toBe(3);
    expect(await used('cloudinary_credits')).toBe(4.5);
    expect(await limit('cloudinary_credits')).toBe(25);
    expect(await used('cloudinary_storage_bytes')).toBe(1000);
    expect(await used('cloudinary_bandwidth_bytes')).toBe(2000);
    expect(await used('cloudinary_transformations')).toBe(300);
    expect(await used('openrouter_balance_usd')).toBe(6.75);
    expect(await used('model_spend_usd_day')).toBe(1.75);
    expect(await limit('model_spend_usd_day')).toBe(5);
    expect(await value(registry, 'gobbit_model_spend_usd_day', { feature: 'ask' })).toBe(1.5);
    // no extraction rows today: the gauge is 0, not absent or stale
    expect(await value(registry, 'gobbit_model_spend_usd_day', { feature: 'extraction' })).toBe(0);
    expect(await value(registry, 'gobbit_growth_total', { kind: 'cards' })).toBe(70);
    expect(
      await value(registry, 'gobbit_usage_success_timestamp_seconds', { resource: 'mail_day' }),
    ).toBe(nowSeconds);
    expect(await value(registry, 'gobbit_usage_poll_last_run_timestamp_seconds')).toBe(nowSeconds);
    expect(await value(registry, 'gobbit_usage_poll_last_success_timestamp_seconds')).toBe(
      nowSeconds,
    );
    expect(
      await value(registry, 'gobbit_usage_poll_calls_total', {
        resource: 'cloudinary_credits',
        outcome: 'ok',
      }),
    ).toBe(1);

    const vendor = events(decisions, 'usage_poll.vendor');
    expect(vendor).toHaveLength(5);
    expect(vendor.every((f) => f.outcome === 'ok' && f.jobId === 'job-1')).toBe(true);
    expect(events(decisions, 'usage_poll.run')).toEqual([
      expect.objectContaining({ outcome: 'ok', jobId: 'job-1', ok: 5, failed: 0 }),
    ]);

    // FR-007: the poll's own outbound calls go only through safe-fetch, with credentials in headers
    expect(safe.urls.sort()).toEqual([CLOUDINARY, OPENROUTER].sort());
    expect(safe.fn.mock.calls.find(([u]) => u === OPENROUTER)?.[1]?.headers?.authorization).toBe(
      'Bearer mgmt',
    );
    expect(safe.fn.mock.calls.find(([u]) => u === CLOUDINARY)?.[1]?.headers?.authorization).toMatch(
      /^Basic /,
    );
    expect(globalFetch).not.toHaveBeenCalled();
  });

  it('keeps the old gauge and timestamp of a failing source, updates the others, and says why', async () => {
    let replies = happy();
    const { svc, registry, decisions } = setup({ replies: () => replies });
    await svc.run('job-1');
    const later = new Date(now.getTime() + 3600_000);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(later);

    replies = {
      cloudinary: { status: 503, json: null, error: 'http_503' },
      openrouter: ok({ data: { total_credits: 10, total_usage: 4 } }),
    };
    decisions.record.mockClear();
    const out = await svc.run('job-2');
    vi.useRealTimers();

    expect(out).toEqual({ result: 'partial', ok: 4, failed: 1 });
    expect(await value(registry, 'gobbit_usage_used', { resource: 'cloudinary_credits' })).toBe(
      4.5,
    );
    expect(
      await value(registry, 'gobbit_usage_success_timestamp_seconds', {
        resource: 'cloudinary_credits',
      }),
    ).toBe(nowSeconds);
    expect(await value(registry, 'gobbit_usage_used', { resource: 'openrouter_balance_usd' })).toBe(
      6,
    );
    expect(
      await value(registry, 'gobbit_usage_poll_calls_total', {
        resource: 'cloudinary_credits',
        outcome: 'failed',
      }),
    ).toBe(1);
    expect(events(decisions, 'usage_poll.vendor')).toContainEqual(
      expect.objectContaining({
        resource: 'cloudinary_credits',
        outcome: 'failed',
        reason: 'http_503',
        jobId: 'job-2',
      }),
    );
    expect(events(decisions, 'usage_poll.run')).toEqual([
      expect.objectContaining({ outcome: 'partial', ok: 4, failed: 1 }),
    ]);
  });

  it('maps a network error to reason network and a bad body to reason parse', async () => {
    const net = setup({
      replies: () => ({
        ...happy(),
        cloudinary: { status: null, json: null, error: 'fetch_failed: ECONNRESET' },
      }),
    });
    await net.svc.run('j');
    expect(events(net.decisions, 'usage_poll.vendor')).toContainEqual(
      expect.objectContaining({
        resource: 'cloudinary_credits',
        outcome: 'failed',
        reason: 'network',
      }),
    );

    const bad = setup({ replies: () => ({ ...happy(), openrouter: ok({ nope: true }) }) });
    await bad.svc.run('j');
    expect(events(bad.decisions, 'usage_poll.vendor')).toContainEqual(
      expect.objectContaining({
        resource: 'openrouter_balance_usd',
        outcome: 'failed',
        reason: 'parse',
      }),
    );
    expect(
      await value(bad.registry, 'gobbit_usage_used', { resource: 'openrouter_balance_usd' }),
    ).toBeUndefined();
  });

  it('reports timeout both when safe-fetch says so and when the call never answers', async () => {
    const said = setup({
      replies: () => ({ ...happy(), cloudinary: { status: null, json: null, error: 'timeout' } }),
    });
    await said.svc.run('j');
    expect(events(said.decisions, 'usage_poll.vendor')).toContainEqual(
      expect.objectContaining({ resource: 'cloudinary_credits', outcome: 'timeout' }),
    );

    const hung = setup({ replies: () => ({ ...happy(), openrouter: 'hang' }) });
    const out = await hung.svc.run('j');
    expect(out.result).toBe('partial');
    expect(events(hung.decisions, 'usage_poll.vendor')).toContainEqual(
      expect.objectContaining({ resource: 'openrouter_balance_usd', outcome: 'timeout' }),
    );
    // the source after a hung one still ran
    expect(await value(hung.registry, 'gobbit_growth_total', { kind: 'users' })).toBe(5);
  });

  it('an unset key is not_configured once per run, no call, no error; neither ok nor failed', async () => {
    const { svc, registry, decisions, safe } = setup({
      env: { OPENROUTER_MANAGEMENT_KEY: undefined },
    });
    expect(await svc.run('j')).toEqual({ result: 'ok', ok: 4, failed: 0 });
    expect(safe.urls).toEqual([CLOUDINARY]);
    const unset = events(decisions, 'usage_poll.vendor').filter(
      (f) => f.outcome === 'not_configured',
    );
    expect(unset).toEqual([expect.objectContaining({ resource: 'openrouter_balance_usd' })]);
    expect(
      await value(registry, 'gobbit_usage_used', { resource: 'openrouter_balance_usd' }),
    ).toBeUndefined();
    expect(
      await value(registry, 'gobbit_usage_poll_calls_total', {
        resource: 'openrouter_balance_usd',
        outcome: 'not_configured',
      }),
    ).toBe(1);
  });

  it('leaves the model limit gauge absent without MODEL_DAILY_BUDGET_USD and falls back to the env credits limit', async () => {
    const { svc, registry } = setup({
      env: { MODEL_DAILY_BUDGET_USD: undefined },
      replies: () => ({
        ...happy(),
        cloudinary: ok({ ...cloudinaryBody, credits: { usage: 4.5 } }),
      }),
    });
    await svc.run('j');
    expect(await value(registry, 'gobbit_usage_used', { resource: 'model_spend_usd_day' })).toBe(
      1.75,
    );
    expect(
      await value(registry, 'gobbit_usage_limit', { resource: 'model_spend_usd_day' }),
    ).toBeUndefined();
    expect(await value(registry, 'gobbit_usage_limit', { resource: 'cloudinary_credits' })).toBe(
      25,
    );
  });

  it('run is failed when every configured source fails, and the last-success time does not move', async () => {
    const { svc, registry, decisions, mailRepo, usageRepo } = setup({
      replies: () => ({
        cloudinary: { status: 500, json: null, error: 'http_500' },
        openrouter: { status: 500, json: null, error: 'http_500' },
      }),
    });
    mailRepo.countSentSince.mockRejectedValue(new Error('db'));
    usageRepo.modelSpendToday.mockRejectedValue(new Error('db'));
    usageRepo.growthCounts.mockRejectedValue(new Error('db'));

    expect(await svc.run('j')).toEqual({ result: 'failed', ok: 0, failed: 5 });
    expect(events(decisions, 'usage_poll.run')).toEqual([
      expect.objectContaining({ outcome: 'failed', ok: 0, failed: 5 }),
    ]);
    expect(await value(registry, 'gobbit_usage_poll_last_run_timestamp_seconds')).toBe(nowSeconds);
    expect(
      await value(registry, 'gobbit_usage_poll_last_success_timestamp_seconds'),
    ).toBeUndefined();
  });

  it('prunes mail_sends older than 62 days once, after counting, and a prune failure does not fail the run', async () => {
    const { svc, mailRepo } = setup();
    await svc.run('j');
    expect(mailRepo.pruneOlderThan).toHaveBeenCalledTimes(1);
    expect(mailRepo.pruneOlderThan).toHaveBeenCalledWith(new Date(now.getTime() - 62 * DAY));
    expect(mailRepo.countSentSince.mock.invocationCallOrder[0]).toBeLessThan(
      mailRepo.pruneOlderThan.mock.invocationCallOrder[0]!,
    );

    mailRepo.pruneOlderThan.mockRejectedValue(new Error('db'));
    expect((await svc.run('j2')).result).toBe('ok');
  });
});
