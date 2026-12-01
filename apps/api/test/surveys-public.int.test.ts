import { beforeAll, describe, expect, it } from 'vitest';
import type { DeckRow, ItemRow } from '@gobbit/db';
import { createCategory, createDeck, createItem } from '@gobbit/db/test';
import { json, setupApiTest } from './helpers';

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
