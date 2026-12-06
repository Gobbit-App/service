import {
  PUBLIC_QUERY_EMBED_GLOBAL_PER_HOUR,
  PUBLIC_QUERY_EMBED_PER_HOUR,
  QUERY_EMBEDDING_BUDGET_PER_HOUR,
} from '@gobbit/shared';
import { Counter, Gauge } from 'prom-client';
import type { QueryBudgetKey } from '../ai/query-embedder';
import { rateKeys, windowStart } from '../lib/rate-window';
import { getMetrics } from '../metrics/registry';
import type { RateLimitService } from './rate-limit.service';

/** Hourly query-embedding budgets; tests lower them. */
export interface QueryBudgetLimits {
  perUser: number;
  /** D182: per anonymous IP. */
  anonPerIp: number;
  /** D182: all anonymous searches together. */
  anonGlobal: number;
}

export const DEFAULT_QUERY_BUDGET_LIMITS: QueryBudgetLimits = {
  perUser: QUERY_EMBEDDING_BUDGET_PER_HOUR,
  anonPerIp: PUBLIC_QUERY_EMBED_PER_HOUR,
  anonGlobal: PUBLIC_QUERY_EMBED_GLOBAL_PER_HOUR,
};

/**
 * D76, D182: DB-backed budgets for new query embeddings (they guard a paid call, so they survive
 * restarts). Members spend their own budget; a stranger needs room in both their IP's budget and
 * the global anonymous one. The global unit is only spent once the IP check passes.
 */
export function createQueryBudget(
  rateLimits: Pick<RateLimitService, 'check'>,
  limits: QueryBudgetLimits = DEFAULT_QUERY_BUDGET_LIMITS,
): (key: QueryBudgetKey) => Promise<boolean> {
  const metrics = getMetrics();
  const registers = metrics ? [metrics.registry] : [];
  const refused = metrics
    ? ((metrics.registry.getSingleMetric('gobbit_query_budget_refused_total') as
        Counter<'scope'> | undefined) ??
      new Counter({
        name: 'gobbit_query_budget_refused_total',
        help: 'Query embeddings refused by a budget',
        labelNames: ['scope'],
        registers,
      }))
    : undefined;

  // shortcut: process-local count of global units spent this window (resets on restart), not a DB read
  const spent = { window: 0, count: 0 };
  if (metrics && !metrics.registry.getSingleMetric('gobbit_query_budget_used')) {
    new Gauge({
      name: 'gobbit_query_budget_used',
      help: 'Global anonymous query budget spent this window',
      labelNames: ['scope'],
      registers,
      collect() {
        const inWindow = spent.window === windowStart(new Date()).getTime();
        this.set({ scope: 'global' }, inWindow ? spent.count : 0);
      },
    });
    new Gauge({
      name: 'gobbit_query_budget_limit',
      help: 'Global anonymous query budget per window',
      labelNames: ['scope'],
      registers,
      collect() {
        this.set({ scope: 'global' }, limits.anonGlobal);
      },
    });
  }

  return async (key) => {
    if (key.kind === 'user') {
      return (await rateLimits.check(rateKeys.queryEmbedUser(key.userId), limits.perUser)).allowed;
    }
    const perIp = await rateLimits.check(rateKeys.queryEmbedAnon(key.ip), limits.anonPerIp);
    if (!perIp.allowed) {
      refused?.inc({ scope: 'ip' });
      return false;
    }
    const global = await rateLimits.check(rateKeys.queryEmbedAnonGlobal(), limits.anonGlobal);
    const window = windowStart(new Date()).getTime();
    if (spent.window !== window) Object.assign(spent, { window, count: 0 });
    if (global.allowed) spent.count++;
    else refused?.inc({ scope: 'global' });
    return global.allowed;
  };
}
