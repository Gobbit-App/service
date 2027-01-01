import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { UserRow } from '@gobbit/db';
import { addMember, createAccountUser, createDeck } from '@gobbit/db/test';
import { FAMILY_ID, json, OWNER_EMAIL, setupApiTest, tokenFromMail } from './helpers';
import { captureLogger, expectDecision } from './capture-logger';

const APP_URL = 'http://app.test';
const DAY_MS = 86_400_000;

describe('invites (P2.5, D37)', () => {
  const ctx = setupApiTest({ env: { APP_URL, CLIENT_IP_HEADER: 'x-test-ip' } });
  let reader: UserRow;
  let ipSeq = 0;

  beforeAll(async () => {
    reader = await createAccountUser(ctx.t.db);
    await addMember(ctx.t.db, ctx.world.decks.family, reader, 'reader');
    await ctx.sessionFor(reader);
  });
  beforeEach(() => ctx.mailer.clear());
  afterEach(() => ctx.clock.reset());

  const invite = (deck: string, email: string, role?: string, as = OWNER_EMAIL) =>
    ctx.app.request(`/decks/${deck}/invites`, {
      method: 'POST',
      headers: ctx.as(as),
      body: JSON.stringify(role ? { email, role } : { email }),
    });
  const click = (token: string) =>
    ctx.app.request(`/auth/callback?token=${encodeURIComponent(token)}`, {
      headers: { 'x-test-ip': `10.2.0.${++ipSeq}` },
    });
  const failureReason = (res: Response) =>
    new URL(res.headers.get('Location') ?? '', APP_URL).searchParams.get('reason');

  async function userByEmail(email: string): Promise<UserRow> {
    const { rows } = await ctx.t.pool.query(
      'SELECT id, email, account_id FROM users WHERE email = $1',
      [email],
    );
    return { id: rows[0].id, email: rows[0].email, accountId: rows[0].account_id } as UserRow;
  }

  it('invites a new address end to end', async () => {
    const res = await invite('family', 'new@example.test', 'reader');
    expect(res.status).toBe(201);
    const { member } = await json(res);
    expect(member).toMatchObject({ userId: null, role: 'reader', acceptedAt: null });
    const none = await ctx.t.pool.query('SELECT id FROM users WHERE email = $1', [
      'new@example.test',
    ]);
    expect(none.rows).toHaveLength(0);

    expect(ctx.mailer.sent).toHaveLength(1);
    const mail = ctx.mailer.sent[0];
    expect(mail.to).toBe('new@example.test');
    expect(mail.text).toContain('/auth/callback?token=');
    expect(mail.text).toContain('Family');
    const token = tokenFromMail(ctx.mailer);

    const cb = await click(token);
    expect(cb.status).toBe(303);
    expect(cb.headers.get('Location')).toBe(`${APP_URL}/d/family`);
    const invitee = await userByEmail('new@example.test');
    const row = await ctx.t.pool.query(
      'SELECT accepted_at FROM memberships WHERE user_id = $1 AND deck_id = $2',
      [invitee.id, ctx.world.decks.family.id],
    );
    expect(row.rows[0].accepted_at).not.toBeNull();

    await ctx.sessionFor(invitee);
    const decks = await json(await ctx.app.request('/decks', { headers: ctx.as(invitee.email) }));
    // Phase 3B: the invitee's own personal deck (slug me) sits alongside the shared one.
    expect(decks.data.map((d: { slug: string; role: string }) => [d.slug, d.role])).toEqual([
      ['family', 'reader'],
      ['me', 'owner'],
    ]);

    expect(failureReason(await click(token))).toBe('used');
  });

  it('resending to a pending address is 201 with a second email', async () => {
    expect((await invite('family', 'resend@example.test')).status).toBe(201);
    const res = await invite('family', 'resend@example.test');
    expect(res.status).toBe(201);
    expect(ctx.mailer.sent).toHaveLength(2);
  });

  it('a resend replaces the earlier invite: old link dead, new role applies', async () => {
    expect((await invite('family', 'reinvite@example.test', 'reader')).status).toBe(201);
    const firstToken = tokenFromMail(ctx.mailer);

    const res = await invite('family', 'reinvite@example.test', 'editor');
    expect(res.status).toBe(201);
    expect((await json(res)).member.role).toBe('editor');
    const secondToken = tokenFromMail(ctx.mailer);
    expect(secondToken).not.toBe(firstToken);

    ctx.clock.advance(1000);
    expect(failureReason(await click(firstToken))).toBe('replaced');

    const cb = await click(secondToken);
    expect(cb.status).toBe(303);
    expect(cb.headers.get('Location')).toBe(`${APP_URL}/d/family`);
    const invitee = await userByEmail('reinvite@example.test');
    await ctx.sessionFor(invitee);
    const decks = await json(await ctx.app.request('/decks', { headers: ctx.as(invitee.email) }));
    expect(decks.data.map((d: { slug: string; role: string }) => [d.slug, d.role])).toEqual([
      ['family', 'editor'],
      ['me', 'owner'],
    ]);
  });

  it('inviting an accepted member is 409', async () => {
    expect((await invite('family', reader.email)).status).toBe(409);
  });

  it('inviting yourself is 400', async () => {
    expect((await invite('family', OWNER_EMAIL)).status).toBe(400);
  });

  it('a reader cannot invite (403 member.invite)', async () => {
    const res = await invite('family', 'by-reader@example.test', 'reader', reader.email);
    expect(res.status).toBe(403);
    expect((await json(res)).permission).toBe('member.invite');
  });

  it('accepts the maintainer role and rejects unknown roles', async () => {
    const ok = await invite('family', 'maint@example.test', 'maintainer');
    expect(ok.status).toBe(201);
    expect((await json(ok)).member.role).toBe('maintainer');
    expect((await invite('family', 'bogus-role@example.test', 'admin')).status).toBe(400);
  });

  it('an unused invite past its TTL is expired', async () => {
    await invite('family', 'late-invite@example.test');
    const token = tokenFromMail(ctx.mailer);
    ctx.clock.advance(8 * DAY_MS);
    expect(failureReason(await click(token))).toBe('expired');
  });

  it('an invite whose membership was removed is invalid', async () => {
    const made = await invite('family', 'removed@example.test');
    const token = tokenFromMail(ctx.mailer);
    const { inviteId } = (await json(made)).member;

    const del = await ctx.app.request(`/decks/family/invites/${inviteId}`, {
      method: 'DELETE',
      headers: ctx.as(),
    });
    expect(del.status).toBe(204);
    expect(failureReason(await click(token))).toBe('invite_gone');
  });

  it('an invite to a deleted deck is invalid', async () => {
    const doomed = await createDeck(ctx.t.db, ctx.world.owner, { slug: 'doomed' });
    await invite('doomed', 'doomed@example.test');
    const token = tokenFromMail(ctx.mailer);

    const del = await ctx.app.request(`/decks/${doomed.id}`, {
      method: 'DELETE',
      headers: ctx.as(),
    });
    expect(del.status).toBe(204);
    expect(failureReason(await click(token))).toBe('invite_gone');
  });

  it('a username invite answers no address, and its pending row stays address-free for every viewer (FR-003)', async () => {
    const invitee = await createAccountUser(ctx.t.db, { username: 'pending-nobody' });
    await ctx.sessionFor(invitee);
    const res = await ctx.app.request('/decks/family/invites', {
      method: 'POST',
      headers: ctx.as(),
      body: JSON.stringify({ username: 'pending-nobody', role: 'reader' }),
    });
    expect(res.status).toBe(201);
    expect((await json(res)).member.email).toBeNull();

    for (const viewer of [OWNER_EMAIL, reader.email]) {
      const list = await ctx.app.request('/decks/family/members', { headers: ctx.as(viewer) });
      expect(list.status).toBe(200);
      const body = await json(list);
      const row = body.data.find((m: { userId: string }) => m.userId === invitee.id);
      expect(row).toMatchObject({ acceptedAt: null, email: null });
      expect(JSON.stringify(body)).not.toContain(invitee.email);
    }
  });
});

