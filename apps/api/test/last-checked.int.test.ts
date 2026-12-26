import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import {
  ingestJobs,
  itemEvents,
  items,
  type CategoryRow,
  type DeckRow,
  type ItemRow,
  type UserRow,
} from '@gobbit/db';
import {
  addMember,
  createAccountUser,
  createCategory,
  createDeck,
  createItem,
} from '@gobbit/db/test';
import type { SafeFetch } from '../src/fetch/safe-fetch';
import type { IngestQueue } from '../src/jobs/ingest-queue';
import { MemoryIngestUploads } from '../src/media/ingest-uploads';
import { captureLogger, expectDecision } from './capture-logger';
import { json, setupApiTest } from './helpers';

const DAY_MS = 86_400_000;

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

const linkCheckFetch: SafeFetch = async (url) => ({
  status: 200,
  finalUrl: url,
  ms: 1,
  html: '<html><head><title>Same page</title></head></html>',
  error: null,
});

/** 069: the last checked date. */
describe('last checked date (069)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({
    logger: capture.logger,
    ingest: {
      enabled: true,
      uploads: new MemoryIngestUploads(),
      queue: { enqueue: async () => {} } satisfies IngestQueue,
    },
    media: { linkCheckFetch, log: { info: () => {}, warn: () => {} } },
  });

  let deck: DeckRow;
  let open: CategoryRow;
  let hidden: CategoryRow;
  const users = {} as Record<'maintainer' | 'editor' | 'reader', UserRow>;

  beforeAll(async () => {
    const db = ctx.t.db;
    deck = await createDeck(db, ctx.world.owner, {
      slug: 'checked',
      name: 'Checked',
      kind: 'communal',
      isPublic: true,
    });
    open = await createCategory(db, deck, { slug: 'open', visibility: 'public' });
    hidden = await createCategory(db, deck, { slug: 'hidden', visibility: 'private' });
    for (const role of ['maintainer', 'editor', 'reader'] as const) {
      const user = await createAccountUser(db, {
        email: `${role}@example.test`,
        displayName: role,
      });
      await addMember(db, deck, user, role);
      await ctx.sessionFor(user);
      users[role] = user;
    }
  });

  beforeEach(() => {
    ctx.clock.reset();
    purged.length = 0;
  });

  const card = (over: Parameters<typeof createItem>[2] = {}) =>
    createItem(ctx.t.db, deck, {
      card: { type: 'text', title: 'Plumber', payload: {} },
      categoryIds: [open.id],
      createdBy: ctx.world.owner.id,
      ...over,
    });

  const send = (method: string, path: string, body?: unknown, email?: string) =>
    ctx.app.request(path, {
      method,
      headers: ctx.as(email),
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  const mark = (id: string, email?: string) =>
    send('POST', `/items/${id}/still-correct`, undefined, email);

  const row = async (id: string): Promise<ItemRow> =>
    (await ctx.t.db.select().from(items).where(eq(items.id, id)))[0]!;

  const log = (id: string) => ctx.t.db.select().from(itemEvents).where(eq(itemEvents.itemId, id));

  const unmarked = async (id: string) => {
    expect((await row(id)).lastCheckedAt).toBeNull();
    expect(await log(id)).toEqual([]);
    expect(purged).toEqual([]);
  };

  describe('"Still correct"', () => {
    it('cards answer null until someone says so', async () => {
      const item = await card();
      const res = await send('GET', `/items/${item.id}`);
      expect((await json(res)).lastCheckedAt).toBeNull();
      const family = await send('GET', '/decks/family/items');
      const listed = (await json(family)).data;
      expect(listed.length).toBeGreaterThan(0);
      expect(listed.every((i: { lastCheckedAt: unknown }) => i.lastCheckedAt === null)).toBe(true);
    });

    it.each(['owner', 'maintainer'] as const)(
      'the %s marks it now; publish date and updatedAt stay; one activity row',
      async (role) => {
        const item = await card({ verifiedAt: new Date('2025-01-05T10:00:00.000Z') });
        const before = await row(item.id);
        const user = role === 'owner' ? ctx.world.owner : users.maintainer;
        const from = Date.now();

        const res = await mark(item.id, user.email);
        expect(res.status).toBe(200);
        const body = await json(res);
        const after = await row(item.id);
        expect(body.lastCheckedAt).toBe(after.lastCheckedAt!.toISOString());
        expect(after.lastCheckedAt!.getTime()).toBeGreaterThanOrEqual(from);
        expect(after.lastCheckedAt!.getTime()).toBeLessThanOrEqual(Date.now());
        expect(after.updatedAt).toEqual(before.updatedAt);
        expect(after.verifiedAt).toEqual(before.verifiedAt);
        expect(await log(item.id)).toEqual([
          expect.objectContaining({
            kind: 'updated',
            changes: ['lastCheckedAt'],
            actorUserId: user.id,
            deckId: deck.id,
          }),
        ]);
        expect(purged).toEqual([deck.id]);
      },
    );

    it('writes once a UTC day', async () => {
      const item = await card();
      const noon = new Date();
      noon.setUTCHours(12, 0, 0, 0);
      ctx.clock.advance(noon.getTime() + DAY_MS - Date.now());
      const first = (await json(await mark(item.id))).lastCheckedAt;

      purged.length = 0;
      ctx.clock.advance(60 * 60 * 1000);
      const again = await mark(item.id);
      expect(again.status).toBe(200);
      expect((await json(again)).lastCheckedAt).toBe(first);
      expect(await log(item.id)).toHaveLength(1);
      expect(purged).toEqual([]);

      ctx.clock.advance(DAY_MS);
      const next = (await json(await mark(item.id))).lastCheckedAt;
      expect(next > first).toBe(true);
      expect(await log(item.id)).toHaveLength(2);
      expect(purged).toEqual([deck.id]);
    });

    it('two presses at once both succeed and leave one row', async () => {
      for (let i = 0; i < 5; i++) {
        const item = await card();
        const both = await Promise.all([mark(item.id), mark(item.id, users.maintainer.email)]);
        expect(both.map((r) => r.status)).toEqual([200, 200]);
        const [a, b] = await Promise.all(both.map(json));
        expect(a.lastCheckedAt).toBe(b.lastCheckedAt);
        expect(await log(item.id)).toHaveLength(1);
      }
    });

    it.each([
      ['archived', { status: 'archived' as const }, 409],
      ['deleted', { deletedAt: new Date() }, 404],
    ])('a card %s between the read and the write is not marked', async (_name, change, status) => {
      const item = await card();
      const client = await ctx.t.pool.connect();
      let pending: ReturnType<typeof mark>;
      try {
        await client.query('BEGIN');
        await client.query(
          'status' in change
            ? `UPDATE items SET status = 'archived' WHERE id = $1`
            : `UPDATE items SET deleted_at = now() WHERE id = $1`,
          [item.id],
        );
        pending = mark(item.id);
        // the request has read the old card and now waits for our row lock
        await vi.waitFor(async () => {
          const waiting = await ctx.t.pool.query(
            `SELECT 1 FROM pg_stat_activity
               WHERE datname = current_database() AND wait_event_type = 'Lock'`,
          );
          expect(waiting.rowCount).toBeGreaterThan(0);
        });
        await client.query('COMMIT');
      } finally {
        client.release();
      }
      expect((await pending).status).toBe(status);
      await unmarked(item.id);
    });

    it.each(['editor', 'reader'] as const)(
      'refuses the %s with 403 whatever the card, even a hidden one',
      async (role) => {
        const cards = [
          await card(),
          await card({ categoryIds: [hidden.id] }),
          await card({ status: 'archived' }),
          await card({ status: 'proposed', verifiedAt: null }),
        ];
        for (const item of cards) {
          const res = await mark(item.id, users[role].email);
          expect(res.status).toBe(403);
          await unmarked(item.id);
        }
      },
    );

    it('answers a stranger 404 and a signed-out caller 401', async () => {
      const item = await card();
      expect((await mark(item.id, ctx.world.other.email)).status).toBe(404);
      const anon = await ctx.app.request(`/items/${item.id}/still-correct`, {
        method: 'POST',
        headers: ctx.anon(),
      });
      expect(anon.status).toBe(401);
      await unmarked(item.id);
    });

    it('refuses a proposal and an archived card with 409, a deleted one with 404', async () => {
      for (const over of [
        { status: 'proposed' as const, verifiedAt: null },
        { status: 'archived' as const },
      ]) {
        const item = await card(over);
        const res = await mark(item.id);
        expect(res.status).toBe(409);
        expect((await json(res)).type).toContain('invalid-transition');
        await unmarked(item.id);
      }
      const gone = await card();
      await ctx.t.db.update(items).set({ deletedAt: new Date() }).where(eq(items.id, gone.id));
      expect((await mark(gone.id)).status).toBe(404);
      await unmarked(gone.id);
    });

    it.each([
      [
        'event',
        {
          allDay: false,
          start: '2030-06-01T18:00:00+03:00',
          timeZone: 'Asia/Jerusalem',
          notify: { before: [], audience: { mode: 'me', userIds: [] } },
        },
      ],
      [
        'reminder',
        {
          deadline: '2030-06-01T18:00:00.000Z',
          showBefore: { amount: 1, unit: 'hours' },
          dismiss: { mode: 'writers', userIds: [] },
          timeZone: 'UTC',
        },
      ],
      [
        'survey',
        { answers: ['A', 'B'], deadline: new Date(Date.now() + 30 * DAY_MS).toISOString() },
      ],
    ])('refuses a %s card with 422', async (type, payload) => {
      const res = await send('POST', `/decks/${deck.slug}/items`, {
        type,
        title: `A ${type}`,
        payload,
        categoryIds: [open.id],
        status: 'published',
      });
      const created = await json(res);
      expect(res.status, JSON.stringify(created)).toBe(201);
      const { id } = created;
      purged.length = 0;
      expect((await mark(id)).status).toBe(422);
      expect((await row(id)).lastCheckedAt).toBeNull();
      expect((await log(id)).map((e) => e.kind)).toEqual(['created']);
      expect(purged).toEqual([]);
    });
  });

  describe('the date is the card’s own', () => {
    it('publishing leaves it empty', async () => {
      const item = await card({ status: 'proposed', verifiedAt: null });
      expect((await send('POST', `/items/${item.id}/publish`, {})).status).toBe(200);
      const after = await row(item.id);
      expect(after.status).toBe('published');
      expect(after.lastCheckedAt).toBeNull();
    });

    it('survives edit, archive, restore, delete, undelete and link check', async () => {
      const item = await card({
        card: {
          type: 'link',
          title: 'Same page',
          payload: { url: 'https://site.example/a', preview: { title: 'Same page' } },
        },
      });
      const date = (await json(await mark(item.id))).lastCheckedAt;
      const steps: [string, string, unknown?][] = [
        ['PATCH', '', { title: 'Renamed' }],
        ['POST', '/archive'],
        ['POST', '/restore'],
        ['DELETE', ''],
        ['POST', '/undelete'],
        ['POST', '/link-check'],
      ];
      for (const [method, suffix, body] of steps) {
        const res = await send(method, `/items/${item.id}${suffix}`, body);
        expect(res.ok, `${method} ${suffix}: ${res.status}`).toBe(true);
        expect((await row(item.id)).lastCheckedAt?.toISOString()).toBe(date);
      }
    });

    it('cannot be sent to create, edit or share', async () => {
      const lastCheckedAt = '2001-01-01T00:00:00.000Z';
      const item = await card();
      const count = async () => (await ctx.t.db.select().from(items)).length;
      const before = await count();

      const created = await send('POST', `/decks/${deck.slug}/items`, {
        type: 'text',
        title: 'Sneaky',
        payload: {},
        categoryIds: [open.id],
        lastCheckedAt,
      });
      expect(created.status).toBe(400);
      expect(await count()).toBe(before);

      const edited = await send('PATCH', `/items/${item.id}`, { title: 'Sneaky', lastCheckedAt });
      expect(edited.status).toBe(400);
      expect((await row(item.id)).lastCheckedAt).toBeNull();

      const shared = await send('POST', '/ingest', {
        deckId: deck.slug,
        text: 'Plumber Dan',
        lastCheckedAt,
      });
      expect(shared.status).toBe(202);
      const [job] = await ctx.t.db
        .select()
        .from(ingestJobs)
        .where(inArray(ingestJobs.id, [(await json(shared)).id]));
      expect(JSON.stringify(job!.raw)).not.toContain('2001-01-01');
    });

    it('is the only new key of the public card', async () => {
      const item = await card();
      const date = (await json(await mark(item.id))).lastCheckedAt;
      const res = await ctx.app.request(`/public/${deck.slug}/items/${item.id}`);
      const body = await json(res);
      expect(Object.keys(body).sort()).toEqual(
        [
          'id',
          'type',
          'title',
          'body',
          'payload',
          'entities',
          'sourceUrl',
          'verifiedAt',
          'lastCheckedAt',
          'createdAt',
          'updatedAt',
          'categories',
        ].sort(),
      );
      expect(body.lastCheckedAt).toBe(date);
    });
  });

  describe('the list of cards to check (flag=to-check)', () => {
    let list: DeckRow;
    let shelf: CategoryRow;
    let closed: CategoryRow;
    /** ids due at the start, oldest first */
    let due: string[];
    let surveyId: string;

    const old = new Date('2024-01-10T08:00:00.123Z');
    const tie = new Date('2024-03-05T09:30:00.456Z');

    const add = async (
      { lastCheckedAt, ...over }: Parameters<typeof createItem>[2] & { lastCheckedAt?: Date },
      title = 'Plumber',
    ) => {
      const item = await createItem(ctx.t.db, list, {
        card: { type: 'text', title, payload: {} },
        categoryIds: [shelf.id],
        createdBy: ctx.world.owner.id,
        verifiedAt: old,
        ...over,
      });
      if (lastCheckedAt) {
        await ctx.t.db.update(items).set({ lastCheckedAt }).where(eq(items.id, item.id));
      }
      return item.id;
    };

    const get = (query = '', email?: string) =>
      send('GET', `/decks/${list.slug}/items?flag=to-check${query}`, undefined, email);

    const ids = async (query = '', email?: string): Promise<string[]> => {
      const res = await get(query, email);
      const body = await json(res);
      expect(res.status, JSON.stringify(body)).toBe(200);
      return body.data.map((i: { id: string }) => i.id);
    };

    beforeAll(async () => {
      const db = ctx.t.db;
      list = await createDeck(db, ctx.world.owner, {
        slug: 'to-check',
        name: 'To check',
        kind: 'communal',
      });
      shelf = await createCategory(db, list, { slug: 'shelf', visibility: 'public' });
      closed = await createCategory(db, list, { slug: 'closed', visibility: 'private' });
      for (const role of ['maintainer', 'editor', 'reader'] as const) {
        await addMember(db, list, users[role], role);
      }

      const oldest = await add({ verifiedAt: new Date('2023-02-01T00:00:00.000Z') });
      // checked before it was published again: the check date still counts
      const checked = await add({
        verifiedAt: new Date(),
        lastCheckedAt: new Date('2023-06-01T00:00:00.000Z'),
      });
      const published = await add({ categoryIds: [closed.id] });
      // equal dates, from either column, order by id
      const tied = [
        await add({ verifiedAt: tie }),
        await add({ verifiedAt: tie }),
        await add({ verifiedAt: old, lastCheckedAt: tie }),
        await add({ verifiedAt: tie }),
      ].sort();
      const nextMs = await add({ verifiedAt: new Date(tie.getTime() + 1) });
      due = [oldest, checked, published, ...tied, nextMs];

      // none of these
      await add({ verifiedAt: new Date() });
      await add({ lastCheckedAt: new Date() });
      await add({ verifiedAt: null });
      await add({ status: 'proposed' });
      await add({ status: 'archived' });
      const gone = await add({});
      await db.update(items).set({ deletedAt: new Date() }).where(eq(items.id, gone));
      for (const [type, payload] of [
        [
          'event',
          {
            allDay: false,
            start: '2030-06-01T18:00:00+03:00',
            timeZone: 'Asia/Jerusalem',
            notify: { before: [], audience: { mode: 'me', userIds: [] } },
          },
        ],
        [
          'reminder',
          {
            deadline: '2024-06-01T18:00:00.000Z',
            showBefore: { amount: 1, unit: 'hours' },
            dismiss: { mode: 'writers', userIds: [] },
            timeZone: 'UTC',
          },
        ],
        ['survey', { answers: ['A', 'B'], deadline: '2030-06-01T18:00:00.000Z' }],
      ] satisfies [string, object][]) {
        const id = await add({
          card: { type, title: type, payload } as NonNullable<
            Parameters<typeof createItem>[2]
          >['card'],
        });
        if (type === 'survey') surveyId = id;
      }
      await card({ verifiedAt: old });
    });

    it.each(['owner', 'maintainer'] as const)(
      'gives the %s exactly the due cards, oldest first, without a total',
      async (role) => {
        const email = role === 'owner' ? ctx.world.owner.email : users.maintainer.email;
        const res = await get('', email);
        const body = await json(res);
        expect(res.status, JSON.stringify(body)).toBe(200);
        expect(body.data.map((i: { id: string }) => i.id)).toEqual(due);
        expect(body.nextCursor).toBeNull();
        expect(Object.keys(body).sort()).toEqual(['data', 'nextCursor']);
      },
    );

    it('combines with the other filters; an excluded type gives an empty page', async () => {
      expect(await ids('&category=closed')).toEqual([due[2]]);
      expect(await ids('&type=text')).toEqual(due);
      expect(await ids('&type=link')).toEqual([]);
      for (const type of ['event', 'reminder', 'survey']) {
        expect(await ids(`&type=${type}`)).toEqual([]);
      }
      expect(surveyId).toBeDefined();
      expect(await ids('&favorite=true')).toEqual([]);
      expect((await send('POST', `/items/${due[3]}/favorite`)).ok).toBe(true);
      expect(await ids('&favorite=true')).toEqual([due[3]]);
      expect(await ids('&status=published')).toEqual(due);
    });

    it.each(['proposed', 'archived', 'deleted', 'upcoming'])(
      'refuses status=%s with 400',
      async (status) => {
        expect((await get(`&status=${status}`)).status).toBe(400);
      },
    );

    it('refuses a malformed cursor, a member without item.publish and a stranger', async () => {
      expect((await get('&cursor=nonsense')).status).toBe(400);
      for (const role of ['editor', 'reader'] as const) {
        expect((await get('', users[role].email)).status).toBe(403);
      }
      expect((await get('', ctx.world.other.email)).status).toBe(404);
      const anon = await ctx.app.request(`/decks/${list.slug}/items?flag=to-check`, {
        headers: ctx.anon(),
      });
      expect(anon.status).toBe(401);
    });

    // last: it marks cards
    it('pages reach every card once while read cards are edited and marked', async () => {
      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const res = await get(`&limit=2${cursor ? `&cursor=${cursor}` : ''}`);
        const body = await json(res);
        expect(res.status).toBe(200);
        seen.push(...body.data.map((i: { id: string }) => i.id));
        cursor = body.nextCursor;
        expect((await mark(body.data[0].id)).status).toBe(200);
      } while (cursor);
      expect(seen).toEqual(due);

      // a mark takes a card out, an edit keeps it in
      const left = await ids();
      expect(left).toEqual([due[1], due[3], due[5], due[7]]);
      expect((await send('PATCH', `/items/${left[0]}`, { title: 'Renamed' })).status).toBe(200);
      expect(await ids()).toEqual(left);
      expect((await mark(left[0]!)).status).toBe(200);
      expect(await ids()).toEqual(left.slice(1));
    });
  });

  describe('an import carries the month', () => {
    const MONTH = '2024-05';
    const FIRST = '2024-05-01T00:00:00.000Z';

    const load = (rows: unknown[], email?: string) =>
      send('POST', `/decks/${deck.slug}/imports`, { label: 'notes.md', rows }, email);

    const noteRow = (title: string, asOf?: string) => ({
      type: 'text',
      title,
      body: `${title} body`,
      categoryIds: [open.id],
      ...(asOf ? { asOf } : {}),
    });

    const byTitle = async (title: string) =>
      (await ctx.t.db.select().from(items).where(eq(items.title, title)))[0]!;

    const counts = async () => [
      (await ctx.t.db.select().from(items)).length,
      (await ctx.t.db.select().from(ingestJobs)).length,
    ];

    it('stores the first day, keeps it at publish one by one and in bulk, and lists it', async () => {
      const res = await load([
        noteRow('Electrician Avi', MONTH),
        noteRow('Vet on Sunday nights', MONTH),
      ]);
      expect(await json(res)).toMatchObject({ imported: 2, refused: 0 });
      const one = await byTitle('Electrician Avi');
      const two = await byTitle('Vet on Sunday nights');
      for (const item of [one, two]) {
        expect(item.status).toBe('proposed');
        expect(item.lastCheckedAt?.toISOString()).toBe(FIRST);
      }

      expect((await send('POST', `/items/${one.id}/publish`, {})).status).toBe(200);
      const bulk = await send('POST', `/decks/${deck.slug}/review/publish`, { ids: [two.id] });
      expect((await json(bulk)).published).toEqual([two.id]);
      for (const { id } of [one, two]) {
        const after = await row(id);
        expect(after.status).toBe('published');
        expect(after.lastCheckedAt?.toISOString()).toBe(FIRST);
      }

      const list = await json(await send('GET', `/decks/${deck.slug}/items?flag=to-check`));
      expect(list.data.map((i: { id: string }) => i.id)).toEqual(
        expect.arrayContaining([one.id, two.id]),
      );
    });

    it('refuses a bad month: 400 naming the row, nothing written, counted', async () => {
      const before = await counts();
      capture.lines.length = 0;
      const res = await load([noteRow('Fine', MONTH), noteRow('Broken', '2024-13')]);
      expect(res.status).toBe(400);
      expect(JSON.stringify(await json(res))).toContain('rows.1.asOf');
      expect(await counts()).toEqual(before);
      await capture.flush();
      expect(
        expectDecision(capture.lines, 'imports.rows_refused', {
          outcome: 'refused',
          reason: 'invalid_row',
        }),
      ).toMatchObject({ count: 1, deckId: deck.id });
    });

    it.each(['editor', 'reader'] as const)('the %s cannot set a date', async (role) => {
      const before = await counts();
      capture.lines.length = 0;
      expect((await load([noteRow('Mine', MONTH)], users[role].email)).status).toBe(403);
      expect((await load([noteRow('Mine', 'soon')], users[role].email)).status).toBe(400);
      expect(await counts()).toEqual(before);
      await capture.flush();
      expect(capture.lines.filter((l) => l.event === 'imports.rows_refused')).toEqual([]);
    });

    /** Imports one row and applies it to `targetId` as the review's "apply update" does. */
    const apply = async (targetId: string, title: string, asOf?: string) => {
      expect((await json(await load([noteRow(title, asOf)]))).imported).toBe(1);
      const proposal = await byTitle(title);
      await ctx.t.db
        .update(ingestJobs)
        .set({ dedup: { action: 'update', itemId: targetId, similarity: null, via: 'explicit' } })
        .where(eq(ingestJobs.resultItemId, proposal.id));
      const seen = new Set((await log(targetId)).map((e) => e.id));
      const res = await send('POST', `/items/${proposal.id}/publish`, { mode: 'update' });
      expect(res.status, await res.clone().text()).toBe(200);
      const merged = (await log(targetId)).find((e) => e.kind === 'merged' && !seen.has(e.id))!;
      return { date: (await row(targetId)).lastCheckedAt?.toISOString() ?? null, merged };
    };

    it('applying a proposal takes its date, also an older one, and else keeps the card’s', async () => {
      const target = await card();
      const newer = (await json(await mark(target.id))).lastCheckedAt;

      const kept = await apply(target.id, 'Plumber Dan, new number');
      expect(kept.date).toBe(newer);
      expect(kept.merged.changes).not.toContain('lastCheckedAt');

      const older = await apply(target.id, 'Locksmith hours changed', MONTH);
      expect(older.date).toBe(FIRST);
      expect(older.merged.changes).toContain('lastCheckedAt');
    });

    it('a dated text proposal gives an event no date', async () => {
      const event = await card({
        card: {
          type: 'event',
          title: 'Street party',
          payload: {
            allDay: false,
            start: '2030-06-01T18:00:00+03:00',
            timeZone: 'Asia/Jerusalem',
            notify: { before: [], audience: { mode: 'me', userIds: [] } },
          },
        } as NonNullable<Parameters<typeof createItem>[2]>['card'],
      });
      const res = await apply(event.id, 'Party moved to the park', MONTH);
      expect(res.date).toBeNull();
      expect(res.merged.changes).not.toContain('lastCheckedAt');
    });
  });
});
