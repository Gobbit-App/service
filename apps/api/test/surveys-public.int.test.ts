import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { DeckRow, ItemRow } from '@gobbit/db';
import {
  addMember,
  createAccountUser,
  createCategory,
  createDeck,
  createItem,
} from '@gobbit/db/test';
import { captureLogger, expectDecision } from './capture-logger';
import { json, setupApiTest } from './helpers';

const purged = vi.hoisted(() => [] as string[]);
vi.mock('../src/public/page-cache', async (orig) => {
  const mod = await orig<typeof import('../src/public/page-cache')>();
  return {
    ...mod,
    createPageCache: () => {
      const cache = mod.createPageCache();
      const purgeDeck = cache.purgeDeck.bind(cache);
      cache.purgeDeck = (deckId: string) => {
        purged.push(deckId);
        return purgeDeck(deckId);
      };
      return cache;
    },
  };
});

const survey = (showToVisitors: boolean) => ({
  answers: ['Red', 'Blue'],
  multi: false,
  allowOther: false,
  deadline: '2099-01-01T00:00:00Z',
  noDeadline: false,
  resultsOpen: false,
  anonymous: true,
  showToVisitors,
});

/** 056 T015 part 1: with `surveys_public` false, no surface shows a survey (D525). */
describe('surveys stay off public surfaces while the deck flag is off (056)', () => {
  const ctx = setupApiTest({ search: { embedder: null } });
  let deck: DeckRow;
  let opted: ItemRow;
  let plain: ItemRow;
  let control: ItemRow;

  beforeAll(async () => {
    deck = await createDeck(ctx.t.db, ctx.world.owner, {
      slug: 'poll-street',
      kind: 'communal',
      isPublic: true,
    });
    const open = await createCategory(ctx.t.db, deck, { visibility: 'public' });
    // The create schema learns 'survey' in a later task, so insert by SQL.
    const make = async (title: string, showToVisitors: boolean) => {
      const { rows } = await ctx.t.pool.query(
        `INSERT INTO items (deck_id, type, status, title, payload, verified_at)
         VALUES ($1, 'survey', 'proposed', $2, $3, now()) RETURNING id`,
        [deck.id, title, JSON.stringify(survey(showToVisitors))],
      );
      await ctx.t.pool.query(
        'INSERT INTO item_categories (item_id, category_id, deck_id) VALUES ($1, $2, $3)',
        [rows[0].id, open.id, deck.id],
      );
      await ctx.t.pool.query(`UPDATE items SET status = 'published' WHERE id = $1`, [rows[0].id]);
      return rows[0] as ItemRow;
    };
    opted = await make('Zebracorn lunch vote', true);
    plain = await make('Zebracorn quiet vote', false);
    control = await createItem(ctx.t.db, deck, {
      categoryIds: [open.id],
      card: { type: 'text', title: 'Zebracorn notice', payload: {} },
    });
  });

  const anon = (path: string) => ctx.app.request(path, { headers: ctx.anon() });
  const surveyIds = () => [opted.id, plain.id];

  it('the public list and API item read', async () => {
    const list = await json(await anon('/public/poll-street/items'));
    const ids = list.data.map((i: { id: string }) => i.id);
    expect(ids).toContain(control.id);
    for (const id of surveyIds()) {
      expect(ids).not.toContain(id);
      expect((await anon(`/public/poll-street/items/${id}`)).status).toBe(404);
    }
  });

  it('the permalink page', async () => {
    expect((await anon(`/p/poll-street/i/${control.id}`)).status).toBe(200);
    for (const id of surveyIds()) {
      expect((await anon(`/p/poll-street/i/${id}`)).status).toBe(404);
    }
  });

  it('public search', async () => {
    const res = await anon('/public/poll-street/search?q=zebracorn');
    expect(res.status).toBe(200);
    const ids = (await json(res)).data.map((h: { item: { id: string } }) => h.item.id);
    expect(ids).toContain(control.id);
    for (const id of surveyIds()) expect(ids).not.toContain(id);
  });

  it('the sitemap', async () => {
    const xml = await (await anon('/sitemap.xml')).text();
    expect(xml).toContain(control.id);
    for (const id of surveyIds()) expect(xml).not.toContain(id);
  });

  it('category counts', async () => {
    const body = await json(await anon('/public/poll-street'));
    expect(body.categories.map((c: { itemCount: number }) => c.itemCount)).toEqual([1]);
  });

  it('the /s preview is private, not a redirect to a public page', async () => {
    expect((await anon(`/s/${control.id}`)).status).toBe(302);
    for (const id of surveyIds()) {
      const res = await anon(`/s/${id}`);
      expect(res.status).not.toBe(302);
      expect(await res.text()).not.toContain('Zebracorn');
    }
  });
});

