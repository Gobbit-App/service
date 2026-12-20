import { describe, expect, it } from 'vitest';
import { deckDomains, deckInviteLinks } from '@gobbit/db';
import { createAccountUser, createCategory, createDeck, createItem } from '@gobbit/db/test';
import { captureLogger, expectDecision } from './capture-logger';
import { json, setupApiTest } from './helpers';

const ADMIN_EMAIL = 'refusal-admin@example.test';

/** 062 D599, FR-015: a deck on its own domain is no longer reachable from the main domain. */
describe('main-domain session on a deck with an active domain (062)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({
    env: { PLATFORM_ADMINS: ADMIN_EMAIL },
    ingest: { enabled: true, uploads: null },
    logger: capture.logger,
  });

  let n = 0;
  async function deckWith(status: 'active' | 'pending' | 'failed') {
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    const hostname = `r${++n}.deck.test`;
    await ctx.t.db
      .insert(deckDomains)
      .values({ deckId: deck.id, hostname, status, providerId: `p-${hostname}` });
    return deck;
  }

  it('answers 404 deck_on_domain on a deck route, for the owner too', async () => {
    const deck = await deckWith('active');
    for (const path of [`/decks/${deck.id}/categories`, `/decks/${deck.id}`]) {
      capture.lines.length = 0;
      const res = await ctx.app.request(path, { headers: ctx.as() });
      expect(res.status).toBe(404);
      expect((await json(res)).type).toBe('/problems/not-found');
      await capture.flush();
      const line = expectDecision(capture.lines, 'session.scope', {
        outcome: 'refused',
        reason: 'deck_on_domain',
      });
      expect(line.requestId).toEqual(expect.any(String));
    }
  });

  it('works as today for a deck whose domain is pending or failed', async () => {
    for (const status of ['pending', 'failed'] as const) {
      const deck = await deckWith(status);
      const res = await ctx.app.request(`/decks/${deck.id}/categories`, { headers: ctx.as() });
      expect(res.status, status).toBe(200);
    }
  });

  it('still allows /admin/*, export, deletion and an ing_ token share', async () => {
    const admin = await createAccountUser(ctx.t.db, { email: ADMIN_EMAIL });
    await ctx.sessionFor(admin);
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    const created = await json(
      await ctx.app.request('/me/ingest-tokens', {
        method: 'POST',
        headers: ctx.as(),
        body: JSON.stringify({ label: 'iPhone', deckId: deck.id }),
      }),
    );
    await ctx.t.db.insert(deckDomains).values({
      deckId: deck.id,
      hostname: 'ing.deck.test',
      status: 'active',
      providerId: 'p-ing',
    });

    const listed = await ctx.app.request('/admin/domains', { headers: ctx.as(ADMIN_EMAIL) });
    expect(listed.status).toBe(200);
    expect(JSON.stringify(await json(listed))).toContain('ing.deck.test');
    expect((await ctx.app.request('/me/export', { headers: ctx.as() })).status).toBe(200);
    expect((await ctx.app.request('/me/deletion', { headers: ctx.as() })).status).toBe(200);

    const share = (headers: Record<string, string>) =>
      ctx.app.request('/ingest', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'from the shortcut', deckId: deck.id }),
      });
    expect((await share({ Authorization: `Bearer ${created.token}` })).status).toBe(202);
    // the same share from a main-domain session is refused
    expect((await share(ctx.as())).status).toBe(404);
  });
});

/** 062 D607, FR-015: the main domain sends a deck's pages and links to its own host. */
describe('main-domain redirects to a deck host (062)', () => {
  const ctx = setupApiTest({ ingest: { enabled: true, uploads: null } });
  const get = (path: string) => ctx.app.request(path);

  async function setup(status: 'active' | 'pending' | 'failed', hostname: string) {
    const deck = await createDeck(ctx.t.db, ctx.world.owner, {
      slug: `red-${hostname.split('.')[0]}`,
      kind: 'communal',
      isPublic: true,
    });
    const cat = await createCategory(ctx.t.db, deck, { slug: 'emergency', visibility: 'public' });
    const item = await createItem(ctx.t.db, deck, {
      card: { type: 'text', title: 'Hello', body: '', payload: {} },
      categoryIds: [cat.id],
    });
    await ctx.t.db
      .insert(deckDomains)
      .values({ deckId: deck.id, hostname, status, providerId: `p-${hostname}` });
    const [link] = await ctx.t.db
      .insert(deckInviteLinks)
      .values({
        deckId: deck.id,
        token: `tok-${hostname}`,
        name: 'link',
        role: 'reader',
        expiresAt: new Date(Date.now() + 86_400_000),
      })
      .returning();
    return { deck, item, token: link!.token };
  }

  it('301s public pages with a one-day private cache, no slug prefix', async () => {
    const { deck, item } = await setup('active', 'red1.deck.test');
    const base = 'http://red1.deck.test';
    const cases: [string, string][] = [
      [`/p/${deck.slug}`, `${base}/`],
      [`/p/${deck.slug}/c/emergency`, `${base}/c/emergency`],
      [`/p/${deck.slug}/i/${item.id}`, `${base}/i/${item.id}`],
      [`/p/${deck.slug}/search?q=soup`, `${base}/search?q=soup`],
    ];
    for (const [path, to] of cases) {
      const res = await get(path);
      expect(res.status, path).toBe(301);
      expect(res.headers.get('Location'), path).toBe(to);
      expect(res.headers.get('Cache-Control'), path).toBe('private, max-age=86400');
    }
  });

  it('302s share and invite links with no-store', async () => {
    const { item, token } = await setup('active', 'red2.deck.test');
    const share = await get(`/s/${item.id}`);
    expect(share.status).toBe(302);
    expect(share.headers.get('Location')).toBe(`http://red2.deck.test/s/${item.id}`);
    expect(share.headers.get('Cache-Control')).toBe('no-store');
    const invite = await get(`/s/invite?t=${token}`);
    expect(invite.status).toBe(302);
    expect(invite.headers.get('Location')).toBe(`http://red2.deck.test/s/invite?t=${token}`);
    expect(invite.headers.get('Cache-Control')).toBe('no-store');
  });

  it('answers as today while the domain is pending or failed', async () => {
    for (const status of ['pending', 'failed'] as const) {
      const { deck, item, token } = await setup(status, `red-${status}.deck.test`);
      expect((await get(`/p/${deck.slug}`)).status, status).toBe(200);
      const share = await get(`/s/${item.id}`);
      expect(share.headers.get('Location') ?? '', status).not.toContain('deck.test');
      expect((await get(`/s/invite?t=${token}`)).status, status).toBe(200);
    }
  });
});
