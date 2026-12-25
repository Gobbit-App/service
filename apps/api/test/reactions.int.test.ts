import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  deckDomains,
  itemEvents,
  itemReactions,
  items,
  notificationDeliveries,
  type DeckRow,
  type UserRow,
} from '@gobbit/db';
import {
  addMember,
  createAccountUser,
  createCategory,
  createDeck,
  createItem,
  openSession,
} from '@gobbit/db/test';
import { captureLogger } from './capture-logger';
import { json, setupApiTest } from './helpers';

const MAIN = 'app.test';
const HOST = 'reactions.deck.test';
const KINDS = ['like', 'useful'] as const;
const ROLES = ['owner', 'maintainer', 'editor', 'reader'] as const;
const DECKS = ['shared', 'communal'] as const;
type Role = (typeof ROLES)[number];
type Kind = (typeof KINDS)[number];
const ZERO = { count: 0, mine: false };

/** 066 T009: PUT/DELETE /items/{id}/reactions/{kind}. */
describe('reacting (066)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({
    env: { APP_URL: `http://${MAIN}`, API_URL: `http://${MAIN}` },
    logger: capture.logger,
  });

  const users = {} as Record<Role | 'outsider', UserRow>;
  const decks = {} as Record<(typeof DECKS)[number], DeckRow>;

  beforeAll(async () => {
    for (const who of [...ROLES, 'outsider'] as const) {
      users[who] = await createAccountUser(ctx.t.db);
      await ctx.sessionFor(users[who]);
    }
    for (const kind of DECKS) {
      decks[kind] = await createDeck(ctx.t.db, users.owner, { kind });
      for (const role of ['maintainer', 'editor', 'reader'] as const) {
        await addMember(ctx.t.db, decks[kind], users[role], role);
      }
    }
  });

  const request = (method: string, path: string, who: UserRow, body?: unknown) =>
    ctx.app.request(path, {
      method,
      headers: ctx.as(who.email),
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  const card = (deck: DeckRow, opts: Parameters<typeof createItem>[2] = {}) =>
    createItem(ctx.t.db, deck, {
      card: { type: 'text', title: 'A card', body: 'body', payload: {} },
      createdBy: users.owner.id,
      ...opts,
    });

  const react = (method: 'PUT' | 'DELETE', id: string, kind: Kind, who: UserRow) =>
    request(method, `/items/${id}/reactions/${kind}`, who);

  const state = async (res: Response) => {
    expect(res.status).toBe(200);
    return json(res);
  };

  const get = async (id: string, who: UserRow) => {
    const res = await request('GET', `/items/${id}`, who);
    expect(res.status).toBe(200);
    return json(res);
  };

  const rows = (itemId: string) =>
    ctx.t.db.select().from(itemReactions).where(eq(itemReactions.itemId, itemId));

  const problem = async (res: Response) => {
    const { requestId: _r, instance: _i, ...body } = await json(res);
    return { status: res.status, body };
  };

  describe.each(DECKS)('in a %s deck', (deckKind) => {
    it.each(ROLES)('%s adds and removes each kind independently (FR-001)', async (role) => {
      const item = await card(decks[deckKind]);
      const who = users[role];
      const on = { count: 1, mine: true };

      expect(await state(await react('PUT', item.id, 'like', who))).toEqual(on);
      expect((await get(item.id, who)).reactions).toEqual({ like: on, useful: ZERO });
      expect(await state(await react('PUT', item.id, 'useful', who))).toEqual(on);
      expect((await get(item.id, who)).reactions).toEqual({ like: on, useful: on });
      expect(await state(await react('DELETE', item.id, 'like', who))).toEqual(ZERO);
      expect((await get(item.id, who)).reactions).toEqual({ like: ZERO, useful: on });
      expect(await state(await react('DELETE', item.id, 'useful', who))).toEqual(ZERO);
      expect(await rows(item.id)).toEqual([]);
    });
  });

  it('a repeated add or remove answers 200 and changes nothing (FR-002)', async () => {
    const item = await card(decks.shared);
    const on = { count: 1, mine: true };
    expect(await state(await react('PUT', item.id, 'like', users.reader))).toEqual(on);
    const [first] = await rows(item.id);
    expect(await state(await react('PUT', item.id, 'like', users.reader))).toEqual(on);
    expect(await rows(item.id)).toEqual([first]);
    expect(await state(await react('DELETE', item.id, 'like', users.reader))).toEqual(ZERO);
    expect(await state(await react('DELETE', item.id, 'like', users.reader))).toEqual(ZERO);
    expect(await rows(item.id)).toEqual([]);
  });

  it('two simultaneous adds by one member count once (SC-002)', async () => {
    const item = await card(decks.shared);
    const both = await Promise.all([
      react('PUT', item.id, 'like', users.reader),
      react('PUT', item.id, 'like', users.reader),
    ]);
    for (const res of both) expect(await state(res)).toEqual({ count: 1, mine: true });
    expect(await rows(item.id)).toHaveLength(1);
  });

  it('two members at once count twice (SC-002)', async () => {
    const item = await card(decks.shared);
    const both = await Promise.all([
      react('PUT', item.id, 'like', users.reader),
      react('PUT', item.id, 'like', users.editor),
    ]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect((await get(item.id, users.reader)).reactions.like).toEqual({ count: 2, mine: true });
    expect(await rows(item.id)).toHaveLength(2);
  });

  it("removing never touches another member's reaction (FR-003)", async () => {
    const item = await card(decks.shared);
    await state(await react('PUT', item.id, 'like', users.editor));
    expect(await state(await react('DELETE', item.id, 'like', users.reader))).toEqual({
      count: 1,
      mine: false,
    });
    await state(await react('PUT', item.id, 'like', users.reader));
    await state(await react('DELETE', item.id, 'like', users.reader));
    expect((await rows(item.id)).map((r) => r.userId)).toEqual([users.editor.id]);
  });

  describe('the same 404 as an unknown card (FR-004)', () => {
    /** PUT writes nothing, DELETE removes nothing, both answer as GET of an unknown card. */
    async function expectHidden(itemId: string, who: UserRow, seed = true) {
      // Positive control: a missing route must not pass as a 404.
      const eligible = await card(decks.shared);
      await state(await react('PUT', eligible.id, 'like', users.owner));
      const unknown = await problem(
        await request('GET', `/items/${crypto.randomUUID()}`, users.owner),
      );
      expect(unknown.status).toBe(404);

      expect(await problem(await react('PUT', itemId, 'like', who))).toEqual(unknown);
      if (!seed) return;
      expect(await rows(itemId)).toEqual([]);
      await ctx.t.db.insert(itemReactions).values({ itemId, userId: who.id, kind: 'like' });
      expect(await problem(await react('DELETE', itemId, 'like', who))).toEqual(unknown);
      expect(await rows(itemId)).toHaveLength(1);
    }

    it('unknown card', async () => {
      const id = crypto.randomUUID();
      await expectHidden(id, users.owner, false);
      const res = await react('DELETE', id, 'like', users.owner);
      expect((await problem(res)).body.type).toBe('/problems/not-found');
    });

    it('non-member, also on a public deck', async () => {
      await expectHidden((await card(decks.shared)).id, users.outsider);
      const open = await createDeck(ctx.t.db, users.owner, { kind: 'communal', isPublic: true });
      const category = await createCategory(ctx.t.db, open, { visibility: 'public' });
      const item = await card(open, { categoryIds: [category.id] });
      await expectHidden(item.id, users.outsider);
    });

    it('hidden category', async () => {
      const category = await createCategory(ctx.t.db, decks.shared, { visibility: 'private' });
      const item = await card(decks.shared, { categoryIds: [category.id] });
      await expectHidden(item.id, users.reader);
    });

    it('personal deck', async () => {
      const user = await createAccountUser(ctx.t.db);
      await ctx.sessionFor(user);
      const personal = await createDeck(ctx.t.db, user, { isDefault: true });
      const item = await card(personal, { createdBy: user.id });
      await expectHidden(item.id, user);
    });

    it('proposed card', async () => {
      const item = await card(decks.shared, { status: 'proposed' });
      await expectHidden(item.id, users.owner);
    });

    it.each([
      ['archived', 'POST', '/archive'],
      ['deleted', 'DELETE', ''],
    ])('%s card', async (_name, method, suffix) => {
      const item = await card(decks.shared);
      const res = await request(method, `/items/${item.id}${suffix}`, users.owner);
      expect(res.ok).toBe(true);
      await expectHidden(item.id, users.owner);
    });

    it('unrevealed reminder, even for its creator', async () => {
      const res = await request('POST', `/decks/${decks.shared.id}/items`, users.owner, {
        type: 'reminder',
        title: 'Later',
        payload: {
          deadline: new Date(Date.now() + 10 * 86_400_000).toISOString(),
          showBefore: { amount: 2, unit: 'hours' },
          dismiss: { mode: 'writers', userIds: [] },
          timeZone: 'Europe/London',
        },
      });
      expect(res.status).toBe(201);
      await expectHidden((await json(res)).id, users.owner);
    });
  });

  describe('custom domains (D599)', () => {
    async function setup() {
      const user = await createAccountUser(ctx.t.db);
      await ctx.sessionFor(user);
      const deck = await createDeck(ctx.t.db, user);
      const other = await createDeck(ctx.t.db, user);
      const [domain] = await ctx.t.db
        .insert(deckDomains)
        .values({ deckId: deck.id, hostname: HOST, status: 'active', providerId: 'p-react' })
        .returning();
      const { token } = await openSession(ctx.t.db, user, { kind: 'cookie', domainId: domain!.id });
      const scoped = (method: string, path: string) =>
        ctx.app.request(path, {
          method,
          headers: {
            host: HOST,
            Origin: `http://${HOST}`,
            Cookie: `__Host-gobbit_session=${token}`,
          },
        });
      const own = await card(deck, { createdBy: user.id });
      const elsewhere = await card(other, { createdBy: user.id });
      return { user, scoped, own, elsewhere };
    }

    let memo: ReturnType<typeof setup> | undefined;
    const world = () => (memo ??= setup());

    it("a deck-domain session reacts on its own deck's card", async () => {
      const { scoped, own } = await world();
      const path = `/items/${own.id}/reactions/like`;
      expect(await state(await scoped('PUT', path))).toEqual({ count: 1, mine: true });
      expect(await state(await scoped('DELETE', path))).toEqual(ZERO);
    });

    it('a deck-domain session gets 404 on a card of another deck', async () => {
      const { scoped, own, elsewhere } = await world();
      await state(await scoped('PUT', `/items/${own.id}/reactions/useful`));
      const unknown = await problem(await scoped('GET', `/items/${crypto.randomUUID()}`));
      expect(unknown.status).toBe(404);
      for (const method of ['PUT', 'DELETE']) {
        const res = await scoped(method, `/items/${elsewhere.id}/reactions/like`);
        expect(await problem(res)).toEqual(unknown);
      }
      expect(await rows(elsewhere.id)).toEqual([]);
    });

    it('a main-domain session gets 404 on a card of a deck with an active domain', async () => {
      const { user, own, elsewhere } = await world();
      await state(await react('PUT', elsewhere.id, 'like', user));
      const unknown = await problem(await request('GET', `/items/${crypto.randomUUID()}`, user));
      // The world is shared, so `own` may already hold rows from the tests above.
      const before = await rows(own.id);
      for (const method of ['PUT', 'DELETE'] as const) {
        expect(await problem(await react(method, own.id, 'like', user))).toEqual(unknown);
        expect(await rows(own.id)).toEqual(before);
      }
    });
  });

  it('answers 400 for a bad kind or id and records no decision; 401 signed out', async () => {
    const item = await card(decks.shared);
    capture.lines.length = 0;
    await state(await react('PUT', item.id, 'like', users.reader));
    await capture.flush();
    expect(capture.lines.some((l) => l.event === 'reaction.set')).toBe(true);

    capture.lines.length = 0;
    for (const method of ['PUT', 'DELETE']) {
      for (const path of [`/items/${item.id}/reactions/love`, '/items/nope/reactions/like']) {
        expect((await request(method, path, users.reader)).status, `${method} ${path}`).toBe(400);
      }
      const anon = await ctx.app.request(`/items/${item.id}/reactions/like`, {
        method,
        headers: ctx.anon(),
      });
      expect(anon.status).toBe(401);
    }
    await capture.flush();
    expect(capture.lines.filter((l) => l.event === 'reaction.set')).toEqual([]);
  });

  it('leaves the card, orders, events, notifications and export alone (FR-012)', async () => {
    const user = await createAccountUser(ctx.t.db);
    await ctx.sessionFor(user);
    const deck = await createDeck(ctx.t.db, user);
    const cards: string[] = [];
    for (let i = 0; i < 3; i++) {
      const item = await card(deck, {
        createdBy: user.id,
        card: { type: 'text', title: `Kettle ${i}`, body: 'kettle', payload: {} },
      });
      cards.push(item.id);
    }

    const snapshot = async (target: string) => {
      const list = await json(await request('GET', `/decks/${deck.id}/items`, user));
      const found = await json(await request('GET', `/decks/${deck.id}/search?q=kettle`, user));
      const exported = await json(await request('GET', '/me/export', user));
      const { reactions: _, ...item } = await get(target, user);
      const [row] = await ctx.t.db.select().from(items).where(eq(items.id, target));
      return {
        item,
        updatedAt: row!.updatedAt,
        list: list.data.map((i: { id: string }) => i.id) as string[],
        search: found.data.map((h: { item: { id: string } }) => h.item.id) as string[],
        export: exported.decks,
        events: await ctx.t.db.select().from(itemEvents),
        notifications: await ctx.t.db.select().from(notificationDeliveries),
        mail: ctx.mailer.sent.length,
      };
    };

    const listed = await json(await request('GET', `/decks/${deck.id}/items`, user));
    const target = listed.data.at(-1).id as string;
    const before = await snapshot(target);
    expect(before.search).toHaveLength(cards.length);
    expect(JSON.stringify(before.export)).toContain('Kettle 0');

    for (const kind of KINDS) await state(await react('PUT', target, kind, user));
    expect(await snapshot(target)).toEqual(before);
  });

  it('keeps reactions through edit, archive and delete (FR-013)', async () => {
    const item = await card(decks.shared);
    await state(await react('PUT', item.id, 'like', users.owner));
    await state(await react('PUT', item.id, 'like', users.reader));
    await state(await react('PUT', item.id, 'useful', users.reader));
    const expected = { like: { count: 2, mine: true }, useful: { count: 1, mine: false } };
    const lifecycle = async (method: string, suffix: string, body?: unknown) => {
      const res = await request(method, `/items/${item.id}${suffix}`, users.owner, body);
      expect(res.ok, `${method} ${suffix}`).toBe(true);
    };
    const check = async () => expect((await get(item.id, users.owner)).reactions).toEqual(expected);

    await check();
    await lifecycle('PATCH', '', { title: 'Edited' });
    await check();
    await lifecycle('POST', '/archive');
    expect(await get(item.id, users.owner)).not.toHaveProperty('reactions');
    await lifecycle('POST', '/restore');
    await check();
    await lifecycle('DELETE', '');
    await lifecycle('POST', '/undelete');
    await check();
    expect(await rows(item.id)).toHaveLength(3);
  });

  /** T021: what the reading surfaces answer. */
  describe('reading', () => {
    const fresh = async (
      opts: Parameters<typeof createDeck>[2] = {},
      who: Parameters<typeof createAccountUser>[1][] = [{}, {}, {}],
    ) => {
      const members: UserRow[] = [];
      for (const profile of who) {
        const user = await createAccountUser(ctx.t.db, profile);
        await ctx.sessionFor(user);
        members.push(user);
      }
      const [owner, ...others] = members as [UserRow, ...UserRow[]];
      const deck = await createDeck(ctx.t.db, owner, { kind: 'shared', ...opts });
      for (const user of others) await addMember(ctx.t.db, deck, user, 'reader');
      return { deck, owner, others };
    };

    const kettle = (deck: DeckRow, owner: UserRow, opts: Parameters<typeof createItem>[2] = {}) =>
      card(deck, {
        createdBy: owner.id,
        card: { type: 'text', title: 'Kettle', body: 'kettle', payload: {} },
        ...opts,
      });

    /** The card, list and search answers of `deck` for `who`. */
    const answers = async (deck: DeckRow, itemId: string, who: UserRow) => {
      const list = await state(await request('GET', `/decks/${deck.id}/items`, who));
      const found = await state(await request('GET', `/decks/${deck.id}/search?q=kettle`, who));
      return {
        card: await get(itemId, who),
        list: list.data.find((i: { id: string }) => i.id === itemId),
        search: found.data.find((h: { item: { id: string } }) => h.item.id === itemId).item,
      };
    };

    const expectReactions = async (
      deck: DeckRow,
      itemId: string,
      who: UserRow,
      expected: unknown,
    ) => {
      for (const [surface, item] of Object.entries(await answers(deck, itemId, who))) {
        expect(item.reactions, surface).toEqual(expected);
      }
    };

    it('card, list and search carry totals and the own flag of each member (FR-006)', async () => {
      const { deck, owner, others } = await fresh();
      const [first, second] = others as [UserRow, UserRow];
      const item = await kettle(deck, owner);
      await state(await react('PUT', item.id, 'like', first));
      await state(await react('PUT', item.id, 'like', second));
      await state(await react('PUT', item.id, 'useful', second));

      const totals = (like: boolean, useful: boolean) => ({
        like: { count: 2, mine: like },
        useful: { count: 1, mine: useful },
      });
      await expectReactions(deck, item.id, first, totals(true, false));
      await expectReactions(deck, item.id, second, totals(true, true));
      await expectReactions(deck, item.id, owner, totals(false, false));
    });

    it('no answer names who reacted, for a reader or an owner (FR-008)', async () => {
      const { deck, owner, others } = await fresh({}, [
        {},
        {},
        { username: 'quillfeather', firstName: 'Zebedee', lastName: 'Quorn' },
        { username: 'marrowgate', firstName: 'Ottoline', lastName: 'Vexley' },
      ]);
      const [reader, ...reactors] = others as [UserRow, UserRow, UserRow];
      const item = await kettle(deck, owner);
      const puts: unknown[] = [];
      for (const who of reactors) {
        for (const kind of KINDS) puts.push(await state(await react('PUT', item.id, kind, who)));
      }
      const secrets = reactors.flatMap((u) => [
        u.id,
        u.email,
        u.username!,
        u.firstName!,
        u.lastName!,
      ]);

      for (const viewer of [reader, owner]) {
        const seen = await answers(deck, item.id, viewer);
        expect(seen.card.reactions.like.count).toBe(2);
        const own = await state(await react('PUT', item.id, 'like', viewer));
        await state(await react('DELETE', item.id, 'like', viewer));
        const text = JSON.stringify([seen, own]);
        for (const secret of secrets) expect(text).not.toContain(secret);
      }
      for (const answer of puts) expect(Object.keys(answer as object)).toEqual(['count', 'mine']);
    });

    it('public answers, pages, previews and share pages hold no reactions (FR-009, SC-003)', async () => {
      const open = await fresh({ kind: 'communal', isPublic: true });
      const category = await createCategory(ctx.t.db, open.deck, { visibility: 'public' });
      const item = await kettle(open.deck, open.owner, { categoryIds: [category.id] });
      const closed = await fresh();
      const hidden = await kettle(closed.deck, closed.owner);
      const slug = open.deck.slug;

      const json_ = [
        `/public/${slug}/items`,
        `/public/${slug}/items/${item.id}`,
        `/public/${slug}/search?q=kettle`,
      ];
      const html = [
        `/p/${slug}`,
        `/p/${slug}/c/${category.slug}`,
        `/p/${slug}/i/${item.id}`,
        `/p/${slug}/search?q=kettle`,
        `/s/${hidden.id}`,
      ];
      const read = async (path: string) => {
        const res = await ctx.app.request(path, { headers: ctx.anon() });
        expect(res.status, path).toBe(200);
        return res.text();
      };
      const readAll = async () => {
        const out: Record<string, string> = {};
        for (const path of [...json_, ...html]) out[path] = await read(path);
        return out;
      };

      const before = await readAll();
      for (const { owner, others, id } of [
        { ...open, id: item.id },
        { ...closed, id: hidden.id },
      ]) {
        for (const who of [owner, ...others]) {
          for (const kind of KINDS) await state(await react('PUT', id, kind, who));
        }
      }
      expect((await get(item.id, open.owner)).reactions.like.count).toBe(3);

      const after = await readAll();
      // Identical to the unreacted answer, so no total can be hiding in it.
      expect(after).toEqual(before);
      for (const path of [...json_, ...html.slice(0, -1)]) expect(after[path]).toContain('Kettle');
      expect(after[`/s/${hidden.id}`]).toContain('og:title');
      for (const path of json_) expect(after[path]).not.toContain('"reactions"');
      for (const path of html) {
        expect(after[path], path).not.toMatch(/reaction|>\s*(Like|Useful)\b/i);
      }

      const share = await ctx.app.request(`/s/${item.id}`, { headers: ctx.anon() });
      expect(share.status).toBe(302);
    });

    it('totals survive removal of a member, whose flags return on rejoining (FR-014)', async () => {
      const { deck, owner, others } = await fresh();
      const [leaver, stayer] = others as [UserRow, UserRow];
      const item = await kettle(deck, owner);
      for (const kind of KINDS) await state(await react('PUT', item.id, kind, leaver));

      const removed = await request('DELETE', `/decks/${deck.id}/members/${leaver.id}`, owner);
      expect(removed.status).toBe(204);
      expect((await request('GET', `/items/${item.id}`, leaver)).status).toBe(404);
      const one = { count: 1, mine: false };
      await expectReactions(deck, item.id, stayer, { like: one, useful: one });
      await expectReactions(deck, item.id, owner, { like: one, useful: one });

      await addMember(ctx.t.db, deck, leaver, 'reader');
      const mine = { count: 1, mine: true };
      await expectReactions(deck, item.id, leaver, { like: mine, useful: mine });
    });
  });
});
