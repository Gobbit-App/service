import { beforeAll, describe, expect, it } from 'vitest';
import { can } from '@gobbit/shared';
import { deckInvites, decks, type DeckRow, type UserRow } from '@gobbit/db';
import { addMember, createAccountUser, createDeck, createItem } from '@gobbit/db/test';
import { eq } from 'drizzle-orm';
import { resolveRole } from '../src/access/authorize';
import { HttpError } from '../src/errors/http-errors';
import { createMembershipsRepo } from '../src/repositories/memberships.repo';
import { buildServices } from '../src/services';
import type { Actor, CurrentUser } from '../src/types';
import { captureLogger, expectDecision } from './capture-logger';
import { json, setupApiTest, PASSED } from './helpers';

/** 060: deck hand-over and waiting at service level (D576, D577). */
describe('deck hand-over (060)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({ logger: capture.logger });
  let owner: UserRow;
  let decksService: ReturnType<typeof buildServices>['decks'];

  beforeAll(() => {
    owner = ctx.world.owner;
    decksService = buildServices({
      db: ctx.t.db,
      env: ctx.env,
      mailer: ctx.mailer,
      now: ctx.clock.now,
      search: { embedQueue: { enqueueIfStale: async () => undefined }, embedder: null },
    }).decks;
  });

  const actorOf = (u: UserRow): Actor => ({
    user: {
      id: u.id,
      accountId: u.accountId,
      email: u.email,
      displayName: u.displayName,
      ...PASSED,
    },
    via: 'session',
    requestId: 'req-test',
  });
  const handOver = (
    deck: DeckRow,
    to: string,
    keepFormerOwner = true,
    actor: UserRow = owner,
    reason: 'owner' | 'admin' = 'owner',
  ) =>
    ctx.t.db.transaction((tx) =>
      decksService.handOver(tx, {
        deckId: deck.id,
        toUserId: to,
        actor: actorOf(actor),
        reason,
        keepFormerOwner,
      }),
    );

  const q = async (sql: string, args: unknown[] = []) => (await ctx.t.pool.query(sql, args)).rows;
  const roleOf = async (deck: DeckRow, user: CurrentUser | UserRow) => {
    const [d] = await ctx.t.db.select().from(decks).where(eq(decks.id, deck.id));
    const m = await createMembershipsRepo(ctx.t.db).findActive(deck.id, user.id);
    return resolveRole(user, d, m);
  };
  const members = (deck: DeckRow) =>
    q(
      'SELECT user_id, role, accepted_at, deleted_at FROM memberships WHERE deck_id = $1 ORDER BY user_id, id',
      [deck.id],
    );
  const auditRows = (deck: DeckRow) =>
    q('SELECT * FROM deck_owner_changes WHERE deck_id = $1', [deck.id]);

  async function setup() {
    const deck = await createDeck(ctx.t.db, owner);
    const heir = await createAccountUser(ctx.t.db);
    await addMember(ctx.t.db, deck, heir, 'maintainer');
    return { deck, heir };
  }

  it('makes the target the owner and the former owner a co-owner without deck.delete', async () => {
    const { deck, heir } = await setup();
    await handOver(deck, heir.id);

    expect(await roleOf(deck, heir)).toBe('owner');
    expect(can((await roleOf(deck, heir))!, 'deck.delete')).toBe(true);
    const former = await roleOf(deck, owner);
    expect(former).toBe('owner');
    const [row] = await ctx.t.db.select().from(decks).where(eq(decks.id, deck.id));
    expect(row.ownerAccountId).toBe(heir.accountId);
    expect(row.ownerAccountId).not.toBe(owner.accountId);
    const m = await members(deck);
    expect(m.find((r) => r.user_id === owner.id)).toMatchObject({
      role: 'owner',
      deleted_at: null,
    });
    // a co-owner is an owner membership, not the owner account
    expect(row.ownerAccountId === owner.accountId).toBe(false);
  });

  it('keeps no membership for the former owner with keepFormerOwner: false', async () => {
    const { deck, heir } = await setup();
    await handOver(deck, heir.id, false);
    expect(await roleOf(deck, owner)).toBeNull();
    expect(
      (await members(deck)).filter((r) => r.user_id === owner.id && !r.deleted_at),
    ).toHaveLength(0);
    expect(await roleOf(deck, heir)).toBe('owner');
  });

  it('writes one audit row with deck, from, to, actor and reason', async () => {
    const { deck, heir } = await setup();
    await handOver(deck, heir.id, true, owner, 'admin');
    const rows = await auditRows(deck);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      deck_id: deck.id,
      from_user_id: owner.id,
      to_user_id: heir.id,
      actor_user_id: owner.id,
      reason: 'admin',
      request_id: 'req-test',
    });
  });

  it('refuses a personal deck, self and pending, removed or non-member targets, writing nothing', async () => {
    const { deck, heir } = await setup();
    const personal = await createDeck(ctx.t.db, owner, { isDefault: true });
    const pending = await createAccountUser(ctx.t.db);
    await addMember(ctx.t.db, deck, pending, 'editor', { acceptedAt: null });
    const removed = await createAccountUser(ctx.t.db);
    await addMember(ctx.t.db, deck, removed, 'editor');
    await q('UPDATE memberships SET deleted_at = now() WHERE user_id = $1', [removed.id]);
    const stranger = await createAccountUser(ctx.t.db);
    const before = await members(deck);

    const refused = async (p: Promise<unknown>, status: number, type: string) => {
      const err = (await p.then(
        () => null,
        (e) => e,
      )) as HttpError | null;
      expect(err).toBeInstanceOf(HttpError);
      expect(err!.status).toBe(status);
      expect(err!.type).toBe(type);
    };
    await refused(handOver(personal, heir.id), 409, '/problems/personal-deck');
    await refused(handOver(deck, owner.id), 422, '/problems/handover-self');
    for (const u of [pending, removed, stranger]) {
      await refused(handOver(deck, u.id), 422, '/problems/not-a-member');
    }

    expect(await members(deck)).toEqual(before);
    expect(await auditRows(deck)).toHaveLength(0);
    expect(await auditRows(personal)).toHaveLength(0);
    const [row] = await ctx.t.db.select().from(decks).where(eq(decks.id, deck.id));
    expect(row.ownerAccountId).toBe(owner.accountId);
  });

  it('refuses a co-owner whose account is closed', async () => {
    const { deck } = await setup();
    const closed = await createAccountUser(ctx.t.db);
    await addMember(ctx.t.db, deck, closed, 'owner');
    await q('UPDATE users SET deleted_at = now() WHERE id = $1', [closed.id]);

    const err = (await handOver(deck, closed.id).then(
      () => null,
      (e) => e,
    )) as HttpError | null;
    expect(err?.type).toBe('/problems/not-a-member');
    expect(await auditRows(deck)).toHaveLength(0);
  });

  it('leaves cards, categories, other members, invites, isPublic and language unchanged', async () => {
    const { deck, heir } = await setup();
    await ctx.t.db
      .update(decks)
      .set({ isPublic: true, language: 'he' })
      .where(eq(decks.id, deck.id));
    const bystander = await createAccountUser(ctx.t.db);
    await addMember(ctx.t.db, deck, bystander, 'reader');
    await createItem(ctx.t.db, deck);
    await ctx.t.db.insert(deckInvites).values({
      deckId: deck.id,
      email: 'pending-' + Date.now() + '@example.test',
      role: 'reader',
      invitedBy: owner.id,
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    const snap = async () => ({
      items: await q('SELECT * FROM items WHERE deck_id = $1 ORDER BY id', [deck.id]),
      categories: await q('SELECT * FROM categories WHERE deck_id = $1 ORDER BY id', [deck.id]),
      invites: await q('SELECT * FROM deck_invites WHERE deck_id = $1 ORDER BY id', [deck.id]),
      bystander: await q('SELECT * FROM memberships WHERE user_id = $1', [bystander.id]),
      deck: (await q('SELECT is_public, language FROM decks WHERE id = $1', [deck.id]))[0],
    });
    const before = await snap();
    expect(before.items.length).toBeGreaterThan(0);

    await handOver(deck, heir.id);
    expect(await snap()).toEqual(before);
  });

  it('startWaiting leaves no owner, a waiting audit row and the former owner as owner member', async () => {
    const deck = await createDeck(ctx.t.db, owner);
    const [deletion] = await q(
      "INSERT INTO account_deletions (user_id, erase_after) VALUES ($1, now() + interval '30 days') RETURNING id",
      [owner.id],
    );
    await ctx.t.db.transaction((tx) =>
      decksService.startWaiting(tx, {
        deckId: deck.id,
        actor: actorOf(owner),
        deletionId: deletion.id,
        requestId: 'req-wait',
      }),
    );
    const [row] = await ctx.t.db.select().from(decks).where(eq(decks.id, deck.id));
    expect(row.ownerAccountId).toBeNull();
    const m = await members(deck);
    expect(m.find((r) => r.user_id === owner.id)).toMatchObject({
      role: 'owner',
      deleted_at: null,
    });
    const rows = await auditRows(deck);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      reason: 'waiting',
      from_user_id: owner.id,
      to_user_id: null,
      actor_user_id: owner.id,
      request_id: 'req-wait',
    });
  });

  describe('PUT /decks/{id}/owner', () => {
    const put = (deckId: string, as: UserRow, userId: string) =>
      ctx.app.request(`/decks/${deckId}/owner`, {
        method: 'PUT',
        headers: ctx.as(as.email),
        body: JSON.stringify({ userId }),
      });
    const signed = async (u: UserRow) => {
      await ctx.sessionFor(u);
      return u;
    };

    it('answers 204, makes the former owner a co-owner and mails the new owner', async () => {
      const { deck, heir } = await setup();
      ctx.mailer.clear();
      capture.lines.length = 0;
      const res = await put(deck.id, owner, heir.id);
      expect(res.status).toBe(204);
      expect(await roleOf(deck, heir)).toBe('owner');
      const [row] = await ctx.t.db.select().from(decks).where(eq(decks.id, deck.id));
      expect(row.ownerAccountId).toBe(heir.accountId);
      expect(await roleOf(deck, owner)).toBe('owner');
      expect(ctx.mailer.sent.map((m) => m.to)).toEqual([heir.email]);
      expect(await auditRows(deck)).toMatchObject([{ reason: 'owner', to_user_id: heir.id }]);
      await capture.flush();
      expectDecision(capture.lines, 'deck.owner_change', {
        outcome: 'changed',
        reason: 'owner',
      });
    });

    it('refuses a co-owner with 403 and a stranger with 404, logging the refusal', async () => {
      const { deck, heir } = await setup();
      const co = await signed(await createAccountUser(ctx.t.db));
      await addMember(ctx.t.db, deck, co, 'owner');
      const stranger = await signed(await createAccountUser(ctx.t.db));
      capture.lines.length = 0;

      const forbidden = await put(deck.id, co, heir.id);
      expect(forbidden.status).toBe(403);
      expect((await json(forbidden)).type).toMatch(/\/problems\/forbidden$/);
      expect((await put(deck.id, stranger, heir.id)).status).toBe(404);

      await capture.flush();
      expectDecision(capture.lines, 'deck.owner_change', {
        outcome: 'refused',
        reason: 'not_account_owner',
      });
      expect(await auditRows(deck)).toHaveLength(0);
      const [row] = await ctx.t.db.select().from(decks).where(eq(decks.id, deck.id));
      expect(row.ownerAccountId).toBe(owner.accountId);
    });

    it('refuses a personal deck, a non-member and self, logging each reason', async () => {
      const { deck } = await setup();
      const solo = await signed(await createAccountUser(ctx.t.db));
      const personal = await createDeck(ctx.t.db, solo, { isDefault: true });
      const stranger = await createAccountUser(ctx.t.db);
      capture.lines.length = 0;

      const p = await put(personal.id, solo, stranger.id);
      expect([p.status, (await json(p)).type]).toEqual([
        409,
        expect.stringMatching(/personal-deck$/),
      ]);
      const n = await put(deck.id, owner, stranger.id);
      expect(n.status).toBe(422);
      expect((await json(n)).type).toMatch(/not-a-member$/);
      const s = await put(deck.id, owner, owner.id);
      expect(s.status).toBe(422);
      expect((await json(s)).type).toMatch(/handover-self$/);

      await capture.flush();
      for (const reason of ['personal_deck', 'not_member', 'self']) {
        expectDecision(capture.lines, 'deck.owner_change', { outcome: 'refused', reason });
      }
      expect(await auditRows(deck)).toHaveLength(0);
    });
  });
});
