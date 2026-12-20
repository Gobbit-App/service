import type { MiddlewareHandler } from 'hono';
import { eq } from 'drizzle-orm';
import { items, type Db } from '@gobbit/db';
import type { AppEnv } from '../types';
import { notFound as notFoundPage } from '../public/responses';
import { notFound } from '../errors/http-errors';
import { isUuid } from '../lib/resolve-deck';
import { createInviteLinksRepo } from '../repositories/invite-links.repo';

const SLUGGED = /^\/(public|p)\/([^/]+)/;
const SHARED_CARD = /^\/s\/([^/]+)$/;

/**
 * 062 (FR-007): on a deck's host only that deck answers. Another deck's slug, card or invite
 * link gets the same 404 an unknown one does.
 */
export function deckHostScope(db: Db): MiddlewareHandler<AppEnv> {
  const links = createInviteLinksRepo(db);
  return async (c, next) => {
    const host = c.get('host');
    if (host?.kind !== 'deck') return next();
    const path = c.req.path;
    const slugged = SLUGGED.exec(path);
    const card = SHARED_CARD.exec(path);
    const token =
      path === '/invites/preview' || path === '/s/invite' ? c.req.query('t') : undefined;

    let foreign = false;
    if (slugged) foreign = decodeURIComponent(slugged[2]) !== host.slug;
    else if (card && card[1] !== 'invite') {
      const id = decodeURIComponent(card[1]);
      const [row] = isUuid(id)
        ? await db.select({ deckId: items.deckId }).from(items).where(eq(items.id, id)).limit(1)
        : [];
      foreign = row?.deckId !== host.deckId;
    } else if (token) {
      const link = await links.findByToken(token);
      foreign = !!link && link.deckId !== host.deckId;
    }
    if (!foreign) return next();

    if (slugged?.[1] === 'public' || path === '/invites/preview') throw notFound('Deck not found');
    const page = notFoundPage();
    return c.html(page.html, 404, page.headers);
  };
}
