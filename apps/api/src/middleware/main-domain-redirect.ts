import type { MiddlewareHandler } from 'hono';
import { and, eq } from 'drizzle-orm';
import { deckDomains, deckInviteLinks, decks, items, type Db } from '@gobbit/db';
import type { AppEnv } from '../types';
import type { Env } from '../env';
import { isUuid } from '../lib/resolve-deck';
import { publicPath, type PageTarget } from '../public/public-url';

const PAGE = /^\/p\/([^/]+)(?:\/(c|i)\/([^/]+)|\/(search))?$/;
const SHARED_CARD = /^\/s\/([^/]+)$/;

/**
 * 062 (FR-015, D607): on the main host, a deck with an active domain sends its public pages
 * (301, re-asked daily) and its share and invite links (302, never cached) to its own host.
 * The target is built from the stored hostname, never the request Host.
 */
export function mainDomainRedirect(
  env: Pick<Env, 'APP_URL' | 'API_URL'>,
  db: Db,
): MiddlewareHandler<AppEnv> {
  const appUrl = new URL(env.APP_URL ?? env.API_URL);
  const activeOrigin = async (deckId: string | undefined): Promise<string | null> => {
    if (!deckId) return null;
    const [row] = await db
      .select({ hostname: deckDomains.hostname })
      .from(deckDomains)
      .where(and(eq(deckDomains.deckId, deckId), eq(deckDomains.status, 'active')))
      .limit(1);
    return row
      ? `${appUrl.protocol}//${row.hostname}${appUrl.port ? `:${appUrl.port}` : ''}`
      : null;
  };
  const deckOf = async (q: Promise<{ deckId: string }[]>) => (await q)[0]?.deckId;

  return async (c, next) => {
    if (c.get('host')?.kind !== 'main' || c.req.method !== 'GET') return next();
    const path = c.req.path;
    const search = new URL(c.req.url).search;

    const page = PAGE.exec(path);
    if (page) {
      const slug = decodeURIComponent(page[1]!);
      const origin = await activeOrigin(
        await deckOf(
          db.select({ deckId: decks.id }).from(decks).where(eq(decks.slug, slug)).limit(1),
        ),
      );
      if (!origin) return next();
      const rest = decodeURIComponent(page[3] ?? '');
      const target: PageTarget =
        page[2] === 'c'
          ? { kind: 'category', slug, category: rest }
          : page[2] === 'i'
            ? { kind: 'item', slug, itemId: rest }
            : page[4]
              ? { kind: 'search', slug, q: '' }
              : { kind: 'deck', slug };
      // search keeps its own `?q=`, so the whole query string rides along
      c.header('Cache-Control', 'private, max-age=86400');
      return c.redirect(`${origin}${publicPath(target, true)}${search}`, 301);
    }

    let origin: string | null = null;
    if (path === '/s/invite') {
      const token = c.req.query('t');
      if (token)
        origin = await activeOrigin(
          await deckOf(
            db
              .select({ deckId: deckInviteLinks.deckId })
              .from(deckInviteLinks)
              .where(eq(deckInviteLinks.token, token))
              .limit(1),
          ),
        );
    } else {
      const card = SHARED_CARD.exec(path);
      const id = card && decodeURIComponent(card[1]!);
      if (id && isUuid(id))
        origin = await activeOrigin(
          await deckOf(
            db.select({ deckId: items.deckId }).from(items).where(eq(items.id, id)).limit(1),
          ),
        );
    }
    if (!origin) return next();
    c.header('Cache-Control', 'no-store');
    return c.redirect(`${origin}${path}${search}`, 302);
  };
}
