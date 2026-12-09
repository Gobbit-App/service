import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { waitingDeckListSchema } from '@gobbit/shared';
import { decks, type DeckRow, type UserRow } from '@gobbit/db';
import { addMember, createAccountUser, createDeck } from '@gobbit/db/test';
import { eq } from 'drizzle-orm';
import { MemoryMediaStore } from '../src/media/media-store';
import { captureLogger, expectDecision } from './capture-logger';
import { setupApiTest } from './helpers';

const ADMIN_EMAIL = 'waiting-admin@example.test';
const MISSING_ID = '00000000-0000-4000-8000-00000000dead';

/** 060: admin handling of waiting decks (D577, D578, FR-019). */
describe('admin waiting decks (060)', () => {
  const capture = captureLogger();
  const store = new MemoryMediaStore();
  const ctx = setupApiTest({
    env: { PLATFORM_ADMINS: ADMIN_EMAIL },
    logger: capture.logger,
    media: { mediaStore: store },
  });
  let admin: UserRow;
  let former: UserRow;

  beforeAll(async () => {
    admin = await createAccountUser(ctx.t.db, { email: ADMIN_EMAIL });
    await ctx.sessionFor(admin);
    former = await createAccountUser(ctx.t.db);
  });

  beforeEach(() => {
    ctx.mailer.clear();
    capture.lines.length = 0;
    store.prefixDeletes.length = 0;
  });

  const q = async (sql: string, args: unknown[] = []) => (await ctx.t.pool.query(sql, args)).rows;
  const call = (method: string, path: string, body?: unknown, headers = ctx.as(ADMIN_EMAIL)) =>
    ctx.app.request(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  /** A deck left waiting by its closed owner, with one reader and one editor. */
  async function waitingDeck(language: 'en' | 'he' = 'en') {
    const deck = await createDeck(ctx.t.db, former);
    const reader = await createAccountUser(ctx.t.db, { firstName: 'Rita' });
    const editor = await createAccountUser(ctx.t.db);
    await addMember(ctx.t.db, deck, reader, 'reader');
    await addMember(ctx.t.db, deck, editor, 'editor');
    await ctx.t.db
      .update(decks)
      .set({ ownerAccountId: null, ownerWaitingSince: ctx.clock.now(), language })
      .where(eq(decks.id, deck.id));
    // the closed former owner's hidden owner membership
    const closed = await createAccountUser(ctx.t.db);
    await addMember(ctx.t.db, deck, closed, 'owner');
    await q('UPDATE users SET deleted_at = now() WHERE id = $1', [closed.id]);
    return { deck, reader, editor, closed };
  }

  const ownerOf = async (deck: DeckRow) =>
    (await ctx.t.db.select().from(decks).where(eq(decks.id, deck.id)))[0];

  describe('GET /admin/decks/waiting', () => {
    it('lists waiting decks with member names and roles, no address, no closed member', async () => {
      const { deck, reader, editor, closed } = await waitingDeck();
      const live = await createDeck(ctx.t.db, ctx.world.owner);
      const res = await call('GET', '/admin/decks/waiting');
      expect(res.status).toBe(200);
      const raw = await res.text();
      const body = waitingDeckListSchema.parse(JSON.parse(raw));
      const found = body.decks.find((d) => d.deckId === deck.id)!;
      expect(found.members.map((m) => [m.userId, m.role]).sort()).toEqual(
        [
          [reader.id, 'reader'],
          [editor.id, 'editor'],
        ].sort(),
      );
      expect(found.members.find((m) => m.userId === reader.id)!.name).toBe('Rita');
      expect(found.members.some((m) => m.userId === closed.id)).toBe(false);
      expect(body.decks.some((d) => d.deckId === live.id)).toBe(false);
      for (const u of [reader, editor, closed]) expect(raw).not.toContain(u.email);
    });

    it('is refused for non-admins', async () => {
      expect((await call('GET', '/admin/decks/waiting', undefined, ctx.as())).status).toBe(404);
    });
  });

  describe('PUT /admin/decks/{id}/owner', () => {
    it('makes an accepted member the owner, audits it and mails in the deck language', async () => {
      const { deck, reader } = await waitingDeck('he');
      const res = await call('PUT', `/admin/decks/${deck.id}/owner`, { userId: reader.id });
      expect(res.status).toBe(204);

      const row = await ownerOf(deck);
      expect(row.ownerAccountId).toBe(reader.accountId);
      expect(row.ownerWaitingSince).toBeNull();
      const audit = await q('SELECT * FROM deck_owner_changes WHERE deck_id = $1', [deck.id]);
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({
        reason: 'admin',
        to_user_id: reader.id,
        actor_user_id: admin.id,
      });
      const mail = ctx.mailer.sent.find((m) => m.to === reader.email)!;
      expect(mail.subject).toContain('הפכת לבעלים');
      await capture.flush();
      expect(
        expectDecision(capture.lines, 'deck.owner_change', { outcome: 'changed', reason: 'admin' })
          .actorId,
      ).toBe(admin.id);
    });

    it('answers 422 not_waiting for a deck with an owner', async () => {
      const deck = await createDeck(ctx.t.db, ctx.world.owner);
      const member = await createAccountUser(ctx.t.db);
      await addMember(ctx.t.db, deck, member, 'editor');
      const res = await call('PUT', `/admin/decks/${deck.id}/owner`, { userId: member.id });
      expect(res.status).toBe(422);
      expect((await res.json()).type).toBe('/problems/not-waiting');
      expect((await ownerOf(deck)).ownerAccountId).toBe(ctx.world.owner.accountId);
      await capture.flush();
      expect(
        expectDecision(capture.lines, 'deck.owner_change', {
          outcome: 'refused',
          reason: 'not_waiting',
        }).actorId,
      ).toBe(admin.id);
    });

    it('answers 422 not_member for a stranger or a pending invitee, changing nothing', async () => {
      const { deck } = await waitingDeck();
      const stranger = await createAccountUser(ctx.t.db);
      const pending = await createAccountUser(ctx.t.db);
      await addMember(ctx.t.db, deck, pending, 'editor', { acceptedAt: null });
      for (const u of [stranger, pending]) {
        const res = await call('PUT', `/admin/decks/${deck.id}/owner`, { userId: u.id });
        expect(res.status).toBe(422);
        expect((await res.json()).type).toBe('/problems/not-a-member');
      }
      expect((await ownerOf(deck)).ownerAccountId).toBeNull();
      expect(
        await q('SELECT 1 FROM deck_owner_changes WHERE deck_id = $1', [deck.id]),
      ).toHaveLength(0);
      await capture.flush();
      expect(
        expectDecision(capture.lines, 'deck.owner_change', {
          outcome: 'refused',
          reason: 'not_member',
        }).actorId,
      ).toBe(admin.id);
    });

    it('cannot assign the closed former owner', async () => {
      const { deck, closed } = await waitingDeck();
      const res = await call('PUT', `/admin/decks/${deck.id}/owner`, { userId: closed.id });
      expect(res.status).toBe(422);
      expect((await res.json()).type).toBe('/problems/not-a-member');
      expect((await ownerOf(deck)).ownerAccountId).toBeNull();
    });

    it('is refused for non-admins and unknown decks', async () => {
      const { deck, reader } = await waitingDeck();
      expect(
        (await call('PUT', `/admin/decks/${deck.id}/owner`, { userId: reader.id }, ctx.as()))
          .status,
      ).toBe(404);
      expect((await ownerOf(deck)).ownerAccountId).toBeNull();
      expect(
        (await call('PUT', `/admin/decks/${MISSING_ID}/owner`, { userId: reader.id })).status,
      ).toBe(404);
    });
  });

  describe('DELETE /admin/decks/{id}', () => {
    it('soft-deletes a waiting deck, purges its media and records it', async () => {
      const { deck } = await waitingDeck();
      const res = await call('DELETE', `/admin/decks/${deck.id}`);
      expect(res.status).toBe(204);
      expect((await ownerOf(deck)).deletedAt).not.toBeNull();
      expect(store.prefixDeletes.some((p) => p.includes(deck.id))).toBe(true);
      await capture.flush();
      expect(
        expectDecision(capture.lines, 'admin.deck_delete', { outcome: 'deleted' }).actorId,
      ).toBe(admin.id);
      const listed = (await (await call('GET', '/admin/decks/waiting')).json()).decks;
      expect(listed.some((d: { deckId: string }) => d.deckId === deck.id)).toBe(false);
    });

    it('answers 422 not_waiting for an owned deck and leaves it alone', async () => {
      const deck = await createDeck(ctx.t.db, ctx.world.owner);
      const res = await call('DELETE', `/admin/decks/${deck.id}`);
      expect(res.status).toBe(422);
      expect((await res.json()).type).toBe('/problems/not-waiting');
      expect((await ownerOf(deck)).deletedAt).toBeNull();
      expect(store.prefixDeletes).toHaveLength(0);
      await capture.flush();
      expect(
        expectDecision(capture.lines, 'admin.deck_delete', {
          outcome: 'refused',
          reason: 'not_waiting',
        }).actorId,
      ).toBe(admin.id);
    });

    it('is refused for non-admins', async () => {
      const { deck } = await waitingDeck();
      expect((await call('DELETE', `/admin/decks/${deck.id}`, undefined, ctx.as())).status).toBe(
        404,
      );
      expect((await ownerOf(deck)).deletedAt).toBeNull();
    });
  });
});
