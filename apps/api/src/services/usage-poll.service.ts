import { Counter, Gauge, type Registry } from 'prom-client';
import type { Env } from '../env';
import { logger } from '../lib/logger';
import type { DecisionLogger } from '../lib/decision-event';
import { labelOr, MAIL_KINDS } from '../metrics/catalogue';
import type { MailSendsRepo } from '../repositories/mail-sends.repo';
import { startOfUtcDay, startOfUtcMonth } from '../repositories/mail-sends.repo';
import type { UsageRepo } from '../repositories/usage.repo';
import type { UsagePollDecisions } from './usage-poll.events';

const DAY_MS = 86_400_000;
const MAIL_RETENTION_DAYS = 62;
const SOURCE_TIMEOUT_MS = 10_000;

/** The guarded JSON fetch with request headers (the real `safe-fetch` JSON mode, wired in T033). */
export type UsageSafeFetch = (
  url: string,
  init?: { headers?: Record<string, string> },
) => Promise<{ status: number | null; ms: number; json: unknown; error: string | null }>;

export interface UsagePollDeps {
  env: Env;
  registry: Registry;
  safeFetch: UsageSafeFetch;
  mailRepo: Pick<MailSendsRepo, 'countSentSince' | 'pruneOlderThan'>;
  usageRepo: Pick<UsageRepo, 'growthCounts' | 'modelSpendToday'>;
  decisions: Pick<DecisionLogger<UsagePollDecisions>, 'record'>;
  now?: () => Date;
  timeoutMs?: number;
}

type Reason = 'network' | 'parse' | 'db' | `http_${number}`;

class SourceError extends Error {
  constructor(
    readonly outcome: 'failed' | 'timeout',
    readonly reason?: Reason,
  ) {
    super(reason ?? outcome);
  }
}

const NOT_CONFIGURED = Symbol('not_configured');

type Source = {
  id: string;
  /** Resources whose success timestamp this source moves. */
  resources: readonly string[];
  /** Loads everything first and returns the setter, so a failure never leaves a half update. */
  load: () => Promise<(() => void) | typeof NOT_CONFIGURED>;
  errorReason: Reason;
};

