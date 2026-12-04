import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { UserRow } from '@gobbit/db';
import { addMember, createAccountUser, createDeck, createItem } from '@gobbit/db/test';
import { captureLogger, expectDecision } from './capture-logger';
import { json, setupApiTest } from './helpers';

/** 057: the own-deck note on GET /decks/{id}. */
describe('own-deck note (057)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({ logger: capture.logger });

  beforeAll(async () => {
    await ctx.sessionFor(ctx.world.owner);
  });

  const q = async (sql: string, args: unknown[] = []) => (await ctx.t.pool.query(sql, args)).rows;

  /** A person who came through `door`, with an accepted membership on someone else's deck. */
  const invitee = async (door: string | null): Promise<UserRow> => {
    const user = await createAccountUser(ctx.t.db);
    await q('UPDATE users SET registered_via = $2 WHERE id = $1', [user.id, door]);
    await ctx.sessionFor(user);
    return user;
  };
  const joinDeck = async (user: UserRow) => {
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    await addMember(ctx.t.db, deck, user, 'reader', { invitedBy: ctx.world.owner.id });
    return deck;
  };
  const closeWelcome = (deckId: string, user: UserRow) =>
    ctx.app.request(`/decks/${deckId}/welcome`, { method: 'DELETE', headers: ctx.as(user.email) });
  const note = async (deckId: string, user: UserRow) => {
    const res = await ctx.app.request(`/decks/${deckId}`, { headers: ctx.as(user.email) });
    expect(res.status).toBe(200);
    return (await json(res)).ownDeckNote;
  };
  const dismissedAt = async (deckId: string, user: UserRow) =>
    (
      await q('SELECT welcome_dismissed_at FROM memberships WHERE deck_id = $1 AND user_id = $2', [
        deckId,
        user.id,
      ])
    )[0].welcome_dismissed_at as Date;

  describe('shown (FR-001, FR-002, D535)', () => {
    it.each(['deck_invite', 'link_invite', 'waitlist_invite'])(
      'after the welcome is closed, a %s person gets welcomeClosedAt',
      async (door) => {
        const user = await invitee(door);
        const deck = await joinDeck(user);
        expect(await note(deck.id, user)).toBeNull();

        expect((await closeWelcome(deck.id, user)).status).toBe(204);
        expect(await note(deck.id, user)).toEqual({
          welcomeClosedAt: (await dismissedAt(deck.id, user)).toISOString(),
        });
      },
    );

    it('a pre-053 membership (dismissed_at = accepted_at) also gets it', async () => {
      const user = await invitee('deck_invite');
      const deck = await joinDeck(user);
      await q('UPDATE memberships SET welcome_dismissed_at = accepted_at WHERE deck_id = $1', [
        deck.id,
      ]);
      expect(await note(deck.id, user)).toEqual({
        welcomeClosedAt: (await dismissedAt(deck.id, user)).toISOString(),
      });
    });

    it('while the welcome is still open it is null', async () => {
      const user = await invitee('link_invite');
      const deck = await joinDeck(user);
      expect(await note(deck.id, user)).toBeNull();
    });
  });

  describe('exclusions (FR-001, SC-004)', () => {
    /** Invited person on a joined deck with the welcome closed; returns what the note shows. */
    const closedNote = async (door: string | null, setup?: (user: UserRow) => Promise<void>) => {
      const user = await invitee(door);
      const deck = await joinDeck(user);
      await setup?.(user);
      await closeWelcome(deck.id, user);
      return note(deck.id, user);
    };
    const ownDefault = (user: UserRow) => createDeck(ctx.t.db, user, { isDefault: true });

    it.each(['open_sign_in', null])('registered_via %s gets none', async (door) => {
      expect(await closedNote(door)).toBeNull();
    });

    it.each(['published', 'proposed', 'archived'] as const)(
      'a %s card in the default deck turns it off',
      async (status) => {
        const note = await closedNote('deck_invite', async (user) => {
          await createItem(ctx.t.db, await ownDefault(user), { status });
        });
        expect(note).toBeNull();
      },
    );

    it('a soft-deleted default-deck card does not count', async () => {
      const result = await closedNote('deck_invite', async (user) => {
        const item = await createItem(ctx.t.db, await ownDefault(user));
        await q('UPDATE items SET deleted_at = now() WHERE id = $1', [item.id]);
      });
      expect(result).not.toBeNull();
    });

    it('owning a live shared deck turns it off', async () => {
      const result = await closedNote('link_invite', async (user) => {
        await createDeck(ctx.t.db, user, { kind: 'shared' });
      });
      expect(result).toBeNull();
    });

    it('the deck owner gets none, even from an invite door', async () => {
      await q('UPDATE users SET registered_via = $2 WHERE id = $1', [
        ctx.world.owner.id,
        'deck_invite',
      ]);
      const deck = await createDeck(ctx.t.db, ctx.world.owner);
      expect(await note(deck.id, ctx.world.owner)).toBeNull();
    });

    it('GET of the person own personal deck gets none', async () => {
      const user = await invitee('deck_invite');
      await joinDeck(user);
      const mine = await ownDefault(user);
      expect(await note(mine.id, user)).toBeNull();
    });

    it('a removed membership gets none', async () => {
      const user = await invitee('deck_invite');
      const deck = await joinDeck(user);
      await closeWelcome(deck.id, user);
      expect(await note(deck.id, user)).not.toBeNull();
      await q('UPDATE memberships SET deleted_at = now() WHERE deck_id = $1', [deck.id]);
      const res = await ctx.app.request(`/decks/${deck.id}`, { headers: ctx.as(user.email) });
      expect(res.status).not.toBe(200);
    });
  });

  describe('registration that opened the personal deck, several decks (US3)', () => {
    it('a waitlist invitee with only an empty personal deck gets it once a deck welcome is closed (scenario 3)', async () => {
      const user = await invitee('waitlist_invite');
      await createDeck(ctx.t.db, user, { isDefault: true });
      const deck = await joinDeck(user);
      expect(await note(deck.id, user)).toBeNull();
      await closeWelcome(deck.id, user);
      expect(await note(deck.id, user)).toEqual({
        welcomeClosedAt: (await dismissedAt(deck.id, user)).toISOString(),
      });
    });

    it('with two invited decks both show it until the person answers, then neither does (scenario 5)', async () => {
      const user = await invitee('deck_invite');
      const a = await joinDeck(user);
      const b = await joinDeck(user);
      await closeWelcome(a.id, user);
      await closeWelcome(b.id, user);
      expect(await note(a.id, user)).not.toBeNull();
      expect(await note(b.id, user)).not.toBeNull();

      const res = await ctx.app.request('/me/own-deck-note', {
        method: 'PUT',
        headers: ctx.as(user.email),
        body: JSON.stringify({ action: 'dismissed' }),
      });
      expect(res.status).toBe(204);
      expect(await note(a.id, user)).toBeNull();
      expect(await note(b.id, user)).toBeNull();
    });
  });

  describe('PUT /me/own-deck-note (FR-003, FR-006, D534, D541)', () => {
    const put = (headers: Record<string, string>, body: unknown, requestId = 'req-note') =>
      ctx.app.request('/me/own-deck-note', {
        method: 'PUT',
        headers: { ...headers, 'X-Request-Id': requestId },
        body: JSON.stringify(body),
      });
    const doneAt = async (user: UserRow) =>
      (await q('SELECT own_deck_note_done_at AS t FROM users WHERE id = $1', [user.id]))[0]
        .t as Date | null;

    beforeEach(() => {
      capture.lines.length = 0;
    });

    it('opened is 204, sets the timestamp and turns the note off on every deck (SC-005)', async () => {
      const user = await invitee('deck_invite');
      const a = await joinDeck(user);
      const b = await joinDeck(user);
      await closeWelcome(a.id, user);
      await closeWelcome(b.id, user);
      expect(await note(a.id, user)).not.toBeNull();
      expect(await doneAt(user)).toBeNull();

      expect((await put(ctx.as(user.email), { action: 'opened' })).status).toBe(204);
      expect(await doneAt(user)).toBeInstanceOf(Date);
      expect(await note(a.id, user)).toBeNull();
      expect(await note(b.id, user)).toBeNull();
    });

    it('a second action keeps the first timestamp', async () => {
      const user = await invitee('link_invite');
      await put(ctx.as(user.email), { action: 'opened' });
      const first = await doneAt(user);
      expect((await put(ctx.as(user.email), { action: 'dismissed' })).status).toBe(204);
      expect((await doneAt(user))?.getTime()).toBe(first!.getTime());
    });

    it.each([{}, { action: 'x' }])('refuses the body %j with problem+json', async (body) => {
      const user = await invitee(null);
      const res = await put(ctx.as(user.email), body);
      expect(res.status).toBe(400);
      expect(res.headers.get('content-type')).toContain('application/problem+json');
      expect(await doneAt(user)).toBeNull();
    });

    it('needs a session, and an ing_ ingest token is not one', async () => {
      expect((await put(ctx.anon(), { action: 'opened' })).status).toBe(401);
      const bearer = { Authorization: `Bearer ing_${'A'.repeat(43)}` };
      expect((await put(bearer, { action: 'opened' })).status).toBe(401);
    });

    it('logs me.own_deck_note: opened, already_done, and dismissed for a fresh user', async () => {
      const user = await invitee('deck_invite');
      await put(ctx.as(user.email), { action: 'opened' }, 'req-1');
      await put(ctx.as(user.email), { action: 'dismissed' }, 'req-2');
      const other = await invitee('deck_invite');
      await put(ctx.as(other.email), { action: 'dismissed' }, 'req-3');
      await capture.flush();

      const lines = capture.lines.filter((l) => l.event === 'me.own_deck_note');
      expect(lines).toHaveLength(3);
      for (const [outcome, requestId, u] of [
        ['opened', 'req-1', user],
        ['already_done', 'req-2', user],
        ['dismissed', 'req-3', other],
      ] as const) {
        const line = expectDecision(lines, 'me.own_deck_note', { outcome });
        expect(line).toMatchObject({ requestId, userId: u.id });
        expect(
          Object.keys(line).filter(
            (k) =>
              ![
                'level',
                'time',
                'pid',
                'hostname',
                'msg',
                'v',
                'component',
                'event',
                'outcome',
                'requestId',
                'userId',
              ].includes(k),
          ),
        ).toEqual([]);
      }
    });
  });
});
