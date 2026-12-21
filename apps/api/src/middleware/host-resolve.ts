import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../types';
import { Counter } from 'prom-client';
import { eq } from 'drizzle-orm';
import { deckDomains, decks, type Db } from '@gobbit/db';
import type { Language } from '@gobbit/shared/i18n';
import type { Env } from '../env';
import { messagePage } from '../public/pages';
import { getMetrics } from '../metrics/registry';
import { isMainOnlyPath } from '../access/route-scope';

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

const NOT_CONNECTED: Record<Language, { title: string; message: string }> = {
  en: {
    title: 'Not connected',
    message: 'This address is not connected to a deck right now.',
  },
  he: {
    title: 'לא מחובר',
    message: 'הכתובת הזו אינה מחוברת כרגע לחפיסה.',
  },
};

export function hostResolve(
  env: Pick<Env, 'APP_URL' | 'API_URL'>,
  db: Db,
): MiddlewareHandler<AppEnv> {
  const mainHost = mainHostOf(env);
  const appUrl = new URL(env.APP_URL ?? env.API_URL);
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
    const host = normalizeHost(c.req.header('host'));
    if (host === mainHost) {
      c.set('host', { kind: 'main' });
      return next();
    }
    const [row] = host
      ? await db
          .select({
            domainId: deckDomains.id,
            status: deckDomains.status,
            deckId: decks.id,
            slug: decks.slug,
            name: decks.name,
            language: decks.language,
            deletedAt: decks.deletedAt,
          })
          .from(deckDomains)
          .innerJoin(decks, eq(decks.id, deckDomains.deckId))
          .where(eq(deckDomains.hostname, host))
          .limit(1)
      : [];
    if (!host || !row || (row.status !== 'active' && row.status !== 'failed')) {
      misdirected?.inc();
      return c.text('Misdirected Request', 421);
    }
    if (row.status === 'failed' || row.deletedAt) {
      const copy = NOT_CONNECTED[row.language as Language] ?? NOT_CONNECTED.en;
      return c.html(messagePage(copy.title, copy.message, row.language as Language), 503, {
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex',
      });
    }
    if (isMainOnlyPath(c.req.path)) return c.text('Not Found', 404);
    c.set('host', {
      kind: 'deck',
      domainId: row.domainId,
      deckId: row.deckId,
      slug: row.slug,
      name: row.name,
      language: row.language as Language,
      hostname: host,
      origin: `${appUrl.protocol}//${host}${appUrl.port ? `:${appUrl.port}` : ''}`,
    });
    return next();
  };
}