function createMetrics(registry: Registry) {
  const gauge = (name: string, help: string, labelNames: string[] = []) =>
    (registry.getSingleMetric(name) as Gauge<string> | undefined) ??
    new Gauge({ name, help, labelNames, registers: [registry] });
  return {
    used: gauge('gobbit_usage_used', 'Used amount of a metered resource', ['resource']),
    limit: gauge('gobbit_usage_limit', 'Limit of a metered resource, absent when unknown', [
      'resource',
    ]),
    success: gauge(
      'gobbit_usage_success_timestamp_seconds',
      'Unix time of the last good reading of a resource',
      ['resource'],
    ),
    lastRun: gauge(
      'gobbit_usage_poll_last_run_timestamp_seconds',
      'Unix time of the last poll run',
    ),
    lastSuccess: gauge(
      'gobbit_usage_poll_last_success_timestamp_seconds',
      'Unix time of the last poll run that was not failed',
    ),
    calls:
      (registry.getSingleMetric('gobbit_usage_poll_calls_total') as
        Counter<'resource' | 'outcome'> | undefined) ??
      new Counter({
        name: 'gobbit_usage_poll_calls_total',
        help: 'Usage poll source calls by resource and outcome',
        labelNames: ['resource', 'outcome'],
        registers: [registry],
      }),
    growth: gauge('gobbit_growth_total', 'Live users, decks, cards and waitlist entries', ['kind']),
    mailSent: gauge('gobbit_mail_sent', 'Sent mails by kind and UTC window', ['kind', 'window']),
    modelSpend: gauge('gobbit_model_spend_usd_day', 'Model spend today by feature', ['feature']),
  };
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' ? (v as Record<string, unknown>) : {};

const num = (v: unknown): number => {
  if (!isNum(v)) throw new SourceError('failed', 'parse');
  return v;
};

export function createUsagePollService(deps: UsagePollDeps) {
  const { env, registry, mailRepo, usageRepo, decisions } = deps;
  const now = deps.now ?? (() => new Date());
  const timeoutMs = deps.timeoutMs ?? SOURCE_TIMEOUT_MS;
  const m = createMetrics(registry);
  // an unlabelled gauge reads 0 until set, which would hide "never succeeded"
  m.lastSuccess.remove();

  async function vendorJson(url: string, authorization: string): Promise<unknown> {
    let r;
    try {
      r = await deps.safeFetch(url, { headers: { authorization, accept: 'application/json' } });
    } catch {
      throw new SourceError('failed', 'network');
    }
    if (r.error === 'timeout') throw new SourceError('timeout');
    if (r.error === 'invalid_json' || r.error === 'not_json') {
      throw new SourceError('failed', 'parse');
    }
    if (r.error) {
      throw new SourceError('failed', /^http_\d+$/.test(r.error) ? (r.error as Reason) : 'network');
    }
    return r.json;
  }

  const sources: Source[] = [
    {
      id: 'mail_day',
      resources: ['mail_day', 'mail_month'],
      errorReason: 'db',
      async load() {
        const at = now();
        const [day, month] = await Promise.all([
          mailRepo.countSentSince(startOfUtcDay(at)),
          mailRepo.countSentSince(startOfUtcMonth(at)),
        ]);
        const byKind = (rows: { kind: string; count: number }[]) => {
          const out = new Map<string, number>(MAIL_KINDS.map((k) => [k, 0]));
          for (const { kind, count } of rows) {
            const k = labelOr('gobbit_mail_sent', MAIL_KINDS, kind);
            out.set(k, (out.get(k) ?? 0) + count);
          }
          return out;
        };
        const sum = (rows: { count: number }[]) => rows.reduce((a, r) => a + r.count, 0);
        return () => {
          for (const [window, rows] of [
            ['day', day],
            ['month', month],
          ] as const) {
            for (const [kind, count] of byKind(rows)) m.mailSent.set({ kind, window }, count);
          }
          m.used.set({ resource: 'mail_day' }, sum(day));
          m.limit.set({ resource: 'mail_day' }, env.RESEND_DAILY_LIMIT);
          m.used.set({ resource: 'mail_month' }, sum(month));
          m.limit.set({ resource: 'mail_month' }, env.RESEND_MONTHLY_LIMIT);
        };
      },
    },
    {
      id: 'cloudinary_credits',
      resources: [
        'cloudinary_credits',
        'cloudinary_storage_bytes',
        'cloudinary_bandwidth_bytes',
        'cloudinary_transformations',
      ],
      errorReason: 'network',
      async load() {
        if (!env.CLOUDINARY_URL) return NOT_CONFIGURED;
        let url: URL;
        try {
          url = new URL(env.CLOUDINARY_URL);
        } catch {
          throw new SourceError('failed', 'parse');
        }
        const auth = Buffer.from(
          `${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}`,
        ).toString('base64');
        const body = obj(
          await vendorJson(
            `https://api.cloudinary.com/v1_1/${url.hostname}/usage`,
            `Basic ${auth}`,
          ),
        );
        const credits = obj(body.credits);
        const used = {
          cloudinary_credits: num(credits.usage),
          cloudinary_storage_bytes: num(obj(body.storage).usage),
          cloudinary_bandwidth_bytes: num(obj(body.bandwidth).usage),
          cloudinary_transformations: num(obj(body.transformations).usage),
        };
        const limit = isNum(credits.limit) ? credits.limit : env.CLOUDINARY_CREDITS_LIMIT;
        return () => {
          for (const [resource, v] of Object.entries(used)) m.used.set({ resource }, v);
          m.limit.set({ resource: 'cloudinary_credits' }, limit);
        };
      },
    },
    {
      id: 'openrouter_balance_usd',
      resources: ['openrouter_balance_usd'],
      errorReason: 'network',
      async load() {
        if (!env.OPENROUTER_MANAGEMENT_KEY) return NOT_CONFIGURED;
        const data = obj(
          obj(
            await vendorJson(
              'https://openrouter.ai/api/v1/credits',
              `Bearer ${env.OPENROUTER_MANAGEMENT_KEY}`,
            ),
          ).data,
        );
        const balance = num(data.total_credits) - num(data.total_usage);
        return () => m.used.set({ resource: 'openrouter_balance_usd' }, balance);
      },
    },
    {
      id: 'model_spend_usd_day',
      resources: ['model_spend_usd_day'],
      errorReason: 'db',
      async load() {
        const rows = await usageRepo.modelSpendToday(startOfUtcDay(now()));
        return () => {
          // every feature each run, so a feature idle since UTC midnight drops to 0
          for (const feature of ['embeddings', 'ask', 'extraction'] as const) {
            m.modelSpend.set({ feature }, rows.find((r) => r.feature === feature)?.usd ?? 0);
          }
          m.used.set(
            { resource: 'model_spend_usd_day' },
            rows.reduce((a, r) => a + r.usd, 0),
          );
          if (env.MODEL_DAILY_BUDGET_USD !== undefined) {
            m.limit.set({ resource: 'model_spend_usd_day' }, env.MODEL_DAILY_BUDGET_USD);
          }
        };
      },
    },
    {
      id: 'growth',
      resources: [],
      errorReason: 'db',
      async load() {
        const g = await usageRepo.growthCounts();
        return () => {
          for (const kind of ['users', 'decks', 'cards', 'waitlist'] as const) {
            m.growth.set({ kind }, g[kind]);
          }
        };
      },
    },
  ];

  async function withTimeout<T>(p: Promise<T>): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new SourceError('timeout')), timeoutMs);
    });
    try {
      return await Promise.race([p, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  async function pruneMail(): Promise<void> {
    try {
      await mailRepo.pruneOlderThan(new Date(now().getTime() - MAIL_RETENTION_DAYS * DAY_MS));
    } catch (err) {
      logger.warn({ err }, 'usage_poll: mail_sends prune failed');
    }
  }

  return {
    async run(jobId: string) {
      let ok = 0;
      let failed = 0;
      const seconds = () => now().getTime() / 1000;

      for (const s of sources) {
        let outcome: 'ok' | 'failed' | 'timeout' | 'not_configured' = 'ok';
        let reason: Reason | undefined;
        try {
          const apply = await withTimeout(s.load());
          if (apply === NOT_CONFIGURED) outcome = 'not_configured';
          else {
            apply();
            for (const resource of s.resources) m.success.set({ resource }, seconds());
            if (s.id === 'mail_day') await pruneMail();
          }
        } catch (err) {
          if (err instanceof SourceError) {
            outcome = err.outcome;
            reason = err.reason;
          } else {
            outcome = 'failed';
            reason = s.errorReason;
          }
        }
        if (outcome === 'ok') ok++;
        else if (outcome !== 'not_configured') failed++;
        m.calls.inc({ resource: s.id, outcome });
        decisions.record('usage_poll.vendor', {
          outcome,
          ...(reason ? { reason } : {}),
          resource: s.id,
          jobId,
        });
      }

      const result = failed === 0 ? 'ok' : ok === 0 ? 'failed' : 'partial';
      m.lastRun.set(seconds());
      if (result !== 'failed') m.lastSuccess.set(seconds());
      decisions.record('usage_poll.run', { outcome: result, jobId, ok, failed });
      return { result, ok, failed } as const;
    },
  };
}

export type UsagePollService = ReturnType<typeof createUsagePollService>;
