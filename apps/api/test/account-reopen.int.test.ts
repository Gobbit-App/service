import { beforeEach, describe, expect, it } from 'vitest';
import { and, eq, isNull } from 'drizzle-orm';
import {
  decks,
  ingestTokens,
  memberships,
  pushSubscriptions,
  sessions,
  users,
  type DeckRow,
  type UserRow,
} from '@gobbit/db';
import {
  addMember,
  createAccountUser,
  createDeck,
  createItem,
  defaultCategory,
} from '@gobbit/db/test';
import { createAccountDeletionsRepo } from '../src/repositories/account-deletions.repo';
import { captureLogger, expectDecision } from './capture-logger';
import { setupApiTest } from './helpers';

const DAY_MS = 86_400_000;
let seq = 0;
const nextIp = () => `10.8.0.${++seq}`;

/** 060 US2: the undo link reopens the account as it was at closing (FR-020, FR-021). */
describe('account reopen (060)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({
    env: {
      CLIENT_IP_HEADER: 'x-test-ip',
      MAGIC_LINK_PER_IP_PER_HOUR: '3',
      PLATFORM_ADMINS: 'reopen-admin@example.test',
    },
    logger: capture.logger,
  });
  beforeEach(() => {
    ctx.clock.reset();
    ctx.mailer.clear();
    capture.lines.length = 0;
  });

  const q = async (query: string, args: unknown[] = []) =>
    (await ctx.t.pool.query(query, args)).rows;
  const reopen = (token: string, ip = nextIp()) =>
    ctx.app.request('/auth/reopen', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-ip': ip },
      body: JSON.stringify({ token }),
    });
  const gone = async (res: Response) => {
    expect(res.status).toBe(410);
    expect((await res.json()).type).toBe('/problems/account-gone');
    await capture.flush();
    expectDecision(capture.lines, 'account.reopen', { outcome: 'refused', reason: 'gone' });
  };

  type Choice = {
    deckId: string;
    outcome: 'handover' | 'waiting' | 'removed';
    heirUserId?: string;
  };
  /** Closes through the real route; returns the undo token from the mail. */
  async function close(user: UserRow, choices: Choice[]): Promise<string> {
    const res = await ctx.app.request('/me/deletion', {
      method: 'POST',
      headers: ctx.as(user.email),
      body: JSON.stringify({ confirm: true, acknowledged: true, decks: choices }),
    });
    expect(res.status).toBe(204);
    const token = /t=([^\s"]+)/.exec(ctx.mailer.sent.find((m) => m.to === user.email)!.text!)![1];
    ctx.mailer.clear();
    capture.lines.length = 0;
    return token;
  }
  async function person() {
    const u = await createAccountUser(ctx.t.db, { username: `un${++seq}`, firstName: 'Una' });
    await ctx.sessionFor(u);
    return u;
  }
  const deckRow = async (id: string): Promise<DeckRow> =>
    (await ctx.t.db.select().from(decks).where(eq(decks.id, id)))[0];

  it('signs the person in and restores profile, personal deck, memberships; no session, token or push comes back', async () => {
    const u = await person();
    const other = await person();
    const personal = await createDeck(ctx.t.db, u, { isDefault: true });
    const theirs = await createDeck(ctx.t.db, other);
    await addMember(ctx.t.db, theirs, u, 'editor', { invitedBy: other.id });
    await ctx.t.db.insert(pushSubscriptions).values({
      userId: u.id,
      endpoint: 'https://push.example/e',
      p256dh: 'p',
      auth: 'a',
    });
    await ctx.t.db
      .insert(ingestTokens)
      .values({ userId: u.id, label: 'phone', tokenHash: `h${seq}`, prefix: 'ing_ab12' });
    const token = await close(u, []);
    expect((await ctx.app.request('/me', { headers: ctx.as(u.email) })).status).toBe(401);

    const res = await reopen(token);
    expect(res.status).toBe(204);
    const cookie = /gobbit_session=([^;]+)/.exec(res.headers.get('Set-Cookie') ?? '')![1];
    const me = await ctx.app.request('/me', { headers: { Cookie: `gobbit_session=${cookie}` } });
    expect(me.status).toBe(200);

    const [row] = await ctx.t.db.select().from(users).where(eq(users.id, u.id));
    expect(row).toMatchObject({ deletedAt: null, username: u.username, firstName: 'Una' });
    expect((await deckRow(personal.id)).deletedAt).toBeNull();
    const [m] = await ctx.t.db
      .select()
      .from(memberships)
      .where(and(eq(memberships.deckId, theirs.id), eq(memberships.userId, u.id)));
    expect(m).toMatchObject({ role: 'editor', deletedAt: null });
    expect(m.acceptedAt).not.toBeNull();

    const live = await ctx.t.db
      .select()
      .from(sessions)
      .where(and(eq(sessions.userId, u.id), isNull(sessions.revokedAt)));
    expect(live).toHaveLength(1); // only the one the undo opened

    expect(
      await ctx.t.db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, u.id)),
    ).toHaveLength(0);
    const [tok] = await ctx.t.db.select().from(ingestTokens).where(eq(ingestTokens.userId, u.id));
    expect(tok.revokedAt).not.toBeNull();
    await capture.flush();
    expect(expectDecision(capture.lines, 'account.reopen', { outcome: 'reopened' })).toMatchObject({
      deletionId: expect.any(String),
    });
  });

  it('a handed-over deck stays with the heir and the person is its co-owner; a waiting deck waits with them as owner member', async () => {
    const u = await person();
    const heir = await person();
    const waitMate = await person();
    const handed = await createDeck(ctx.t.db, u);
    await addMember(ctx.t.db, handed, heir, 'owner', { invitedBy: u.id });
    const waiting = await createDeck(ctx.t.db, u);
    await addMember(ctx.t.db, waiting, waitMate, 'editor', { invitedBy: u.id });

    const token = await close(u, [
      { deckId: handed.id, outcome: 'handover', heirUserId: heir.id },
      { deckId: waiting.id, outcome: 'waiting' },
    ]);
    expect((await reopen(token)).status).toBe(204);

    expect((await deckRow(handed.id)).ownerAccountId).toBe(heir.accountId);
    const [h] = await q(
      'SELECT role, deleted_at FROM memberships WHERE deck_id = $1 AND user_id = $2 AND accepted_at IS NOT NULL',
      [handed.id, u.id],
    );
    expect(h).toMatchObject({ role: 'owner', deleted_at: null });

    const w = await deckRow(waiting.id);
    expect(w.ownerAccountId).toBeNull();
    expect(w.ownerWaitingSince).not.toBeNull();
    const [wm] = await q(
      'SELECT role, deleted_at FROM memberships WHERE deck_id = $1 AND user_id = $2',
      [waiting.id, u.id],
    );
    expect(wm).toMatchObject({ role: 'owner', deleted_at: null });
  });

  it('a waiting deck an admin assigned stays with the assigned member; the person is back as co-owner only', async () => {
    const u = await person();
    const mate = await person();
    const deck = await createDeck(ctx.t.db, u);
    await addMember(ctx.t.db, deck, mate, 'editor', { invitedBy: u.id });
    const admin = await createAccountUser(ctx.t.db, { email: 'reopen-admin@example.test' });
    await ctx.sessionFor(admin);

    const token = await close(u, [{ deckId: deck.id, outcome: 'waiting' }]);
    const assign = await ctx.app.request(`/admin/decks/${deck.id}/owner`, {
      method: 'PUT',
      headers: ctx.as(admin.email),
      body: JSON.stringify({ userId: mate.id }),
    });
    expect(assign.status).toBe(204);
    expect((await reopen(token)).status).toBe(204);

    const after = await deckRow(deck.id);
    expect(after.ownerAccountId).toBe(mate.accountId);
    expect(after.ownerAccountId).not.toBe(u.accountId);
    const [m] = await q(
      'SELECT role, deleted_at FROM memberships WHERE deck_id = $1 AND user_id = $2',
      [deck.id, u.id],
    );
    expect(m).toMatchObject({ role: 'owner', deleted_at: null }); // co-owner, FR-021
  });

  it('a solo deck taken offline at close is live again, public again; one deleted before stays deleted', async () => {
    const u = await person();
    const solo = await createDeck(ctx.t.db, u, { kind: 'communal', isPublic: true });
    const before = await createDeck(ctx.t.db, u);
    const earlier = new Date(Date.now() - 3 * DAY_MS);
    await ctx.t.db.update(decks).set({ deletedAt: earlier }).where(eq(decks.id, before.id));

    const token = await close(u, [{ deckId: solo.id, outcome: 'removed' }]);
    expect((await deckRow(solo.id)).deletedAt).not.toBeNull();
    expect((await reopen(token)).status).toBe(204);

    expect(await deckRow(solo.id)).toMatchObject({
      deletedAt: null,
      isPublic: true,
      slug: solo.slug,
    });
    expect((await deckRow(before.id)).deletedAt).toEqual(earlier);
  });

  it('restores a solo deck under a fresh slug when its slug was taken meanwhile, never a 500', async () => {
    const u = await person();
    const solo = await createDeck(ctx.t.db, u, { kind: 'communal', slug: `taken-${++seq}` });
    const item = await createItem(ctx.t.db, solo, {
      card: { type: 'text', title: 'Keep', body: 'me', payload: {} },
      categoryIds: [(await defaultCategory(ctx.t.db, solo)).id],
      createdBy: u.id,
    });
    const token = await close(u, [{ deckId: solo.id, outcome: 'removed' }]);
    const squatter = await person();
    await createDeck(ctx.t.db, squatter, { slug: solo.slug });
    await createDeck(ctx.t.db, squatter, { slug: `${solo.slug}-2` });

    expect((await reopen(token)).status).toBe(204);
    const back = await deckRow(solo.id);
    expect(back.deletedAt).toBeNull();
    expect(back.slug).toBe(`${solo.slug}-3`);
    expect(
      await q('SELECT 1 FROM items WHERE id = $1 AND deleted_at IS NULL', [item.id]),
    ).toHaveLength(1);
    expect(
      await ctx.t.db
        .select({ id: decks.id })
        .from(decks)
        .where(and(eq(decks.slug, solo.slug), isNull(decks.deletedAt))),
    ).toHaveLength(1);
  });

  it('answers 410 account-gone for a used, unknown, expired, erasing or erased token', async () => {
    const used = await close(await person(), []);
    expect((await reopen(used)).status).toBe(204);
    await gone(await reopen(used));

    await gone(await reopen('not-a-real-token'));

    const late = await close(await person(), []);
    ctx.clock.advance(8 * DAY_MS);
    await gone(await reopen(late));
    ctx.clock.reset();

    const erasingUser = await person();
    const erasing = await close(erasingUser, []);
    await q('UPDATE account_deletions SET erasing_at = now() WHERE user_id = $1', [erasingUser.id]);
    await gone(await reopen(erasing));

    const erasedUser = await person();
    const erased = await close(erasedUser, []);
    await q(
      'UPDATE account_deletions SET erasing_at = now(), erased_at = now(), user_id = NULL WHERE user_id = $1',
      [erasedUser.id],
    );
    await gone(await reopen(erased));
  });

  it('a reopen racing the erase claim: exactly one wins', async () => {
    const u = await person();
    const token = await close(u, []);
    const [{ id }] = await q('SELECT id FROM account_deletions WHERE user_id = $1', [u.id]);
    const [res, claimed] = await Promise.all([
      reopen(token),
      createAccountDeletionsRepo(ctx.t.db).claimErase(id, ctx.clock.now()),
    ]);
    const reopened = res.status === 204;
    expect(reopened).toBe(!claimed);
    if (!reopened) expect(res.status).toBe(410);
    const [row] = await q('SELECT undone_at, erasing_at FROM account_deletions WHERE id = $1', [
      id,
    ]);
    expect([row.undone_at, row.erasing_at].filter(Boolean)).toHaveLength(1);
  });

  it('answers 429 past the per-IP limit', async () => {
    const ip = nextIp();
    for (let i = 0; i < 3; i++) expect((await reopen('nope', ip)).status).toBe(410);
    expect((await reopen('nope', ip)).status).toBe(429);
    await capture.flush();
    expectDecision(capture.lines, 'account.reopen', { outcome: 'refused', reason: 'rate_limited' });
  });
});
