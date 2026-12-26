import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { deckDomains, favorites, itemReactions, type DeckRow, type UserRow } from '@gobbit/db';
import {
  addMember,
  createAccountUser,
  createCategory,
  createDeck,
  createItem,
  openSession,
} from '@gobbit/db/test';
import { savedPageSchema, type SavedCard, type SavedLabel } from '@gobbit/shared/saved';
import { json, setupApiTest } from './helpers';

/** 067 T007, T008, T018: GET /me/saved. */
describe('saved cards (067)', () => {
  const ctx = setupApiTest();

  const member = async () => {
    const user = await createAccountUser(ctx.t.db);
    await ctx.sessionFor(user);
    return user;
  };

  const card = (deck: DeckRow, by: UserRow, title = 'A card') =>
    createItem(ctx.t.db, deck, {
      card: { type: 'text', title, body: 'body', payload: {} },
      createdBy: by.id,
    });

  /** A fixed time, `n` minutes apart. */
  const at = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, n));

  const mark = async (who: UserRow, itemId: string, label: SavedLabel, createdAt: Date) => {
    const row = { userId: who.id, itemId, createdAt };
    if (label === 'favorite') await ctx.t.db.insert(favorites).values(row);
    else await ctx.t.db.insert(itemReactions).values({ ...row, kind: label });
  };

  const request = (path: string, who: UserRow, init: RequestInit = {}) =>
    ctx.app.request(path, { ...init, headers: ctx.as(who.email) });

  const saved = async (who: UserRow, query: Record<string, string> = {}) => {
    const res = await request(`/me/saved?${new URLSearchParams(query)}`, who);
    expect(res.status).toBe(200);
    return savedPageSchema.parse(await json(res));
  };

  const ids = (rows: SavedCard[]) => rows.map((r) => r.itemId);

  /** Every page from the first, following `nextCursor`. */
  const pages = async (who: UserRow, query: Record<string, string>) => {
    const out: SavedCard[][] = [];
    let cursor: string | null = null;
    do {
      const page = await saved(who, cursor ? { ...query, cursor } : query);
      out.push(page.data);
      cursor = page.nextCursor;
    } while (cursor && out.length < 20);
    return out;
  };

  it('lists cards from two shared decks and the personal deck together', async () => {
    const me = await member();
    const owner = await member();
    const personal = await createDeck(ctx.t.db, me, { isDefault: true });
    const first = await createDeck(ctx.t.db, owner, { kind: 'shared' });
    const second = await createDeck(ctx.t.db, owner, { kind: 'shared' });
    await addMember(ctx.t.db, first, me, 'reader');
    await addMember(ctx.t.db, second, me, 'editor');

    const own = await card(personal, me, 'Own');
    const one = await card(first, owner, 'One');
    const two = await card(second, owner, 'Two');
    await mark(me, own.id, 'favorite', at(1));
    await mark(me, one.id, 'like', at(2));
    await mark(me, two.id, 'useful', at(3));

    const { data, nextCursor } = await saved(me);
    expect(nextCursor).toBeNull();
    expect(data.map((r) => [r.title, r.type, r.labels, r.deck.id])).toEqual([
      ['Two', 'text', ['useful'], second.id],
      ['One', 'text', ['like'], first.id],
      ['Own', 'text', ['favorite'], personal.id],
    ]);
    expect(data[2]!.deck).toMatchObject({ slug: 'me', name: personal.name, language: 'en' });
    expect(data[0]!.deck.slug).toBe(second.slug);
  });

  it('shows a card with several labels once, in display order, latest mark first', async () => {
    const me = await member();
    const deck = await createDeck(ctx.t.db, me, { kind: 'shared' });
    const both = await card(deck, me);
    const other = await card(deck, me);
    // Marked against the display order; `other` falls between the two dates.
    await mark(me, both.id, 'useful', at(1));
    await mark(me, other.id, 'useful', at(2));
    await mark(me, both.id, 'favorite', at(3));

    const all = (await saved(me)).data;
    expect(ids(all)).toEqual([both.id, other.id]);
    expect(all[0]!.labels).toEqual(['favorite', 'useful']);

    // A filter orders by that label's date and still carries every label.
    const useful = (await saved(me, { label: 'useful' })).data;
    expect(ids(useful)).toEqual([other.id, both.id]);
    expect(useful[1]!.labels).toEqual(['favorite', 'useful']);
    const favorite = (await saved(me, { label: 'favorite' })).data;
    expect(favorite.map((r) => [r.itemId, r.labels])).toEqual([[both.id, ['favorite', 'useful']]]);
    expect((await saved(me, { label: 'like' })).data).toEqual([]);
  });

  it('pages over equal mark dates, by id, reaching every card once', async () => {
    const me = await member();
    const deck = await createDeck(ctx.t.db, me, { kind: 'shared' });
    const cards: string[] = [];
    for (let i = 0; i < 5; i++) {
      const { id } = await card(deck, me);
      cards.push(id);
      await mark(me, id, 'like', at(1));
      await mark(me, id, 'favorite', at(1));
    }
    const newest = await card(deck, me);
    await mark(me, newest.id, 'like', at(2));
    const expected = [newest.id, ...cards.sort().reverse()];

    for (const query of [{ limit: '2' }, { limit: '2', label: 'like' }] as Record<
      string,
      string
    >[]) {
      const got = await pages(me, query);
      expect(got.map((p) => p.length)).toEqual([2, 2, 2]);
      expect(ids(got.flat())).toEqual(expected);
    }
    const filtered = await pages(me, { limit: '2', label: 'favorite' });
    expect(ids(filtered.flat())).toEqual(expected.slice(1));
    for (const row of filtered.flat()) expect(row.labels).toEqual(['favorite', 'like']);
  });

  it('filters each label by its own date, over pages, with every label on the row', async () => {
    const me = await member();
    const deck = await createDeck(ctx.t.db, me, { kind: 'shared' });
    const all: SavedLabel[] = ['favorite', 'like', 'useful'];
    // Each row is the minute of the favorite, like and useful mark; 0 is no mark.
    const minutes = [
      [1, 12, 13],
      [2, 11, 0],
      [3, 0, 4],
      [0, 5, 14],
      [6, 7, 8],
      [15, 0, 0],
    ];
    const cards: string[] = [];
    for (const row of minutes) {
      const { id } = await card(deck, me);
      cards.push(id);
      for (const [i, n] of row.entries()) if (n) await mark(me, id, all[i]!, at(n));
    }

    for (const [i, label] of all.entries()) {
      const expected = minutes
        .map((row, c) => ({ id: cards[c]!, n: row[i]!, labels: all.filter((_, l) => row[l]) }))
        .filter((r) => r.n)
        .sort((a, b) => b.n - a.n);
      const got = (await pages(me, { label, limit: '2' })).flat();
      expect(got.map((r) => [r.itemId, r.labels])).toEqual(expected.map((r) => [r.id, r.labels]));
    }
  });

  it('keeps an edited card in place, with the new title', async () => {
    const me = await member();
    const deck = await createDeck(ctx.t.db, me, { kind: 'shared' });
    const older = await card(deck, me, 'Before');
    const newer = await card(deck, me, 'Newer');
    await mark(me, older.id, 'like', at(1));
    await mark(me, newer.id, 'like', at(2));

    const res = await request(`/items/${older.id}`, me, {
      method: 'PATCH',
      body: JSON.stringify({ title: 'After' }),
    });
    expect(res.status).toBe(200);

    expect((await saved(me)).data.map((r) => r.title)).toEqual(['Newer', 'After']);
  });

  it("never shows another member's marks", async () => {
    const me = await member();
    const other = await member();
    const deck = await createDeck(ctx.t.db, me, { kind: 'shared' });
    await addMember(ctx.t.db, deck, other, 'reader');
    const mine = await card(deck, me);
    const theirs = await card(deck, me);
    await mark(me, mine.id, 'like', at(1));
    await mark(other, mine.id, 'favorite', at(2));
    await mark(other, mine.id, 'useful', at(3));
    await mark(other, theirs.id, 'like', at(4));

    expect((await saved(me)).data.map((r) => [r.itemId, r.labels])).toEqual([[mine.id, ['like']]]);
    expect((await saved(me, { label: 'favorite' })).data).toEqual([]);
  });

  it('answers an empty page with no marks, and with no decks', async () => {
    const empty = { data: [], nextCursor: null };
    const noDecks = await member();
    expect(await saved(noDecks)).toEqual(empty);

    // A mark left behind in a deck the caller is not in.
    const owner = await member();
    const deck = await createDeck(ctx.t.db, owner, { kind: 'shared' });
    await mark(noDecks, (await card(deck, owner)).id, 'like', at(1));
    expect(await saved(noDecks)).toEqual(empty);

    expect(await saved(owner)).toEqual(empty);
  });

  /** A member with a mark on a custom domain deck and newer marks elsewhere. */
  const withDomain = async (host: string) => {
    const me = await member();
    const personal = await createDeck(ctx.t.db, me, { isDefault: true });
    const deck = await createDeck(ctx.t.db, me, { kind: 'shared' });
    const other = await createDeck(ctx.t.db, me, { kind: 'shared' });
    const [domain] = await ctx.t.db
      .insert(deckDomains)
      .values({ deckId: deck.id, hostname: host, status: 'active', providerId: host })
      .returning();
    const onDomain = await card(deck, me);
    const elsewhere = await card(other, me);
    const own = await card(personal, me);
    await mark(me, onDomain.id, 'like', at(1));
    await mark(me, elsewhere.id, 'like', at(2));
    await mark(me, own.id, 'favorite', at(3));
    return { me, deck, domain: domain!, onDomain, elsewhere, own };
  };

  it("lists a custom domain deck's card on the main domain, with its domain", async () => {
    const host = 'listed.deck.test';
    const { me, onDomain, elsewhere, own } = await withDomain(host);

    const { data } = await saved(me);
    expect(ids(data)).toEqual([own.id, elsewhere.id, onDomain.id]);
    expect(data.map((r) => r.deck.domain)).toEqual([
      null,
      null,
      { hostname: host, status: 'active', url: `http://${host}` },
    ]);
  });

  it("lists only that deck's cards to a session on the deck's domain", async () => {
    const host = 'scoped.deck.test';
    const { me, domain, onDomain } = await withDomain(host);
    const { token } = await openSession(ctx.t.db, me, { kind: 'cookie', domainId: domain.id });

    // The limit shows the deck is narrowed before the page is cut.
    for (const query of ['', '?limit=1']) {
      const res = await ctx.app.request(`/me/saved${query}`, {
        headers: { host, Cookie: `__Host-gobbit_session=${token}` },
      });
      expect(res.status).toBe(200);
      const page = savedPageSchema.parse(await json(res));
      expect(ids(page.data)).toEqual([onDomain.id]);
      expect(page.nextCursor).toBeNull();
    }
  });

  it('carries what the deck list carries after the domain has failed', async () => {
    const host = 'failed.deck.test';
    const { me, deck, domain, onDomain } = await withDomain(host);
    await ctx.t.db
      .update(deckDomains)
      .set({ status: 'failed' })
      .where(eq(deckDomains.id, domain.id));

    const row = (await saved(me)).data.find((r) => r.itemId === onDomain.id)!;
    const list = await json(await request('/decks', me));
    const listed = list.data.find((d: { id: string }) => d.id === deck.id);
    const { id, slug, name, language } = listed;
    expect(row.deck).toEqual({ id, slug, name, language, domain: listed.domain });
    expect(row.deck.domain).toEqual({ hostname: host, status: 'failed' });
  });

  it('answers 401 signed out', async () => {
    const res = await ctx.app.request('/me/saved', { headers: ctx.anon() });
    expect(res.status).toBe(401);
  });

  it.each([
    'cursor=nonsense',
    'label=love',
    'label=',
    'limit=0',
    'limit=101',
    'limit=abc',
    'member=someone',
  ])('answers 400 for %s', async (query) => {
    const res = await request(`/me/saved?${query}`, await member());
    expect(res.status).toBe(400);
    expect(res.headers.get('Content-Type')).toContain('application/problem+json');
  });

  /** US3: what stays listed as access and marks change, under All and under a label. */
  describe('follows access and marks', () => {
    const call = async (who: UserRow, method: string, path: string, body?: unknown) => {
      const res = await request(path, who, {
        method,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      expect(res.ok, `${method} ${path} ${res.status}`).toBe(true);
      return res;
    };

    /** The rows under All and under Liked, as [id, labels]. */
    const seen = async (who: UserRow) =>
      Promise.all(
        [{}, { label: 'like' }].map(async (q) =>
          (await saved(who, q as Record<string, string>)).data.map((r) => [r.itemId, r.labels]),
        ),
      );

    /** `me` reads a shared deck of `owner`'s, with one card liked and favorited. */
    const marked = async () => {
      const me = await member();
      const owner = await member();
      const deck = await createDeck(ctx.t.db, owner, { kind: 'shared' });
      await addMember(ctx.t.db, deck, me, 'reader');
      const item = await card(deck, owner);
      await mark(me, item.id, 'favorite', at(1));
      await mark(me, item.id, 'like', at(2));
      const row = [item.id, ['favorite', 'like']];
      const listed = [[row], [row]];
      expect(await seen(me)).toEqual(listed);
      return { me, owner, deck, item, listed };
    };
    const gone = [[], []];

    // There is no leave route (self-removal is refused): both ways out end the membership.
    it('drops a card when the member is no longer in the deck, until they are back', async () => {
      const { me, owner, deck, listed } = await marked();
      await call(owner, 'DELETE', `/decks/${deck.id}/members/${me.id}`);
      expect(await seen(me)).toEqual(gone);
      await addMember(ctx.t.db, deck, me, 'reader');
      expect(await seen(me)).toEqual(listed);
    });

    it('drops a card moved to a category the role cannot see, until it moves back', async () => {
      const { me, owner, deck, item, listed } = await marked();
      const hidden = await createCategory(ctx.t.db, deck, { visibility: 'private' });
      const open = await createCategory(ctx.t.db, deck);
      await call(owner, 'PATCH', `/items/${item.id}`, { categoryIds: [hidden.id] });
      expect(await seen(me)).toEqual(gone);
      await call(owner, 'PATCH', `/items/${item.id}`, { categoryIds: [open.id] });
      expect(await seen(me)).toEqual(listed);
    });

    it.each([
      ['archived', 'POST', '/archive', '/restore'],
      ['deleted', 'DELETE', '', '/undelete'],
    ])('drops an %s card, until it is back', async (_, method, out, back) => {
      const { me, owner, item, listed } = await marked();
      await call(owner, method, `/items/${item.id}${out}`);
      expect(await seen(me)).toEqual(gone);
      await call(owner, 'POST', `/items/${item.id}${back}`);
      expect(await seen(me)).toEqual(listed);
    });

    it('drops the cards of a deleted deck', async () => {
      const { me, owner, deck } = await marked();
      await call(owner, 'DELETE', `/decks/${deck.id}`);
      expect(await seen(me)).toEqual(gone);
    });

    it('never lists a proposed card or an unrevealed reminder, even to its creator', async () => {
      const me = await member();
      const deck = await createDeck(ctx.t.db, me, { kind: 'shared' });
      const proposed = await createItem(ctx.t.db, deck, { status: 'proposed', createdBy: me.id });
      const reminder = async (days: number) => {
        const res = await call(me, 'POST', `/decks/${deck.id}/items`, {
          type: 'reminder',
          title: 'Water the plants',
          payload: {
            deadline: new Date(Date.now() + days * 86_400_000).toISOString(),
            showBefore: { amount: 48, unit: 'hours' },
            dismiss: { mode: 'writers', userIds: [] },
            timeZone: 'Europe/London',
          },
        });
        return (await json(res)).id as string;
      };
      const hidden = await reminder(10);
      const shown = await reminder(1);
      for (const id of [proposed.id, hidden, shown]) await mark(me, id, 'like', at(1));

      const row = [shown, ['like']];
      expect(await seen(me)).toEqual([[row], [row]]);
    });

    it("reads each deck with the caller's role in that deck", async () => {
      const me = await member();
      const other = await member();
      const mine = await createDeck(ctx.t.db, me, { kind: 'shared' });
      const theirs = await createDeck(ctx.t.db, other, { kind: 'shared' });
      await addMember(ctx.t.db, theirs, me, 'reader');
      const ids: string[] = [];
      for (const deck of [mine, theirs]) {
        const hidden = await createCategory(ctx.t.db, deck, { visibility: 'private' });
        const item = await createItem(ctx.t.db, deck, { categoryIds: [hidden.id] });
        await mark(me, item.id, 'like', at(1));
        ids.push(item.id);
      }

      const row = [ids[0], ['like']];
      expect(await seen(me)).toEqual([[row], [row]]);
    });

    it('leaves no short page and no other sign of a hidden card', async () => {
      const me = await member();
      const owner = await member();
      const deck = await createDeck(ctx.t.db, owner, { kind: 'shared' });
      await addMember(ctx.t.db, deck, me, 'reader');
      const secret = await createCategory(ctx.t.db, deck, { visibility: 'private' });
      const older = await card(deck, owner);
      const newer = await card(deck, owner);
      const hidden = await createItem(ctx.t.db, deck, { categoryIds: [secret.id] });
      await mark(me, older.id, 'like', at(1));
      await mark(me, newer.id, 'like', at(3));

      const queries = ['1', '2'].flatMap((limit): Record<string, string>[] => [
        { limit },
        { limit, label: 'like' },
      ]);
      const answers = () => Promise.all(queries.map((q) => pages(me, q)));
      const without = await answers();
      const cursors = () => Promise.all(queries.map(async (q) => (await saved(me, q)).nextCursor));
      const cursorsWithout = await cursors();
      await mark(me, hidden.id, 'like', at(2));

      expect(await answers()).toEqual(without);
      expect(await cursors()).toEqual(cursorsWithout);
      for (const got of without) expect(ids(got.flat())).toEqual([newer.id, older.id]);
    });

    it('drops a card when its one mark is taken back, and keeps it under the other of two', async () => {
      const { me, item } = await marked();
      await call(me, 'DELETE', `/items/${item.id}/reactions/like`);
      expect(await seen(me)).toEqual([[[item.id, ['favorite']]], []]);
      expect(ids((await saved(me, { label: 'favorite' })).data)).toEqual([item.id]);
      await call(me, 'DELETE', `/items/${item.id}/favorite`);
      expect(await seen(me)).toEqual(gone);
      expect((await saved(me, { label: 'favorite' })).data).toEqual([]);
    });
  });
});
