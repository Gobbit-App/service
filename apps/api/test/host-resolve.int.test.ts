import { describe, expect, it } from 'vitest';
import { deckDomains, deckInviteLinks, decks } from '@gobbit/db';
import { eq } from 'drizzle-orm';
import { createCategory, createDeck, createItem } from '@gobbit/db/test';
import { createAnonRateLimiter } from '../src/lib/anon-rate-limiter';
import { initMetrics } from '../src/metrics/registry';
import { setupApiTest } from './helpers';

const MAIN = 'app.test';

describe('host gate (062, D597)', () => {
  const registry = initMetrics({ process: 'api' });
  const IP_HEADER = 'x-test-client-ip';
  const ctx = setupApiTest({
    env: { APP_URL: `http://${MAIN}`, CLIENT_IP_HEADER: IP_HEADER },
    anonSearchLimiter: createAnonRateLimiter({ limit: 2 }),
  });

  const get = (path: string, headers: Record<string, string>) => ctx.app.request(path, { headers });
  const misdirected = async () =>
    Number(
      (await registry.getSingleMetricAsString('gobbit_misdirected_requests_total'))
        .split('\n')
        .find((l) => l.startsWith('gobbit_misdirected_requests_total '))
        ?.split(' ')[1] ?? 0,
    );

  it.each([MAIN, `${MAIN}:443`, MAIN.toUpperCase(), `${MAIN}.`])(
    'serves %s as today',
    async (host) => {
      expect((await get('/openapi.json', { host })).status).toBe(200);
    },
  );

  it.each([
    `x.${MAIN}`,
    `${MAIN}.evil.test`,
    `${MAIN}:443x`,
    `${MAIN} evil`,
    '203.0.113.7',
    '[::1]',
    '',
  ])('answers 421 for %j and counts it', async (host) => {
    const before = await misdirected();
    const res = await get('/openapi.json', { host });
    expect(res.status).toBe(421);
    expect(res.headers.get('content-type')).toContain('text/plain');
    expect(await misdirected()).toBe(before + 1);
  });

  it('ignores X-Forwarded-Host', async () => {
    const res = await get('/openapi.json', { host: 'evil.example', 'x-forwarded-host': MAIN });
    expect(res.status).toBe(421);
  });

  it('echoes a hostile Host nowhere', async () => {
    const res = await get('/openapi.json', { host: 'evil.example' });
    const seen = (await res.text()) + [...res.headers.values()].join('\n');
    expect(seen).not.toContain('evil.example');
  });

  it('answers /health on any host', async () => {
    expect((await get('/health', { host: 'evil.example' })).status).toBe(200);
  });

  describe('deck hosts', () => {
    async function domain(
      hostname: string,
      status: 'active' | 'failed' | 'pending',
      language: 'en' | 'he' = 'en',
    ) {
      const deck = await createDeck(ctx.t.db, ctx.world.owner);
      await ctx.t.db.update(decks).set({ language }).where(eq(decks.id, deck.id));
      await ctx.t.db
        .insert(deckDomains)
        .values({ deckId: deck.id, hostname, status, providerId: `p-${hostname}` });
      return deck;
    }

    it('serves an active domain on a live deck', async () => {
      await domain('learn.deck.test', 'active');
      const res = await get('/host', { host: 'learn.deck.test' });
      expect(res.status).toBe(200);
      expect(res.headers.get('x-gobbit-host')).toBe('deck');
      expect((await get('/host', { host: MAIN })).headers.get('x-gobbit-host')).toBe('main');
    });

    it('answers 421 for an unassigned or pending host, ignoring X-Forwarded-Host', async () => {
      await domain('wait.deck.test', 'pending');
      expect((await get('/host', { host: 'nobody.deck.test' })).status).toBe(421);
      expect((await get('/host', { host: 'wait.deck.test' })).status).toBe(421);
      const forwarded = { host: 'evil.example', 'x-forwarded-host': 'learn.deck.test' };
      expect((await get('/host', forwarded)).status).toBe(421);
    });

    it('answers a 503 not-connected page in the deck language for a failed domain', async () => {
      await domain('bad.deck.test', 'failed', 'he');
      const res = await get('/host', { host: 'bad.deck.test' });
      expect(res.status).toBe(503);
      expect(res.headers.get('cache-control')).toBe('no-store');
      const html = await res.text();
      expect(html).toContain('lang="he"');
      expect(html).toContain('לא מחובר');
    });

    it('answers 503 for an offline deck without its content', async () => {
      const deck = await domain('gone.deck.test', 'active');
      await ctx.t.db.update(decks).set({ deletedAt: new Date() }).where(eq(decks.id, deck.id));
      const res = await get('/host', { host: 'gone.deck.test' });
      expect(res.status).toBe(503);
      expect(await res.text()).not.toContain(deck.name);
    });

    it.each([
      '/auth/google/start',
      '/auth/google/callback',
      '/webhooks/resend/inbound',
      '/welcome',
      '/privacy',
    ])('answers 404 for main-only %s on a deck host', async (path) => {
      const host = `m${path.replaceAll('/', '-')}.deck.test`;
      await domain(host, 'active');
      expect((await get(path, { host })).status).toBe(404);
    });
  });

  describe('public pages on a deck host (FR-006, FR-007)', () => {
    const text = (title: string) => ({ type: 'text' as const, title, body: 'Body', payload: {} });
    const HOST = 'pages.deck.test';
    const at = (path: string, host = HOST, extra: Record<string, string> = {}) =>
      get(path, { host, ...extra });

    async function publicDeck(slug: string, hostname?: string) {
      const deck = await createDeck(ctx.t.db, ctx.world.owner, {
        slug,
        name: `Deck ${slug}`,
        kind: 'communal',
        isPublic: true,
      });
      const cat = await createCategory(ctx.t.db, deck, { slug: 'tips', visibility: 'public' });
      const item = await createItem(ctx.t.db, deck, {
        card: text(`Card of ${slug}`),
        categoryIds: [cat.id],
      });
      if (hostname) {
        await ctx.t.db
          .insert(deckDomains)
          .values({ deckId: deck.id, hostname, status: 'active', providerId: `p-${hostname}` });
      }
      return { deck, item };
    }

    it('renders the root, a category, a card and search with host paths', async () => {
      const { item } = await publicDeck('mine', HOST);
      const root = await at('/');
      expect(root.status).toBe(200);
      const html = await root.text();
      expect(html).toContain('Deck mine');
      expect(html).toContain('href="/c/tips"');
      expect(html).toContain('href="/i/' + item.id + '"');
      expect(html).toContain('action="/search"');
      expect(html).toContain(`http://${HOST}/`);
      expect(html).not.toContain('/p/mine');

      const cat = await (await at('/c/tips')).text();
      expect(cat).toContain(`Card of mine`);
      expect(cat).toContain(`<link rel="canonical" href="http://${HOST}/c/tips">`);
      const card = await at(`/i/${item.id}`);
      expect(card.status).toBe(200);
      expect(await card.text()).toContain('Card of mine');
      expect((await at('/search?q=Card')).status).toBe(200);
      expect((await at('/c/nope')).status).toBe(404);
    });

    it('lists only this deck in the sitemap and robots.txt', async () => {
      const mine = await publicDeck('mine4', 'sm.deck.test');
      await publicDeck('other4');
      const xml = await (await at('/sitemap.xml', 'sm.deck.test')).text();
      expect(xml).toContain('<loc>http://sm.deck.test/</loc>');
      expect(xml).toContain('<loc>http://sm.deck.test/c/tips</loc>');
      expect(xml).toContain(`<loc>http://sm.deck.test/i/${mine.item.id}</loc>`);
      expect(xml.match(/<loc>http:\/\/sm\.deck\.test\/<\/loc>/g)).toHaveLength(1);
      expect(xml).not.toContain('other4');
      expect(xml).not.toContain('/p/');
      const robots = await (await at('/robots.txt', 'sm.deck.test')).text();
      expect(robots).toContain('Sitemap: http://sm.deck.test/sitemap.xml');
      const main = await (await get('/sitemap.xml', { host: MAIN })).text();
      expect(main).toContain('/p/other4');
    });

    it('never reaches another deck', async () => {
      const mine = await publicDeck('mine2', 'a.deck.test');
      const other = await publicDeck('other2');
      const reference = await get('/p/no-such-deck', { host: MAIN });
      for (const path of [
        '/api/public/other2',
        '/public/other2',
        '/public/other2/items',
        '/p/other2',
        '/p/other2/c/tips',
        `/i/${other.item.id}`,
        `/p/mine2/i/${other.item.id}`,
        `/s/${other.item.id}`,
        '/s/not-a-card',
      ]) {
        const res = await at(path, 'a.deck.test');
        expect(res.status, path).toBe(404);
        expect(res.headers.get('content-type'), path).toBe(
          path.startsWith('/public') || path.startsWith('/api')
            ? 'application/problem+json'
            : reference.headers.get('content-type'),
        );
      }
      expect((await at('/public/mine2', 'a.deck.test')).status).toBe(200);
      expect((await at(`/s/${mine.item.id}`, 'a.deck.test')).status).toBe(302);
    });

    it('answers an invite preview only for the host deck', async () => {
      const mine = await publicDeck('mine3', 'b.deck.test');
      const other = await publicDeck('other3');
      const link = (deckId: string, token: string) =>
        ctx.t.db.insert(deckInviteLinks).values({
          deckId,
          token,
          name: 'link',
          role: 'reader',
          createdBy: ctx.world.owner.id,
          expiresAt: new Date(Date.now() + 86_400_000),
        });
      await link(mine.deck.id, 'tok-mine');
      await link(other.deck.id, 'tok-other');
      expect((await at('/invites/preview?t=tok-mine', 'b.deck.test')).status).toBe(200);
      expect((await at('/invites/preview?t=tok-other', 'b.deck.test')).status).toBe(404);
      expect((await at('/s/invite?t=tok-other', 'b.deck.test')).status).toBe(404);
      expect((await get('/invites/preview?t=tok-other', { host: MAIN })).status).toBe(200);
    });

    it("sends a non-public deck's root to /sign-in", async () => {
      const deck = await publicDeck('hidden', 'c.deck.test');
      await ctx.t.db.update(decks).set({ isPublic: false }).where(eq(decks.id, deck.deck.id));
      const res = await at('/', 'c.deck.test');
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe('/sign-in');
      expect((await at('/c/tips', 'c.deck.test')).status).toBe(404);
    });

    it('a 404 links to a sign-in that returns to the same path, and says no more', async () => {
      const { deck } = await publicDeck('mine5', 'nf.deck.test');
      const { item: foreign } = await publicDeck('other5');
      const secret = await createCategory(ctx.t.db, deck, { slug: 'secret' });
      const hidden = await createItem(ctx.t.db, deck, {
        card: text('Members only'),
        categoryIds: [secret.id],
      });
      const page = async (path: string) => {
        const res = await at(path, 'nf.deck.test');
        expect(res.status, path).toBe(404);
        const html = await res.text();
        const link = `href="/sign-in?next=${encodeURIComponent(path)}"`;
        expect(html, path).toContain(link);
        return html.replace(link, '');
      };
      const unknown = await page('/i/7b1e2c3d-4f50-4a61-8b72-93a4b5c6d7e8');
      expect(await page(`/i/${hidden.id}`)).toBe(unknown);
      expect(await page(`/i/${foreign.id}`)).toBe(unknown);
      expect(await page(`/i/${foreign.id.toUpperCase()}`)).toBe(unknown);
      expect(await page('/i/not-a-uuid')).toBe(unknown);
      expect(await page('/c/secret')).toBe(await page('/c/nope'));

      await ctx.t.db.update(decks).set({ isPublic: false }).where(eq(decks.id, deck.id));
      expect(await page('/c/tips')).toBe(unknown);
      expect(await page('/search?q=water')).toBe(unknown);

      const main = await get('/p/other5/i/7b1e2c3d-4f50-4a61-8b72-93a4b5c6d7e8', { host: MAIN });
      expect(main.status).toBe(404);
      expect(await main.text()).not.toContain('/sign-in');
    });

    it('does not serve the host paths on the main host', async () => {
      expect((await get('/', { host: MAIN })).status).toBe(404);
      expect((await get('/c/tips', { host: MAIN })).status).toBe(404);
    });

    it('searches this deck only, in the anonymous search budget per IP', async () => {
      await publicDeck('s-mine', 'd.deck.test');
      await publicDeck('s-other');
      const search = (ip: string) => at('/search?q=Card', 'd.deck.test', { [IP_HEADER]: ip });
      const first = await search('10.9.0.1');
      const html = await first.text();
      expect(html).toContain('Card of s-mine');
      expect(html).not.toContain('Card of s-other');
      expect((await search('10.9.0.1')).status).toBe(200);
      expect((await search('10.9.0.1')).status).toBe(429);
      expect((await search('10.9.0.2')).status).toBe(200);
    });

    it('keeps cached pages per host, and the main host redirects (D607)', async () => {
      await publicDeck('cached', 'e.deck.test');
      await at('/', 'e.deck.test');
      const viaMain = await get('/p/cached', { host: MAIN });
      expect(viaMain.status).toBe(301);
      expect(await (await at('/', 'e.deck.test')).text()).toContain('href="/c/tips"');
    });
  });
});
