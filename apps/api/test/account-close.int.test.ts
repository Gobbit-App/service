import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { magicLinks, type DeckRow, type UserRow, rememberedDevices } from '@gobbit/db';
import { addMember, createAccountUser, createDeck, createItem } from '@gobbit/db/test';
import { generateToken, hashToken } from '../src/lib/tokens';
import { buildServices } from '../src/services';
import { captureLogger, expectDecision } from './capture-logger';
import { json, setupApiTest, PASSED } from './helpers';

const ADMIN_EMAIL = 'close-admin@example.test';

let seq = 0;
const nextEmail = () => `close-${++seq}@example.test`;

/** 060 US2: closing an account (FR-006, FR-007, SC-003, SC-005). */
describe('account close (060)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({
    env: { PLATFORM_ADMINS: ADMIN_EMAIL },
    logger: capture.logger,
  });
  const q = async (query: string, args: unknown[] = []) =>
    (await ctx.t.pool.query(query, args)).rows;

  beforeAll(async () => {
    await ctx.sessionFor(ctx.world.owner);
  });
  beforeEach(() => {
    ctx.mailer.clear();
    capture.lines.length = 0;
  });

  async function person(email = nextEmail()): Promise<UserRow> {
    const user = await createAccountUser(ctx.t.db, { email });
    await ctx.sessionFor(user);
    return user;
  }
  const close = (user: UserRow, body: object) =>
    ctx.app.request('/me/deletion', {
      method: 'POST',
      headers: ctx.as(user.email),
      body: JSON.stringify({ confirm: true, ...body }),
    });
  const preview = async (user: UserRow) =>
    json(await ctx.app.request('/me/deletion', { headers: ctx.as(user.email) }));
  const members = async (deck: DeckRow, as: UserRow) =>
    (await json(await ctx.app.request(`/decks/${deck.id}/members`, { headers: ctx.as(as.email) })))
      .data as { userId: string | null }[];
  const deckRow = async (id: string) =>
    (await q('SELECT owner_account_id, deleted_at FROM decks WHERE id = $1', [id]))[0];
  const hand = (deck: DeckRow, heir: UserRow) => ({
    deckId: deck.id,
    outcome: 'handover',
    heirUserId: heir.id,
  });

  it('stops every credential, cancels invites and mail links, clears the cookie', async () => {
    const a = await person();
    const other = await person();
    const heir = await person();
    const invitee = await person();
    const deck = await createDeck(ctx.t.db, a);
    await addMember(ctx.t.db, deck, heir, 'owner');
    const pending = await addMember(ctx.t.db, deck, invitee, 'reader', {
      invitedBy: a.id,
      acceptedAt: null,
    });
    const foreign = await createDeck(ctx.t.db, other);
    const future = new Date(Date.now() + 86_400_000);

    const made = await ctx.app.request('/me/ingest-tokens', {
      method: 'POST',
      headers: ctx.as(a.email),
      body: JSON.stringify({ label: 'phone' }),
    });
    expect(made.status).toBe(201);
    await q(
      "INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, 'https://push.test/a', 'k', 'a')",
      [a.id],
    );
    await q(
      'INSERT INTO deck_invites (deck_id, email, role, invited_by, expires_at) VALUES ($1, $2, $3, $4, $5)',
      [foreign.id, a.email, 'reader', other.id, future],
    );
    await q(
      'INSERT INTO deck_invites (deck_id, email, role, invited_by, expires_at) VALUES ($1, $2, $3, $4, $5)',
      [deck.id, 'someone-new@example.test', 'reader', a.id, future],
    );
    const link = await ctx.app.request(`/decks/${deck.id}/invite-links`, {
      method: 'POST',
      headers: ctx.as(a.email),
      body: JSON.stringify({ name: 'Cousins', role: 'reader' }),
    });
    expect(link.status).toBe(201);
    const mk = (email: string, extra: Partial<typeof magicLinks.$inferInsert> = {}) =>
      ctx.t.db.insert(magicLinks).values({
        email,
        tokenHash: hashToken(generateToken()),
        purpose: 'sign_in',
        expiresAt: future,
        ...extra,
      });
    await mk(a.email);
    await mk(invitee.email, { membershipId: pending.id });

    const res = await close(a, { decks: [hand(deck, heir)] });
    expect(res.status).toBe(204);
    expect(res.headers.get('Set-Cookie')).toMatch(/gobbit_session=;|Max-Age=0|1970/);

    const authed = await ctx.app.request('/decks', { headers: ctx.as(a.email) });
    expect(authed.status).toBe(401);
    const cookied = await ctx.app.request('/decks', { headers: ctx.asCookie(a.email) });
    expect(cookied.status).toBe(401);
    expect(
      await q('SELECT 1 FROM sessions WHERE user_id = $1 AND revoked_at IS NULL', [a.id]),
    ).toEqual([]);
    expect(await q('SELECT 1 FROM push_subscriptions WHERE user_id = $1', [a.id])).toEqual([]);
    expect(
      await q('SELECT 1 FROM ingest_tokens WHERE user_id = $1 AND revoked_at IS NULL', [a.id]),
    ).toEqual([]);
    expect(
      await q(
        'SELECT 1 FROM deck_invites WHERE (email = $1 OR invited_by = $2) AND cancelled_at IS NULL',
        [a.email, a.id],
      ),
    ).toEqual([]);
    expect(
      await q('SELECT 1 FROM deck_invite_links WHERE created_by = $1 AND revoked_at IS NULL', [
        a.id,
      ]),
    ).toEqual([]);
    expect(
      await q(
        'SELECT 1 FROM magic_links WHERE email = ANY($1) AND used_at IS NULL AND expires_at > now()',
        [[a.email, invitee.email]],
      ),
    ).toEqual([]);
  });

  it('leaves the member lists and shows the placeholder on their cards', async () => {
    const a = await person();
    const reader = await person();
    const deck = await createDeck(ctx.t.db, a);
    await addMember(ctx.t.db, deck, reader, 'reader');
    const item = await createItem(ctx.t.db, deck, { createdBy: a.id });
    const before = await json(
      await ctx.app.request(`/items/${item.id}`, { headers: ctx.as(reader.email) }),
    );
    expect(before.creator.id).toBe(a.id);

    expect(
      (await close(a, { acknowledged: true, decks: [{ deckId: deck.id, outcome: 'waiting' }] }))
        .status,
    ).toBe(204);

    expect((await members(deck, reader)).map((m) => m.userId)).not.toContain(a.id);
    const after = await json(
      await ctx.app.request(`/items/${item.id}`, { headers: ctx.as(reader.email) }),
    );
    expect(after.creator).toEqual({
      id: null,
      name: null,
      username: null,
      initials: '',
      photo: null,
    });
  });

  it('hands to the chosen heir or the default, and a reader can be chosen', async () => {
    const a = await person();
    const first = await person();
    const second = await person();
    const reader = await person();
    const byDefault = await createDeck(ctx.t.db, a);
    await addMember(ctx.t.db, byDefault, first, 'owner', {
      acceptedAt: new Date(Date.now() - 60_000),
    });
    await addMember(ctx.t.db, byDefault, second, 'owner');
    const chosen = await createDeck(ctx.t.db, a);
    await addMember(ctx.t.db, chosen, first, 'owner', {
      acceptedAt: new Date(Date.now() - 60_000),
    });
    await addMember(ctx.t.db, chosen, second, 'owner');
    const readerDeck = await createDeck(ctx.t.db, a);
    await addMember(ctx.t.db, readerDeck, reader, 'reader');

    const plan = await preview(a);
    expect(plan.decks.find((d: { deckId: string }) => d.deckId === byDefault.id).heirUserId).toBe(
      first.id,
    );

    const res = await close(a, {
      acknowledged: true,
      decks: [
        hand(byDefault, first),
        hand(chosen, second),
        { deckId: readerDeck.id, outcome: 'handover', heirUserId: reader.id },
      ],
    });
    expect(res.status).toBe(204);

    const owners = async (deck: DeckRow) =>
      (
        await q('SELECT account_id FROM users WHERE id = ANY($1)', [
          [first.id, second.id, reader.id],
        ])
      ).find((u) => u.account_id === (null as unknown)) ??
      (await deckRow(deck.id)).owner_account_id;
    expect(await owners(byDefault)).toBe(first.accountId);
    expect(await owners(chosen)).toBe(second.accountId);
    expect(await owners(readerDeck)).toBe(reader.accountId);

    await capture.flush();
    const events = capture.lines.filter((l) => l.event === 'deck.owner_change');
    expect(events.map((l) => [l.deckId, l.reason])).toEqual(
      expect.arrayContaining([
        [byDefault.id, 'deletion_default'],
        [chosen.id, 'deletion_choice'],
        [readerDeck.id, 'deletion_choice'],
      ]),
    );
  });

  it('records the row, sends the mail, keeps hidden owner memberships and proposals', async () => {
    const a = await person();
    const heir = await person();
    const reader = await person();
    const handed = await createDeck(ctx.t.db, a);
    await addMember(ctx.t.db, handed, heir, 'owner');
    const waiting = await createDeck(ctx.t.db, a);
    await addMember(ctx.t.db, waiting, reader, 'reader');
    const solo = await createDeck(ctx.t.db, a, { kind: 'communal', isPublic: true });
    const proposal = await createItem(ctx.t.db, handed, { createdBy: a.id, status: 'proposed' });
    expect((await ctx.app.request(`/p/${solo.slug}`)).status).toBe(200);
    await ctx.t.db.insert(rememberedDevices).values({
      tokenHash: hashToken(generateToken()),
      userId: a.id,
      passedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    });

    const res = await close(a, {
      acknowledged: true,
      decks: [
        hand(handed, heir),
        { deckId: waiting.id, outcome: 'waiting' },
        { deckId: solo.id, outcome: 'removed' },
      ],
    });
    expect(res.status).toBe(204);

    const [row] = await q(
      "SELECT closed_at, erase_after, erase_after - closed_at = interval '7 days' AS seven, decks_handed_over, decks_waiting, decks_removed FROM account_deletions WHERE user_id = $1",
      [a.id],
    );
    expect(row).toMatchObject({
      seven: true,
      decks_handed_over: 1,
      decks_waiting: 1,
      decks_removed: 1,
    });

    const mails = ctx.mailer.sent.filter((m) => m.to === a.email);
    expect(mails).toHaveLength(1);
    const eraseDate = new Date(row.erase_after).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
    expect(mails[0].text).toMatch(/\/account\/reopen\?t=[\w-]+/);
    expect(mails[0].text).toContain(eraseDate);

    for (const deck of [handed, waiting]) {
      const [m] = await q(
        'SELECT role, accepted_at, deleted_at FROM memberships WHERE deck_id = $1 AND user_id = $2 AND deleted_at IS NULL',
        [deck.id, a.id],
      );
      expect(m).toMatchObject({ role: 'owner' });
      expect(m.accepted_at).not.toBeNull();
    }
    expect((await members(handed, heir)).map((m) => m.userId)).not.toContain(a.id);
    expect((await members(waiting, reader)).map((m) => m.userId)).not.toContain(a.id);
    expect((await deckRow(waiting.id)).owner_account_id).toBeNull();

    expect(await q('SELECT 1 FROM items WHERE id = $1', [proposal.id])).toHaveLength(1);

    const [user] = await q('SELECT deleted_at FROM users WHERE id = $1', [a.id]);
    const gone = await deckRow(solo.id);
    expect(gone.deleted_at).not.toBeNull();
    expect(gone.deleted_at).toEqual(user.deleted_at);
    expect((await ctx.app.request(`/p/${solo.slug}`)).status).toBe(404);

    await capture.flush();
    const line = expectDecision(capture.lines, 'account.delete', { outcome: 'closed' });
    expect(line).toMatchObject({ handedOver: 1, waiting: 1, removed: 1, devicesForgotten: 1 });
  });

  it('two overlapping closes make one deletion row and one mail, and reopen keeps the account', async () => {
    const a = await person();
    const res = await Promise.all([close(a, { decks: [] }), close(a, { decks: [] })]);
    expect(res.map((r) => r.status)).toEqual([204, 204]);
    expect(await q('SELECT 1 FROM account_deletions WHERE user_id = $1', [a.id])).toHaveLength(1);
    const mails = ctx.mailer.sent.filter((m) => m.to === a.email);
    expect(mails).toHaveLength(1);
    const token = mails[0].text.match(/reopen\?t=([\w-]+)/)![1];
    const back = await ctx.app.request('/auth/reopen', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    expect(back.status).toBeLessThan(300);
    expect(
      (await q('SELECT deleted_at FROM users WHERE id = $1', [a.id]))[0].deleted_at,
    ).toBeNull();
  });

  it('a mailer failure answers 503 and writes nothing', async () => {
    const a = await person();
    const heir = await person();
    const deck = await createDeck(ctx.t.db, a);
    await addMember(ctx.t.db, deck, heir, 'owner');
    const original = ctx.mailer.send;
    ctx.mailer.send = async () => {
      throw new Error('smtp down');
    };
    let res: Response;
    try {
      res = await close(a, { decks: [hand(deck, heir)] });
    } finally {
      ctx.mailer.send = original;
    }
    expect(res.status).toBe(503);
    expect((await json(res)).type).toBe('/problems/unavailable');
    expect(
      (await q('SELECT deleted_at FROM users WHERE id = $1', [a.id]))[0].deleted_at,
    ).toBeNull();
    expect(await q('SELECT 1 FROM account_deletions WHERE user_id = $1', [a.id])).toEqual([]);
    expect((await deckRow(deck.id)).owner_account_id).toBe(a.accountId);
    expect((await ctx.app.request('/decks', { headers: ctx.as(a.email) })).status).toBe(200);
  });

  it('after A hands a deck to B, B sees neither A as a member nor as the default heir', async () => {
    const a = await person();
    const b = await person();
    const c = await person();
    const deck = await createDeck(ctx.t.db, a);
    await addMember(ctx.t.db, deck, b, 'owner');
    await addMember(ctx.t.db, deck, c, 'reader');
    expect((await close(a, { decks: [hand(deck, b)] })).status).toBe(204);

    const plan = (await preview(b)).decks.find((d: { deckId: string }) => d.deckId === deck.id);
    expect(plan.members.map((m: { userId: string }) => m.userId)).toEqual([c.id]);
    expect(plan.heirUserId).toBeNull();
    expect(plan.outcome).toBe('waiting');
  });

  describe('refusals write nothing and record the reason', () => {
    async function expectUntouched(user: UserRow) {
      expect(
        (await q('SELECT deleted_at FROM users WHERE id = $1', [user.id]))[0].deleted_at,
      ).toBeNull();
      expect(await q('SELECT 1 FROM account_deletions WHERE user_id = $1', [user.id])).toEqual([]);
    }

    it('platform_admin', async () => {
      const admin = await person(ADMIN_EMAIL);
      const res = await close(admin, { decks: [] });
      expect(res.status).toBe(403);
      await capture.flush();
      expectDecision(capture.lines, 'account.delete', {
        outcome: 'refused',
        reason: 'platform_admin',
      });
      await expectUntouched(admin);
    });

    it('changed', async () => {
      const a = await person();
      const reader = await person();
      const deck = await createDeck(ctx.t.db, a);
      await addMember(ctx.t.db, deck, reader, 'reader');
      expect((await close(a, { decks: [] })).status).toBe(409);
      await capture.flush();
      expectDecision(capture.lines, 'account.delete', { outcome: 'refused', reason: 'changed' });
      await expectUntouched(a);
    });

    it('co_owner_must_inherit', async () => {
      const a = await person();
      const heir = await person();
      const deck = await createDeck(ctx.t.db, a);
      await addMember(ctx.t.db, deck, heir, 'owner');
      const res = await close(a, {
        acknowledged: true,
        decks: [{ deckId: deck.id, outcome: 'waiting' }],
      });
      expect(res.status).toBe(422);
      await capture.flush();
      expectDecision(capture.lines, 'account.delete', {
        outcome: 'refused',
        reason: 'co_owner_must_inherit',
      });
      await expectUntouched(a);
    });

    it('not_acknowledged: 422 at the route, and the service records it too', async () => {
      const a = await person();
      const reader = await person();
      const deck = await createDeck(ctx.t.db, a);
      await addMember(ctx.t.db, deck, reader, 'reader');
      const body = { decks: [{ deckId: deck.id, outcome: 'waiting' }] };
      expect((await close(a, body)).status).toBe(422);

      const { account } = buildServices({
        db: ctx.t.db,
        env: ctx.env,
        mailer: ctx.mailer,
        now: ctx.clock.now,
        logger: capture.logger,
        search: { embedQueue: { enqueueIfStale: async () => undefined }, embedder: null },
      });
      const user = {
        id: a.id,
        accountId: a.accountId,
        email: a.email,
        displayName: a.displayName,
        ...PASSED,
      };
      await expect(
        account.close(
          user,
          { confirm: true, decks: [{ deckId: deck.id, outcome: 'waiting' }] },
          'req-ack',
        ),
      ).rejects.toMatchObject({ status: 422 });
      await capture.flush();
      expectDecision(capture.lines, 'account.delete', {
        outcome: 'refused',
        reason: 'not_acknowledged',
      });
      await expectUntouched(a);
    });
  });
});
