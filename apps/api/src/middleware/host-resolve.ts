import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../types';
import { Counter } from 'prom-client';
import type { Env } from '../env';
import { getMetrics } from '../metrics/registry';

const LDH_HOST = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/;
const IPV4 = /^\d+(\.\d+){3}$/;

/** D597: lowercase, drop one port and one trailing dot; null when what is left is not a hostname. */
export function normalizeHost(raw: string | undefined): string | null {
  if (!raw) return null;
  const host = raw
    .toLowerCase()
    .replace(/:\d{1,5}$/, '')
    .replace(/\.$/, '');
  return LDH_HOST.test(host) && !IPV4.test(host) ? host : null;
}

export function mainHostOf(env: Pick<Env, 'APP_URL' | 'API_URL'>): string {
  return new URL(env.APP_URL ?? env.API_URL).hostname.toLowerCase();
}

export function hostResolve(env: Pick<Env, 'APP_URL' | 'API_URL'>): MiddlewareHandler<AppEnv> {
  const mainHost = mainHostOf(env);
  const registry = getMetrics()?.registry;
  const misdirected = registry
    ? ((registry.getSingleMetric('gobbit_misdirected_requests_total') as Counter | undefined) ??
      new Counter({
        name: 'gobbit_misdirected_requests_total',
        help: 'Requests whose Host is not the main host',
        registers: [registry],
      }))
    : undefined;

  return async (c, next) => {
    if (c.req.path === '/health') return next();
    if (normalizeHost(c.req.header('host')) === mainHost) {
      c.set('host', { kind: 'main' });
      return next();
    }
    misdirected?.inc();
    return c.text('Misdirected Request', 421);
  };
}
