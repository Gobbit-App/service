import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import {
  authenticatorApps,
  favorites,
  ingestJobs,
  memberships,
  notificationDeliveries,
  pushSubscriptions,
  type CategoryRow,
  type DeckRow,
  type UserRow,
} from '@gobbit/db';
import {
  addMember,
  createAccountUser,
  createCategory,
  createDeck,
  createItem,
  defaultCategory,
} from '@gobbit/db/test';
import type { PushMessage } from '@gobbit/shared';
import { createFakeAsker } from '../src/ai/fake-asker';
import { buildNotifyService } from '../src/push/push-wiring';
import type { PushSender, PushTarget } from '../src/push/push-sender';
import { captureLogger, expectDecision } from './capture-logger';
import { json, setupApiTest } from './helpers';

const DAY_MS = 86_400_000;

function fakePush() {
  const sent: Array<{ target: PushTarget; message: PushMessage }> = [];
  const sender: PushSender = {
    async send(target, message) {
      sent.push({ target, message });
      return { kind: 'sent' };
    },
  };
  return { sender, sent };
}

/** 072 US3 (D718, D721): without a second step a maintainer or owner acts as an editor. */
describe('second step: the role in force', () => {
  const push = fakePush();
  const capture = captureLogger();
  const asker = createFakeAsker((input) => ({
    answer: 'Found.',
    citedItemIds: input.cards.map((c) => c.id),
    grounded: true,
  }));
  const ctx = setupApiTest({
    push: push.sender,
    logger: capture.logger,
    search: { embedder: null, asker },
  });
  let keeper: UserRow;

  beforeAll(async () => {
    keeper = await withMethod();
  });

  beforeEach(() => {
    capture.lines.length = 0;
    push.sent.length = 0;
    ctx.mailer.sent.length = 0;
  });

  const addMethod = (user: UserRow) =>
    ctx.t.db
      .insert(authenticatorApps)
      .values({ userId: user.id, keySealed: 'sealed', confirmedAt: ctx.clock.now(), lastStep: 1 });

  /** Sets the second step up: a method, and sessions that have passed it. */
  async function setUp(user: UserRow): Promise<void> {
    await addMethod(user);
    await ctx.sessionFor(user);
  }

  /** Takes the method away; the new sessions have not passed, so the person is lowered. */
  async function lower(user: UserRow): Promise<void> {
    await ctx.t.db.delete(authenticatorApps).where(eq(authenticatorApps.userId, user.id));
    await ctx.sessionFor(user, { secondStepAt: null });
  }

  /** No method, and sessions that have not passed. */
  async function lowered(): Promise<UserRow> {
    const user = await createAccountUser(ctx.t.db);
    await ctx.sessionFor(user, { secondStepAt: null });
    return user;
  }

  async function withMethod(): Promise<UserRow> {
    const user = await createAccountUser(ctx.t.db);
    await setUp(user);
    return user;
  }

  const send = (user: UserRow, method: string, path: string, body?: unknown) =>
    ctx.app.request(path, {
      method,
      headers: ctx.as(user.email),
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  async function read(user: UserRow, path: string) {
    const res = await send(user, 'GET', path);
    expect(res.status).toBe(200);
    return json(res);
  }

  interface Fixture {
    deck: DeckRow;
    secret: CategoryRow;
    open: CategoryRow;
  }

  async function deckOf(owner: UserRow, ...members: Array<[UserRow, 'maintainer' | 'editor']>) {
    const deck = await createDeck(ctx.t.db, owner, { kind: 'communal' });
    for (const [user, role] of members) await addMember(ctx.t.db, deck, user, role);
    const secret = await createCategory(ctx.t.db, deck, { visibility: 'private' });
    return { deck, secret, open: await defaultCategory(ctx.t.db, deck) };
  }

  const textCard = (deck: DeckRow, category: CategoryRow, title: string, by: UserRow) =>
    createItem(ctx.t.db, deck, {
      card: { type: 'text', title, body: title, payload: {} },
      categoryIds: [category.id],
      createdBy: by.id,
    });

  async function createCard(
    by: UserRow,
    deck: DeckRow,
    category: CategoryRow,
    card: { type: string; title: string; payload: object },
  ): Promise<string> {
    const res = await send(by, 'POST', `/decks/${deck.slug}/items`, {
      ...card,
      categoryIds: [category.id],
    });
    expect(res.status).toBe(201);
    return (await json(res)).id;
  }

  async function reminder(
    by: UserRow,
    deck: DeckRow,
    category: CategoryRow,
    title: string,
    dismiss: { mode: 'writers' | 'people'; userIds?: string[] } = { mode: 'writers' },
  ): Promise<string> {
    return createCard(by, deck, category, {
      type: 'reminder',
      title,
      payload: {
        deadline: new Date(Date.now() + DAY_MS).toISOString(),
        showBefore: { amount: 1, unit: 'hours' },
        dismiss: { userIds: [], ...dismiss },
        timeZone: 'Europe/London',
      },
    });
  }

  /** `daysBefore` 7 opens the notify window at once; 1 leaves a pending notice to plan. */
  function event(by: UserRow, deck: DeckRow, category: CategoryRow, title: string, daysBefore = 1) {
    const start = new Date(Date.now() + 3 * DAY_MS);
    start.setUTCSeconds(0, 0);
    return createCard(by, deck, category, {
      type: 'event',
      title,
      payload: {
        allDay: false,
        start: start.toISOString(),
        timeZone: 'UTC',
        notify: {
          before: [{ amount: daysBefore, unit: 'days' }],
          audience: { mode: 'everyone', userIds: [] },
        },
      },
    });
  }

  async function makeDue(itemId: string): Promise<void> {
    await ctx.t.db.execute(sql`
      with d as (select now() - interval '5 minutes' as at)
      update items
         set payload = jsonb_set(payload, '{deadline}', to_jsonb(to_char((select at from d) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')))
       where id = ${itemId}
    `);
    await ctx.t.db.execute(sql`
      update reminders set deadline = date_trunc('milliseconds', now() - interval '5 minutes')
       where item_id = ${itemId}
    `);
  }

  async function makeNoticeDue(itemId: string): Promise<void> {
    await ctx.t.db.execute(sql`
      update event_notices set fire_at = date_trunc('milliseconds', now() - interval '2 minutes')
       where item_id = ${itemId} and state = 'pending'
    `);
  }

  const notify = () =>
    buildNotifyService({
      db: ctx.t.db,
      env: ctx.env,
      mailer: ctx.mailer,
      push: push.sender,
      logger: capture.logger,
    });

  const mailed = (title: string) =>
    ctx.mailer.sent
      .filter((m) => m.subject === `Reminder: ${title}`)
      .map((m) => m.to)
      .sort();

  const pushed = (title: string) =>
    push.sent
      .filter((s) => s.message.title === title)
      .map((s) => s.target.endpoint)
      .sort();

  const deliveriesOf = (itemId: string, user: UserRow) =>
    ctx.t.db
      .select()
      .from(notificationDeliveries)
      .where(
        and(eq(notificationDeliveries.itemId, itemId), eq(notificationDeliveries.userId, user.id)),
      );

  /** The `skipped / ineligible` records about one card, by person. */
  async function ineligible(event: string, itemId: string): Promise<string[]> {
    await capture.flush();
    return capture.lines
      .filter(
        (l) =>
          l.event === event &&
          l.outcome === 'skipped' &&
          l.reason === 'ineligible' &&
          l.itemId === itemId,
      )
      .map((l) => String(l.userId));
  }

  async function subscribe(user: UserRow, endpoint: string): Promise<void> {
    await ctx.t.db.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, user.id));
    const res = await send(user, 'POST', '/me/push-subscriptions', {
      endpoint,
      keys: { p256dh: 'BPk', auth: 'auth' },
    });
    expect(res.status).toBe(204);
  }

  const pendingText = async (user: UserRow) => JSON.stringify(await read(user, '/me/pending'));

  describe('reading', () => {
    let user: UserRow;
    let f: Fixture;
    let privateId: string;
    let openId: string;

    beforeAll(async () => {
      user = await lowered();
      f = await deckOf(keeper, [user, 'maintainer']);
      privateId = (await textCard(f.deck, f.secret, 'Zyzzyva hidden plan', user)).id;
      openId = (await textCard(f.deck, f.open, 'Zyzzyva open plan', keeper)).id;
      await ctx.t.db.insert(favorites).values({ userId: user.id, itemId: privateId });
      await ctx.t.db.insert(favorites).values({ userId: user.id, itemId: openId });
    });

    /** Every read that would carry the private card's title. */
    async function reads() {
      const ask = await send(user, 'POST', `/decks/${f.deck.slug}/ask`, {
        question: 'zyzzyva plan',
      });
      expect(ask.status).toBe(200);
      return {
        deck: JSON.stringify(await read(user, `/decks/${f.deck.id}/items`)),
        search: JSON.stringify(await read(user, `/decks/${f.deck.id}/search?q=zyzzyva`)),
        ask: JSON.stringify(asker.calls.at(-1)?.cards),
        saved: JSON.stringify(await read(user, '/me/saved')),
        export: JSON.stringify(await read(user, '/me/export')),
      };
    }

    it('leaves private cards out of the deck, search, Ask, Saved and the export', async () => {
      for (const [name, body] of Object.entries(await reads())) {
        expect(body, name).toContain('Zyzzyva open plan');
        expect(body, name).not.toContain('Zyzzyva hidden plan');
      }
      expect((await send(user, 'GET', `/items/${privateId}`)).status).toBe(404);
    });

    it('gives them back after the setup', async () => {
      await setUp(user);
      for (const [name, body] of Object.entries(await reads())) {
        expect(body, name).toContain('Zyzzyva hidden plan');
      }
    });

    it('leaves private cards out of pending and coming up', async () => {
      const m = await lowered();
      const g = await deckOf(keeper, [m, 'maintainer']);
      for (const [category, name] of [
        [g.secret, 'hidden'],
        [g.open, 'open'],
      ] as const) {
        await makeDue(await reminder(keeper, g.deck, category, `Due ${name} quokka`));
        await event(keeper, g.deck, category, `Coming ${name} quokka`, 7);
      }

      const before = await pendingText(m);
      expect(before).toContain('Due open quokka');
      expect(before).toContain('Coming open quokka');
      expect(before).not.toContain('hidden quokka');

      await setUp(m);
      const after = await pendingText(m);
      expect(after).toContain('Due hidden quokka');
      expect(after).toContain('Coming hidden quokka');
    });

    it("hides another member's ingest job, which an editor may not see", async () => {
      const m = await lowered();
      const editor = await createAccountUser(ctx.t.db);
      const g = await deckOf(keeper, [m, 'maintainer'], [editor, 'editor']);
      const [job] = await ctx.t.db
        .insert(ingestJobs)
        .values({
          userId: editor.id,
          deckId: g.deck.id,
          channel: 'paste',
          raw: { text: 'Hidden note', images: [] },
        })
        .returning();

      expect((await send(m, 'GET', `/ingest/${job!.id}`)).status).toBe(404);
      await setUp(m);
      expect((await send(m, 'GET', `/ingest/${job!.id}`)).status).toBe(200);
    });

    it('leaves a personal deck alone', async () => {
      const m = await lowered();
      const personal = await createDeck(ctx.t.db, m, { isDefault: true });
      const secret = await createCategory(ctx.t.db, personal, { visibility: 'private' });
      const item = await textCard(personal, secret, 'My own quokka', m);

      const dto = await read(m, `/decks/${personal.id}`);
      expect(dto.role).toBe('owner');
      expect(dto).not.toHaveProperty('heldRole');
      expect((await send(m, 'GET', `/items/${item.id}`)).status).toBe(200);
    });
  });

  describe('the deck answer', () => {
    it('names heldRole only when lowered, and records it when the deck is opened', async () => {
      const m = await lowered();
      const editor = await lowered();
      const g = await deckOf(keeper, [m, 'maintainer'], [editor, 'editor']);

      const dto = await read(m, `/decks/${g.deck.id}`);
      expect(dto).toMatchObject({ role: 'editor', heldRole: 'maintainer' });
      await capture.flush();
      expect(
        expectDecision(capture.lines, 'auth.second_step_gate', {
          outcome: 'lowered',
          reason: 'not_set_up',
        }),
      ).toMatchObject({ userId: m.id, deckId: g.deck.id, heldRole: 'maintainer' });

      const listed = (await read(m, '/decks')).data.find((d: { id: string }) => d.id === g.deck.id);
      expect(listed).toMatchObject({ role: 'editor', heldRole: 'maintainer' });

      capture.lines.length = 0;
      const plain = await read(editor, `/decks/${g.deck.id}`);
      expect(plain.role).toBe('editor');
      expect(plain).not.toHaveProperty('heldRole');
      await setUp(m);
      const full = await read(m, `/decks/${g.deck.id}`);
      expect(full.role).toBe('maintainer');
      expect(full).not.toHaveProperty('heldRole');
      await capture.flush();
      expect(capture.lines.filter((l) => l.outcome === 'lowered')).toEqual([]);
    });

    it('answers a new deck with the role in force', async () => {
      const m = await lowered();
      const res = await send(m, 'POST', '/decks', { name: 'Allotment', kind: 'shared' });
      expect(res.status).toBe(201);
      expect(await json(res)).toMatchObject({ role: 'editor', heldRole: 'owner' });
    });
  });

  describe('actions an editor may not take', () => {
    /** Each is refused after a weaker `authorize`, so the answer needs its own check. */
    const actions: Array<
      [string, (user: UserRow, f: Fixture, card: string) => Promise<Response> | Response]
    > = [
      ['lists proposals', (u, f) => send(u, 'GET', `/decks/${f.deck.id}/items?status=proposed`)],
      ['lists deleted cards', (u, f) => send(u, 'GET', `/decks/${f.deck.id}/items?status=deleted`)],
      [
        'lists cards to check',
        (u, f) => send(u, 'GET', `/decks/${f.deck.id}/items?status=published&flag=to-check`),
      ],
      [
        'creates a survey',
        (u, f) =>
          send(u, 'POST', `/decks/${f.deck.id}/items`, {
            type: 'survey',
            title: 'Bean or pea?',
            payload: {
              answers: ['Bean', 'Pea'],
              multi: false,
              allowOther: false,
              deadline: new Date(Date.now() + 3 * DAY_MS).toISOString(),
              noDeadline: false,
              resultsOpen: false,
              anonymous: true,
              showToVisitors: false,
            },
            categoryIds: [f.open.id],
          }),
      ],
      [
        'creates a private category',
        (u, f) =>
          send(u, 'POST', `/decks/${f.deck.id}/categories`, {
            name: 'Cellar',
            visibility: 'private',
          }),
      ],
      ['deletes a card', (u, _f, card) => send(u, 'DELETE', `/items/${card}`)],
      ['undeletes a card', (u, _f, card) => send(u, 'POST', `/items/${card}/undelete`)],
    ];

    it.each(actions)('%s: not_set_up when lowered, forbidden for an editor', async (_n, act) => {
      const m = await lowered();
      const editor = await createAccountUser(ctx.t.db);
      const f = await deckOf(keeper, [m, 'maintainer'], [editor, 'editor']);
      const card = (await textCard(f.deck, f.open, 'Wombat', keeper)).id;

      const mine = await act(m, f, card);
      expect(mine.status).toBe(403);
      expect(await json(mine)).toMatchObject({
        type: '/problems/second-step-required',
        reason: 'not_set_up',
      });

      await ctx.sessionFor(editor);
      const theirs = await act(editor, f, card);
      expect(theirs.status).toBe(403);
      expect((await json(theirs)).type).toBe('/problems/forbidden');
    });
  });

  describe('roles are still given and kept', () => {
    const storedRole = async (deck: DeckRow, user: UserRow) =>
      (
        await ctx.t.db
          .select({ role: memberships.role })
          .from(memberships)
          .where(and(eq(memberships.deckId, deck.id), eq(memberships.userId, user.id)))
      )[0]?.role;

    const linkFrom = async (inviter: UserRow, deck: DeckRow): Promise<string> => {
      const res = await send(inviter, 'POST', `/decks/${deck.id}/invite-links`, {
        name: 'Neighbours',
        role: 'maintainer',
      });
      expect(res.status).toBe(201);
      return new URL((await json(res)).url).searchParams.get('t')!;
    };

    const accept = (user: UserRow, token: string) =>
      send(user, 'POST', '/invite-links/accept', { token });

    it('promotes a person without a method', async () => {
      const m = await lowered();
      const g = await deckOf(keeper, [m, 'editor']);
      const res = await send(keeper, 'PATCH', `/decks/${g.deck.id}/members/${m.id}`, {
        role: 'maintainer',
      });
      expect(res.ok).toBe(true);
      expect(await storedRole(g.deck, m)).toBe('maintainer');
      expect(await read(m, `/decks/${g.deck.id}`)).toMatchObject({
        role: 'editor',
        heldRole: 'maintainer',
      });
    });

    it('lets a person without a method use a link invite', async () => {
      const g = await deckOf(keeper);
      const joiner = await lowered();
      const res = await accept(joiner, await linkFrom(keeper, g.deck));
      expect(res.ok).toBe(true);
      expect(await storedRole(g.deck, joiner)).toBe('maintainer');
    });

    it('keeps an invite that a now lowered owner made earlier', async () => {
      const owner = await withMethod();
      const g = await deckOf(owner);
      const token = await linkFrom(owner, g.deck);
      await lower(owner);
      const joiner = await lowered();

      expect((await accept(joiner, token)).ok).toBe(true);
      expect(await storedRole(g.deck, joiner)).toBe('maintainer');
    });

    it('hands a deck to someone without a method', async () => {
      const heir = await lowered();
      const g = await deckOf(keeper, [heir, 'maintainer']);
      const res = await send(keeper, 'PUT', `/decks/${g.deck.id}/owner`, { userId: heir.id });
      expect(res.status).toBe(204);
      expect(await read(heir, `/decks/${g.deck.id}`)).toMatchObject({
        role: 'editor',
        heldRole: 'owner',
      });
    });

    it('refuses a hand-over by a lowered owner', async () => {
      const owner = await lowered();
      const heir = await withMethod();
      const g = await deckOf(owner, [heir, 'maintainer']);
      const res = await send(owner, 'PUT', `/decks/${g.deck.id}/owner`, { userId: heir.id });
      expect(res.status).toBe(403);
      expect(await json(res)).toMatchObject({
        type: expect.stringMatching(/second-step-required$/),
        reason: 'not_set_up',
      });
    });
  });

  describe('notices', () => {
    it('sends a lowered maintainer no reminder about a private card, and records it once', async () => {
      const m = await lowered();
      const g = await deckOf(keeper, [m, 'maintainer']);
      const byWriters = await reminder(keeper, g.deck, g.secret, 'Numbat private writers');
      const byName = await reminder(keeper, g.deck, g.secret, 'Numbat private picked', {
        mode: 'people',
        userIds: [m.id],
      });
      const open = await reminder(keeper, g.deck, g.open, 'Numbat open');
      for (const id of [byWriters, byName, open]) await makeDue(id);

      await notify().tick('job-role-1');
      await notify().tick('job-role-2');

      expect(mailed('Numbat private writers')).toEqual([keeper.email]);
      expect(mailed('Numbat private picked')).toEqual([keeper.email]);
      expect(mailed('Numbat open')).toEqual([keeper.email, m.email].sort());
      expect(await ineligible('reminder.notify', byWriters)).toEqual([m.id]);
      expect(await ineligible('reminder.notify', byName)).toEqual([m.id]);
      expect(await ineligible('reminder.notify', open)).toEqual([]);
    });

    it('drops a reminder planned before the maintainer was lowered', async () => {
      const m = await withMethod();
      const g = await deckOf(keeper, [m, 'maintainer']);
      const secret = await reminder(keeper, g.deck, g.secret, 'Bilby private');
      const open = await reminder(keeper, g.deck, g.open, 'Bilby open');
      for (const id of [secret, open]) await makeDue(id);

      await notify().plan('job-role-3');
      await lower(m);
      await notify().deliver('job-role-3');

      expect(mailed('Bilby private')).toEqual([keeper.email]);
      expect(mailed('Bilby open')).toEqual([keeper.email, m.email].sort());
      expect((await deliveriesOf(secret, m)).map((d) => `${d.status}:${d.lastError}`)).toEqual([
        'failed:stale',
      ]);
      expectDecision(capture.lines, 'reminder.notify', { outcome: 'dropped', reason: 'stale' });
    });

    it('sends a lowered maintainer no event notice about a private card, and records it once', async () => {
      const m = await lowered();
      const g = await deckOf(keeper, [m, 'maintainer']);
      await subscribe(m, 'https://fcm.googleapis.com/role-m1');
      const secret = await event(keeper, g.deck, g.secret, 'Dunnart private');
      const open = await event(keeper, g.deck, g.open, 'Dunnart open');
      for (const id of [secret, open]) await makeNoticeDue(id);

      await notify().tick('job-role-4');
      await notify().tick('job-role-5');

      expect(pushed('Dunnart private')).toEqual([]);
      expect(pushed('Dunnart open')).toEqual(['https://fcm.googleapis.com/role-m1']);
      expect(await ineligible('event.notice', secret)).toEqual([m.id]);
      expect(await ineligible('event.notice', open)).toEqual([]);
    });

    it('drops an event notice planned before the maintainer was lowered', async () => {
      const m = await withMethod();
      const g = await deckOf(keeper, [m, 'maintainer']);
      await subscribe(m, 'https://fcm.googleapis.com/role-m2');
      const secret = await event(keeper, g.deck, g.secret, 'Quoll private');
      await makeNoticeDue(secret);

      await notify().planEvents('job-role-6');
      await lower(m);
      await notify().deliver('job-role-6');

      expect(pushed('Quoll private')).toEqual([]);
      expect((await deliveriesOf(secret, m)).map((d) => `${d.status}:${d.lastError}`)).toEqual([
        'failed:stale',
      ]);
      await capture.flush();
      expectDecision(capture.lines, 'event.notice', { outcome: 'dropped', reason: 'stale' });
    });

    it('notifies nobody when every owner is lowered, never later, and keeps it pending', async () => {
      const owner = await withMethod();
      const editor = await createAccountUser(ctx.t.db);
      const g = await deckOf(owner, [editor, 'editor']);
      const id = await reminder(owner, g.deck, g.secret, 'Potoroo private');
      await makeDue(id);
      await lower(owner);

      await notify().tick('job-role-7');

      expect(mailed('Potoroo private')).toEqual([]);
      expect(await ineligible('reminder.notify', id)).toEqual([owner.id]);
      await setUp(owner);
      await notify().tick('job-role-8');
      expect(mailed('Potoroo private')).toEqual([]);
      expect(await pendingText(owner)).toContain('Potoroo private');
    });
  });
});