describe('address invites, owner routes (055, D503, D509)', () => {
  const cap = captureLogger();
  const ctx = setupApiTest({ env: { APP_URL }, logger: cap.logger });
  let reader: UserRow;
  let coOwner: UserRow;
  let seq = 0;

  beforeAll(async () => {
    reader = await createAccountUser(ctx.t.db);
    coOwner = await createAccountUser(ctx.t.db);
    await addMember(ctx.t.db, ctx.world.decks.family, reader, 'reader');
    await addMember(ctx.t.db, ctx.world.decks.family, coOwner, 'owner');
    await ctx.sessionFor(reader);
    await ctx.sessionFor(coOwner);
  });
  beforeEach(() => ctx.mailer.clear());
  afterEach(() => ctx.clock.reset());

  const newAddress = () => `stranger-${++seq}@example.test`;
  const invite = (deck: string, body: object, as = OWNER_EMAIL) =>
    ctx.app.request(`/decks/${deck}/invites`, {
      method: 'POST',
      headers: ctx.as(as),
      body: JSON.stringify(body),
    });
  const members = async (deck: string, as = OWNER_EMAIL) => {
    const res = await ctx.app.request(`/decks/${deck}/members`, { headers: ctx.as(as) });
    expect(res.status).toBe(200);
    return json(res);
  };
  const cancel = (deck: string, inviteId: string, as = OWNER_EMAIL) =>
    ctx.app.request(`/decks/${deck}/invites/${inviteId}`, {
      method: 'DELETE',
      headers: ctx.as(as),
    });
  const userCount = async () =>
    Number((await ctx.t.pool.query('SELECT count(*) FROM users')).rows[0].count);

  it('answers 201 { member } for an address with no account and for an existing username', async () => {
    const before = await userCount();
    const address = newAddress();
    const res = await invite('family', { email: address, role: 'reader' });
    expect(res.status).toBe(201);
    expect((await json(res)).member).toMatchObject({
      userId: null,
      inviteId: expect.any(String),
      role: 'reader',
      acceptedAt: null,
      expired: false,
    });
    expect(await userCount()).toBe(before);

    const named = await createAccountUser(ctx.t.db, { username: 'invitee-by-name' });
    const res2 = await invite('family', { username: 'invitee-by-name', role: 'reader' });
    expect(res2.status).toBe(201);
    expect((await json(res2)).member).toMatchObject({
      userId: named.id,
      inviteId: null,
      acceptedAt: null,
    });
  });

  it('lists address invites after pending memberships, ordered by invitedAt, with the privacy shape', async () => {
    const deck = await createDeck(ctx.t.db, ctx.world.owner, { slug: `order-${++seq}` });
    const first = newAddress();
    const second = newAddress();
    const pendingUser = await createAccountUser(ctx.t.db, { username: `pend-${seq}` });
    expect((await invite(deck.id, { email: first, role: 'reader' })).status).toBe(201);
    ctx.clock.advance(1000);
    expect((await invite(deck.id, { username: pendingUser.username, role: 'reader' })).status).toBe(
      201,
    );
    ctx.clock.advance(1000);
    expect((await invite(deck.id, { email: second, role: 'editor' })).status).toBe(201);

    const { data } = await members(deck.id);
    const pending = data.filter(
      (m: { acceptedAt: string | null; implicit: boolean }) => m.acceptedAt === null && !m.implicit,
    );
    expect(pending.map((m: { userId: string | null }) => m.userId)).toEqual([
      pendingUser.id,
      null,
      null,
    ]);
    expect(pending.map((m: { role: string }) => m.role)).toEqual(['reader', 'reader', 'editor']);
    for (const row of pending.slice(1)) {
      expect(row).toMatchObject({ userId: null, displayName: 'Member', acceptedAt: null });
      expect(row.inviteId).toEqual(expect.any(String));
    }
  });

  it('shows the address only to the inviter, never to a co-owner', async () => {
    const deck = await createDeck(ctx.t.db, ctx.world.owner, { slug: `mail-${++seq}` });
    await addMember(ctx.t.db, deck, coOwner, 'owner');
    const address = newAddress();
    expect((await invite(deck.id, { email: address, role: 'reader' })).status).toBe(201);

    const row = (b: { data: { inviteId: string | null; email: string | null }[] }) =>
      b.data.find((m) => m.inviteId);
    expect(row(await members(deck.id))?.email).toBe(address);
    const seen = await members(deck.id, coOwner.email);
    expect(row(seen)?.email).toBeNull();
    expect(JSON.stringify(seen)).not.toContain(address);
  });

  it('a reader sees an address-invite row with nothing derived from the address', async () => {
    const local = `localpart${++seq}`;
    const address = `${local}@example.test`;
    expect((await invite('family', { email: address, role: 'reader' })).status).toBe(201);

    const body = await members('family', reader.email);
    const row = body.data.find(
      (m: { displayName: string; inviteId: string | null }) =>
        m.inviteId && m.displayName === 'Member',
    );
    expect(row).toMatchObject({
      initials: '',
      username: null,
      photo: null,
      displayName: 'Member',
      email: null,
      userId: null,
    });
    const text = JSON.stringify(body);
    expect(text).not.toContain(address);
    expect(text).not.toContain(local);
  });

  it('flags a lapsed invite expired, and re-inviting makes it waiting again', async () => {
    const deck = await createDeck(ctx.t.db, ctx.world.owner, { slug: `lapse-${++seq}` });
    const address = newAddress();
    await invite(deck.id, { email: address, role: 'reader' });
    const find = async () =>
      (await members(deck.id)).data.find((m: { inviteId: string | null }) => m.inviteId);

    expect((await find()).expired).toBe(false);
    ctx.clock.advance(8 * DAY_MS);
    const lapsed = await find();
    expect(lapsed.expired).toBe(true);
    await ctx.sessionFor(ctx.world.owner); // D734: a pass from days ago no longer invites

    expect((await invite(deck.id, { email: address, role: 'reader' })).status).toBe(201);
    const again = await find();
    expect(again.expired).toBe(false);
    expect(again.inviteId).toBe(lapsed.inviteId);
  });

  it('DELETE answers 204, records the canceller, expires unused links and logs deck_invite.cancel', async () => {
    const address = newAddress();
    const created = await json(await invite('family', { email: address, role: 'reader' }));
    const inviteId = created.member.inviteId as string;

    const res = await cancel('family', inviteId, coOwner.email);
    expect(res.status).toBe(204);

    const row = await ctx.t.pool.query(
      'SELECT cancelled_at, cancelled_by FROM deck_invites WHERE id = $1',
      [inviteId],
    );
    expect(row.rows[0].cancelled_at).not.toBeNull();
    expect(row.rows[0].cancelled_by).toBe(coOwner.id);
    const links = await ctx.t.pool.query(
      'SELECT expires_at <= now() AS dead FROM magic_links WHERE deck_invite_id = $1 AND used_at IS NULL',
      [inviteId],
    );
    expect(links.rows.length).toBeGreaterThan(0);
    expect(links.rows.every((r) => r.dead)).toBe(true);

    const { data } = await members('family');
    expect(data.some((m: { inviteId: string | null }) => m.inviteId === inviteId)).toBe(false);

    await cap.flush();
    expect(expectDecision(cap.lines, 'deck_invite.cancel', { outcome: 'cancelled' })).toMatchObject(
      {
        deckId: FAMILY_ID,
        inviteId,
        actorId: coOwner.id,
      },
    );
  });

  it('DELETE answers the same 404 for unknown, other-deck, converted and cancelled invites', async () => {
    const other = await createDeck(ctx.t.db, ctx.world.owner, { slug: `other-${++seq}` });
    const otherInvite = (
      await json(await invite(other.id, { email: newAddress(), role: 'reader' }))
    ).member.inviteId as string;
    const cancelled = (await json(await invite('family', { email: newAddress(), role: 'reader' })))
      .member.inviteId as string;
    expect((await cancel('family', cancelled)).status).toBe(204);
    const convertedAddress = newAddress();
    const converted = (
      await json(await invite('family', { email: convertedAddress, role: 'reader' }))
    ).member.inviteId as string;
    await ctx.t.pool.query('UPDATE deck_invites SET converted_at = now() WHERE id = $1', [
      converted,
    ]);

    const answers = [];
    for (const id of ['00000000-0000-4000-8000-000000000000', otherInvite, converted, cancelled]) {
      const res = await cancel('family', id);
      answers.push({ status: res.status, body: await json(res) });
    }
    expect(answers.map((a) => a.status)).toEqual([404, 404, 404, 404]);
    expect(new Set(answers.map((a) => JSON.stringify(a.body))).size).toBe(1);
  });

  it('a non-owner cannot cancel (403)', async () => {
    const id = (await json(await invite('family', { email: newAddress(), role: 'reader' }))).member
      .inviteId as string;
    expect((await cancel('family', id, reader.email)).status).toBe(403);
  });

  it('keeps the own address, already-a-member and personal-deck refusals', async () => {
    expect((await invite('family', { email: OWNER_EMAIL, role: 'reader' })).status).toBe(400);
    expect((await invite('family', { email: reader.email, role: 'reader' })).status).toBe(409);
    const me = await createDeck(ctx.t.db, ctx.world.owner, {
      slug: `personal-${++seq}`,
      isDefault: true,
    });
    expect((await invite(me.id, { email: newAddress(), role: 'reader' })).status).toBe(409);
  });
});