/** 056 T059: the deck flag, visitor visibility, public shape and purge (FR-022..025, SC-006, D525). */
describe('surveys on public surfaces when the deck allows it (056)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({ search: { embedder: null }, logger: capture.logger });
  let deck: DeckRow;
  let shared: DeckRow;
  let cat: { id: string };
  let optedId: string;
  let plainId: string;
  let sharedId: string;

  const insert = async (d: DeckRow, categoryId: string, title: string, show: boolean) => {
    const { rows } = await ctx.t.pool.query(
      `INSERT INTO items (deck_id, type, status, title, payload, verified_at)
       VALUES ($1, 'survey', 'proposed', $2, $3, now()) RETURNING id`,
      [d.id, title, JSON.stringify({ ...survey(show), resultsOpen: true, allowOther: true })],
    );
    await ctx.t.pool.query(
      'INSERT INTO item_categories (item_id, category_id, deck_id) VALUES ($1, $2, $3)',
      [rows[0].id, categoryId, d.id],
    );
    await ctx.t.pool.query(`UPDATE items SET status = 'published' WHERE id = $1`, [rows[0].id]);
    return rows[0].id as string;
  };
  const setDeck = (sql: string) => ctx.t.pool.query(sql, [deck.id]);
  const flag = (value: boolean, headers = ctx.as()) =>
    ctx.app.request(`/decks/${deck.id}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ surveysPublic: value }),
    });
  const anon = (path: string) => ctx.app.request(path, { headers: ctx.anon() });

  beforeAll(async () => {
    deck = await createDeck(ctx.t.db, ctx.world.owner, {
      slug: 'poll-lane',
      kind: 'communal',
      isPublic: true,
    });
    cat = await createCategory(ctx.t.db, deck, { visibility: 'public' });
    shared = await createDeck(ctx.t.db, ctx.world.owner, { slug: 'poll-shared', kind: 'shared' });
    const sharedCat = await createCategory(ctx.t.db, shared, { visibility: 'public' });
    optedId = await insert(deck, cat.id, 'Quokka lunch vote', true);
    plainId = await insert(deck, cat.id, 'Quokka quiet vote', false);
    sharedId = await insert(shared, sharedCat.id, 'Quokka shared vote', true);
  });

  it('a maintainer cannot set the flag (403)', async () => {
    const m = await createAccountUser(ctx.t.db, { email: 'maint-pub@example.test' });
    await addMember(ctx.t.db, deck, m, 'maintainer');
    await ctx.sessionFor(m);
    expect((await flag(true, ctx.as(m.email))).status).toBe(403);
    expectDecision(capture.lines, 'deck.survey_visitors', {
      outcome: 'refused',
      reason: 'not_owner',
    });
  });

  it('a shared deck refuses it (422)', async () => {
    const res = await ctx.app.request(`/decks/${shared.id}`, {
      method: 'PATCH',
      headers: ctx.as(),
      body: JSON.stringify({ surveysPublic: true }),
    });
    expect(res.status).toBe(422);
    expect((await json(res)).type).toContain('surveys-public-communal-only');
  });

  it('with the flag off nothing shows; the owner turning it on records an event', async () => {
    await capture.flush();
    expect((await anon(`/public/poll-lane/items/${optedId}`)).status).toBe(404);
    const r = await flag(true);
    expect(r.status).toBe(200);
    await capture.flush();
    const e = expectDecision(capture.lines, 'deck.survey_visitors', { outcome: 'changed' });
    expect([e.from, e.enabled]).toEqual([false, true]);
  });

  it('shows only opted-in surveys on every surface', async () => {
    const list = await json(await anon('/public/poll-lane/items'));
    const ids = list.data.map((i: { id: string }) => i.id);
    expect(ids).toContain(optedId);
    expect(ids).not.toContain(plainId);
    expect((await anon(`/public/poll-lane/items/${optedId}`)).status).toBe(200);
    expect((await anon(`/public/poll-lane/items/${plainId}`)).status).toBe(404);
    expect((await anon(`/p/poll-lane/i/${optedId}`)).status).toBe(200);
    expect((await anon(`/p/poll-lane/i/${plainId}`)).status).toBe(404);
    const hits = (await json(await anon('/public/poll-lane/search?q=quokka'))).data.map(
      (h: { item: { id: string } }) => h.item.id,
    );
    expect(hits).toContain(optedId);
    expect(hits).not.toContain(plainId);
    const xml = await (await anon('/sitemap.xml')).text();
    expect(xml).toContain(optedId);
    expect(xml).not.toContain(plainId);
    const body = await json(await anon('/public/poll-lane'));
    expect(body.categories.map((c: { itemCount: number }) => c.itemCount)).toEqual([1]);
    const s = await anon(`/s/${optedId}`);
    expect(s.status).toBe(302);
    expect(s.headers.get('location')).toContain(`/p/poll-lane/i/${optedId}`);
    expect((await anon(`/s/${plainId}`)).status).not.toBe(302);
  });

  it('public shape: counts only, no texts, names or mine', async () => {
    const res = await ctx.app.request(`/items/${optedId}/survey-response`, {
      method: 'POST',
      headers: ctx.as(),
      body: JSON.stringify({ choices: [], other: 'Secret mauve' }),
    });
    expect(res.status).toBeLessThan(300);
    const text = await (await anon(`/public/poll-lane/items/${optedId}`)).text();
    const item = JSON.parse(text);
    expect(item.survey.results.total).toBe(1);
    expect(item.survey.results.counts).toEqual([0, 0]);
    expect(item.survey.results.other).toBe(1);
    expect(typeof item.survey.results.other).toBe('number');
    expect(text).not.toContain('Secret mauve');
    expect(text).not.toContain('"mine"');
    expect(text).not.toContain('"username"');
    expect(await (await anon(`/p/poll-lane/i/${optedId}`)).text()).not.toContain('Secret mauve');
  });

  it('a response to a visitor-visible survey purges the deck pages (D525)', async () => {
    const u = await createAccountUser(ctx.t.db, { email: 'voter-pub@example.test' });
    await addMember(ctx.t.db, deck, u, 'reader');
    await ctx.sessionFor(u);
    purged.length = 0;
    const res = await ctx.app.request(`/items/${optedId}/survey-response`, {
      method: 'POST',
      headers: ctx.as(u.email),
      body: JSON.stringify({ choices: [1] }),
    });
    expect(res.status).toBeLessThan(300);
    expect(purged).toContain(deck.id);
  });

  it('is absent when the category, deck or deck flag is off, and back when restored', async () => {
    const gone = async () => {
      expect((await anon(`/public/poll-lane/items/${optedId}`)).status).toBe(404);
      expect((await anon(`/p/poll-lane/i/${optedId}`)).status).toBe(404);
      expect(await (await anon('/sitemap.xml')).text()).not.toContain(optedId);
      expect((await anon(`/s/${optedId}`)).status).not.toBe(302);
    };
    const back = async () =>
      expect((await anon(`/public/poll-lane/items/${optedId}`)).status).toBe(200);

    await ctx.t.pool.query("UPDATE categories SET visibility = 'shared' WHERE id = $1", [cat.id]);
    await gone();
    await ctx.t.pool.query("UPDATE categories SET visibility = 'public' WHERE id = $1", [cat.id]);
    await back();

    await setDeck('UPDATE decks SET is_public = false WHERE id = $1');
    await gone();
    await setDeck('UPDATE decks SET is_public = true WHERE id = $1');
    await back();

    expect((await flag(false)).status).toBe(200);
    await gone();
    expect((await flag(true)).status).toBe(200);
    await back();
    expect((await anon(`/s/${sharedId}`)).status).not.toBe(302);
  });
});
