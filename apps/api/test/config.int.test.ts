import { describe, expect, it } from 'vitest';
import { MEDIA_MAX_BYTES_DEFAULTS } from '@gobbit/shared';
import { deckDomains, decks } from '@gobbit/db';
import { createDeck } from '@gobbit/db/test';
import { eq } from 'drizzle-orm';
import { json, setupApiTest } from './helpers';

/** Built from parts so no credentials-shaped literal sits in the source. */
const CLOUDINARY_URL = ['cloudinary://', 'key123', ':', 'not-a-real-secret', '@', 'demo'].join('');

describe('GET /config (D55)', () => {
  const ctx = setupApiTest({ env: { CLOUDINARY_URL, GIT_SHA: 'abc123' } });

  it('is public and exposes only the cloud name and commit', async () => {
    const res = await ctx.app.request('/config', { headers: ctx.anon() });
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=300');

    const body = await json(res);
    expect(body).toEqual({
      cloudinaryCloudName: 'demo',
      commit: 'abc123',
      search: { semantic: false, ask: false },
      ingest: { enabled: false, emailDomain: null, shortcutUrl: null },
      analytics: null,
      push: null,
      auth: { google: false },
      host: null,
      media: { maxBytes: MEDIA_MAX_BYTES_DEFAULTS },
    });

    const raw = JSON.stringify(body);
    expect(raw).not.toContain('key123');
    expect(raw).not.toContain('not-a-real-secret');
  });
});

describe('GET /config without Cloudinary', () => {
  const ctx = setupApiTest();

  it('reports a null cloud name and the dev commit', async () => {
    const res = await ctx.app.request('/config', { headers: ctx.anon() });
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({
      cloudinaryCloudName: null,
      commit: 'dev',
      search: { semantic: false, ask: false },
      ingest: { enabled: false, emailDomain: null, shortcutUrl: null },
      analytics: null,
      push: null,
      auth: { google: false },
      host: null,
      media: { maxBytes: MEDIA_MAX_BYTES_DEFAULTS },
    });
  });
});

describe('GET /config on a deck host (062, D605)', () => {
  const ctx = setupApiTest({ env: { APP_URL: 'http://app.test' } });

  it('names the deck and points at the main origin, from the stored host only', async () => {
    const deck = await createDeck(ctx.t.db, ctx.world.owner, { name: 'Street' });
    await ctx.t.db.update(decks).set({ language: 'he' }).where(eq(decks.id, deck.id));
    await ctx.t.db
      .insert(deckDomains)
      .values({ deckId: deck.id, hostname: 'learn.deck.test', status: 'active', providerId: 'p' });
    const res = await ctx.app.request('/config', { headers: { host: 'learn.deck.test' } });
    expect((await json(res)).host).toEqual({
      deckId: deck.id,
      slug: deck.slug,
      name: 'Street',
      language: 'he',
      mainUrl: 'http://app.test',
    });
    const main = await ctx.app.request('/config', { headers: { host: 'app.test' } });
    expect((await json(main)).host).toBeNull();
  });
});
