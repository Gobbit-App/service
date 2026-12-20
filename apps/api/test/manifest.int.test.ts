import { describe, expect, it } from 'vitest';
import { deckDomains, decks } from '@gobbit/db';
import { eq } from 'drizzle-orm';
import { createDeck } from '@gobbit/db/test';
import { setupApiTest } from './helpers';

const MAIN = 'app.test';

describe('deck-host manifest (062 US6, D610)', () => {
  const ctx = setupApiTest({ env: { APP_URL: `http://${MAIN}` } });
  const get = (host: string) => ctx.app.request('/manifest.webmanifest', { headers: { host } });

  it('is the deck on a deck host, in its language', async () => {
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    await ctx.t.db
      .update(decks)
      .set({ name: 'Cohen <b>"Family"</b>', language: 'he' })
      .where(eq(decks.id, deck.id));
    await ctx.t.db
      .insert(deckDomains)
      .values({ deckId: deck.id, hostname: 'cards.test', status: 'active', providerId: 'p-m' });
    const res = await get('cards.test');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/manifest+json');
    const m = await res.json();
    expect(m).toMatchObject({
      name: 'Cohen <b>"Family"</b>',
      short_name: 'Cohen <b>"Family"</b>',
      start_url: '/',
      scope: '/',
      lang: 'he',
      dir: 'rtl',
      share_target: { action: '/share', method: 'POST' },
    });
    expect(m.icons[0].src).toBe('/icons/icon-192.png');
  });

  it('is left to the static file on the main host', async () => {
    expect((await get(MAIN)).status).toBe(404);
  });
});
