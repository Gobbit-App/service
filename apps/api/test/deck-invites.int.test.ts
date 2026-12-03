import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { DeckRow, UserRow } from '@gobbit/db';
import { addMember, createAccountUser, createDeck } from '@gobbit/db/test';
import { captureLogger, expectDecision } from './capture-logger';
import { json, OWNER_EMAIL, setupApiTest } from './helpers';

const APP_URL = 'http://app.test';
const capture = captureLogger();

/** 055: the callback door for invites to addresses with no account (D503-D533), waitlist mode. */
describe('deck invites, callback door (055)', () => {
  const ctx = setupApiTest({
    env: { APP_URL, CLIENT_IP_HEADER: 'x-test-ip', REGISTRATION_MODE: 'waitlist' },
    logger: capture.logger,
  });
  let ipSeq = 0;
  let seq = 0;
  const newEmail = () => 'di-' + ++seq + '-' + Date.now() + '@example.test';

  beforeAll(async () => {
    await ctx.sessionFor(ctx.world.owner);
  });
  beforeEach(() => ctx.mailer.clear());

  const invite = (deck: string, email: string, role = 'reader', as = OWNER_EMAIL) =>
    ctx.app.request('/decks/' + deck + '/invites', {
      method: 'POST',
      headers: ctx.as(as),
      body: JSON.stringify({ email, role }),
    });
  const click = (token: string) =>
    ctx.app.request('/auth/callback?token=' + encodeURIComponent(token), {
      headers: { 'x-test-ip': '10.5.0.' + ++ipSeq },
    });
  const failureReason = (res: Response) =>
    new URL(res.headers.get('Location') ?? '', APP_URL).searchParams.get('reason');
  const landing = (res: Response) => res.headers.get('Location');
  const tokenOf = (i = ctx.mailer.sent.length - 1) =>
    /[?&]token=([A-Za-z0-9_-]+)/.exec(ctx.mailer.sent[i].text)![1];

  const q = async (sql: string, args: unknown[] = []) => (await ctx.t.pool.query(sql, args)).rows;
  const users = (email: string) => q('SELECT * FROM users WHERE email = $1', [email]);
  const memberOf = (deckId: string, email: string) =>
    q(
      'SELECT m.* FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.deck_id = $1 AND u.email = $2',
      [deckId, email],
    );
  const deckInviteRows = (deckId: string, email: string) =>
    q('SELECT * FROM deck_invites WHERE deck_id = $1 AND email = $2', [deckId, email]);
  const sharedDeck = () => createDeck(ctx.t.db, ctx.world.owner);

  /** Invites a fresh address to the deck and returns the mailed token. */
  async function invited(deck: DeckRow, email: string, role = 'reader') {
    const res = await invite(deck.id, email, role);
    expect([200, 201]).toContain(res.status);
    return tokenOf();
  }

  it('inviting a new address creates no user, one deck_invites row and one invite link (FR-001)', async () => {
    const deck = await sharedDeck();
    const email = newEmail();
    const res = await invite(deck.id, email, 'editor');
    expect(res.status).toBe(201);
    expect((await json(res)).member).toBeTruthy();
    expect(await users(email)).toHaveLength(0);
    const rows = await deckInviteRows(deck.id, email);
    expect(rows).toHaveLength(1);
    const links = await q("SELECT * FROM magic_links WHERE email = $1 AND purpose = 'invite'", [
      email,
    ]);
    expect(links).toHaveLength(1);
    expect(links[0].deck_invite_id).toBe(rows[0].id);
  });

  it('opening the mail registers, accepts and lands on the deck (FR-003, FR-004)', async () => {
    const deck = await sharedDeck();
    const email = newEmail();
    const token = await invited(deck, email, 'editor');
    const cb = await click(token);
    expect(cb.status).toBeGreaterThanOrEqual(300);
    expect(cb.status).toBeLessThan(400);
    expect(landing(cb)).toBe(APP_URL + '/d/' + deck.slug);

    const found = await users(email);
    expect(found).toHaveLength(1);
    expect(found[0].registered_via).toBe('deck_invite');
    expect(found[0].registered_by).toBe(ctx.world.owner.id);
    const personal = await q(
      'SELECT id FROM decks WHERE owner_account_id = $1 AND is_default AND deleted_at IS NULL',
      [found[0].account_id],
    );
    expect(personal).toHaveLength(1);
    const [m] = await memberOf(deck.id, email);
    expect(m.role).toBe('editor');
    expect(m.accepted_at).not.toBeNull();
  });

  it('expired, cancelled and deleted-deck invites answer with no user (FR-013)', async () => {
    const expiredDeck = await sharedDeck();
    const e1 = newEmail();
    const t1 = await invited(expiredDeck, e1);
    await q("UPDATE deck_invites SET expires_at = now() - interval '1 day' WHERE email = $1", [e1]);
    expect(failureReason(await click(t1))).toBe('expired');
    expect(await users(e1)).toHaveLength(0);

    const cancelDeck = await sharedDeck();
    const e2 = newEmail();
    const t2 = await invited(cancelDeck, e2);
    const [row] = await deckInviteRows(cancelDeck.id, e2);
    const del = await ctx.app.request('/decks/' + cancelDeck.id + '/invites/' + row.id, {
      method: 'DELETE',
      headers: ctx.as(),
    });
    expect(del.status).toBe(204);
    expect(failureReason(await click(t2))).toBe('invite_gone');
    expect(await users(e2)).toHaveLength(0);

    const goneDeck = await sharedDeck();
    const e3 = newEmail();
    const t3 = await invited(goneDeck, e3);
    expect(
      (await ctx.app.request('/decks/' + goneDeck.id, { method: 'DELETE', headers: ctx.as() }))
        .status,
    ).toBe(204);
    expect(failureReason(await click(t3))).toBe('invite_gone');
    expect(await users(e3)).toHaveLength(0);
  });

  it('after a re-invite the older mail answers replaced and the newest works', async () => {
    const deck = await sharedDeck();
    const email = newEmail();
    const first = await invited(deck, email, 'reader');
    const second = await invited(deck, email, 'editor');
    expect(await deckInviteRows(deck.id, email)).toHaveLength(1);
    ctx.clock.advance(1000);
    expect(failureReason(await click(first))).toBe('replaced');
    expect(await users(email)).toHaveLength(0);
    ctx.clock.reset();
    expect(landing(await click(second))).toBe(APP_URL + '/d/' + deck.slug);
    expect((await memberOf(deck.id, email))[0].role).toBe('editor');
  });

  it.each([
    ['A then B', false],
    ['B then A', true],
  ])(
    'two decks for one new address, opened %s, give one user in both (FR-009)',
    async (_n, rev) => {
      const a = await sharedDeck();
      const b = await sharedDeck();
      const email = newEmail();
      const ta = await invited(a, email);
      const tb = await invited(b, email);
      for (const t of rev ? [tb, ta] : [ta, tb]) {
        const cb = await click(t);
        expect(landing(cb)).toMatch(/\/d\//);
      }
      expect(await users(email)).toHaveLength(1);
      for (const deck of [a, b]) {
        expect((await memberOf(deck.id, email))[0].accepted_at).not.toBeNull();
      }
    },
  );

  it('two mails for one new address opened concurrently give one user, both memberships, no deadlock (D505)', async () => {
    const a = await sharedDeck();
    const b = await sharedDeck();
    const email = newEmail();
    const ta = await invited(a, email);
    const tb = await invited(b, email);
    const [ra, rb] = await Promise.all([click(ta), click(tb)]);
    expect(landing(ra)).toMatch(/\/d\//);
    expect(landing(rb)).toMatch(/\/d\//);
    expect(await users(email)).toHaveLength(1);
    for (const deck of [a, b]) {
      expect((await memberOf(deck.id, email))[0].accepted_at).not.toBeNull();
    }
  });

  it('race heal: an account made directly still converts, accepts and lands', async () => {
    const deck = await sharedDeck();
    const email = newEmail();
    const token = await invited(deck, email);
    await createAccountUser(ctx.t.db, { email });
    expect(landing(await click(token))).toBe(APP_URL + '/d/' + deck.slug);
    expect((await memberOf(deck.id, email))[0].accepted_at).not.toBeNull();
    expect((await deckInviteRows(deck.id, email))[0].converted_at).not.toBeNull();
  });

  it('an invite racing the registration of its address leaves no open invite behind', async () => {
    const a = await sharedDeck();
    const b = await sharedDeck();
    const email = newEmail();
    const ta = await invited(a, email);
    const [, res] = await Promise.all([click(ta), invite(b.id, email)]);
    expect(res.status).toBeLessThan(300);
    expect(await users(email)).toHaveLength(1);
    const open = await q(
      'SELECT 1 FROM deck_invites WHERE email = $1 AND converted_at IS NULL AND cancelled_at IS NULL',
      [email],
    );
    expect(open).toHaveLength(0);
    expect(await memberOf(b.id, email)).toHaveLength(1);
  });

  it('the mail of an invite skipped as already_member still lands on the deck', async () => {
    const a = await sharedDeck();
    const b = await sharedDeck();
    const email = newEmail();
    const ta = await invited(a, email);
    const tb = await invited(b, email);
    const member = await createAccountUser(ctx.t.db, { email });
    await addMember(ctx.t.db, a, member, 'reader');
    expect(landing(await click(tb))).toBe(APP_URL + '/d/' + b.slug);
    const [row] = await deckInviteRows(a.id, email);
    expect(row.converted_at).not.toBeNull();
    expect(row.membership_id).toBeNull();
    expect(landing(await click(ta))).toBe(APP_URL + '/d/' + a.slug);
  });

  it('a second invite to the same (deck, address) updates the same row', async () => {
    const deck = await sharedDeck();
    const email = newEmail();
    await invite(deck.id, email, 'reader');
    const [before] = await deckInviteRows(deck.id, email);
    await invite(deck.id, email, 'maintainer');
    const rows = await deckInviteRows(deck.id, email);
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(before.id);
    expect(rows[0].role).toBe('maintainer');
  });

  it('opening one invite leaves the other deck invites pending, not accepted (FR-008)', async () => {
    const a = await sharedDeck();
    const b = await sharedDeck();
    const email = newEmail();
    const ta = await invited(a, email);
    await invited(b, email);
    await click(ta);
    const [m] = await memberOf(b.id, email);
    expect(m).toBeTruthy();
    expect(m.accepted_at).toBeNull();
  });

  it('a soft-deleted deck: its mail answers invite_gone, and another door skips it (deck_gone)', async () => {
    const gone = await sharedDeck();
    const live = await sharedDeck();
    const email = newEmail();
    const tGone = await invited(gone, email);
    const tLive = await invited(live, email);
    expect(
      (await ctx.app.request('/decks/' + gone.id, { method: 'DELETE', headers: ctx.as() })).status,
    ).toBe(204);
    expect(failureReason(await click(tGone))).toBe('invite_gone');
    expect(await users(email)).toHaveLength(0);

    await click(tLive);
    expect(await users(email)).toHaveLength(1);
    expect(await memberOf(gone.id, email)).toHaveLength(0);
    expect((await deckInviteRows(gone.id, email))[0].converted_at).toBeNull();
    await capture.flush();
    expectDecision(capture.lines, 'deck_invite.convert', {
      outcome: 'skipped',
      reason: 'deck_gone',
    });
  });

  describe('inviter gone (D531)', () => {
    async function coOwnerInvite(): Promise<{ email: string; token: string; coOwner: UserRow }> {
      const coOwner = await createAccountUser(ctx.t.db);
      await ctx.sessionFor(coOwner);
      const deck = await sharedDeck();
      await addMember(ctx.t.db, deck, coOwner, 'owner');
      const email = newEmail();
      const res = await invite(deck.id, email, 'reader', coOwner.email);
      expect(res.status).toBe(201);
      return { email, token: tokenOf(), coOwner };
    }

    it.each([
      [
        'soft-deleted',
        (id: string) => q('UPDATE users SET deleted_at = now() WHERE id = $1', [id]),
      ],
      [
        'demoted to maintainer',
        (id: string) => q("UPDATE memberships SET role = 'maintainer' WHERE user_id = $1", [id]),
      ],
    ])('an inviter %s: invite_gone, no user, inviter_gone recorded', async (_n, act) => {
      const { email, token, coOwner } = await coOwnerInvite();
      await act(coOwner.id);
      expect(failureReason(await click(token))).toBe('invite_gone');
      expect(await users(email)).toHaveLength(0);
      await capture.flush();
      expectDecision(capture.lines, 'deck_invite.open', {
        outcome: 'refused',
        reason: 'inviter_gone',
      });
    });
  });

  describe('re-point (D533)', () => {
    /** Registers the address through A's mail; B's unused link then carries B's membership. */
    async function registeredViaA() {
      const a = await sharedDeck();
      const b = await sharedDeck();
      const email = newEmail();
      const ta = await invited(a, email);
      const tb = await invited(b, email);
      await click(ta);
      const [bm] = await memberOf(b.id, email);
      return { b, email, tb, bm };
    }

    it('a removed pending membership answers invite_gone', async () => {
      const { b, email, tb, bm } = await registeredViaA();
      const del = await ctx.app.request('/decks/' + b.id + '/members/' + bm.user_id, {
        method: 'DELETE',
        headers: ctx.as(),
      });
      expect(del.status).toBe(204);
      expect(failureReason(await click(tb))).toBe('invite_gone');
      expect((await memberOf(b.id, email)).filter((m) => m.accepted_at)).toHaveLength(0);
    });

    it('a re-invite answers replaced for the old mail, and the new mail works', async () => {
      const { b, email, tb } = await registeredViaA();
      const next = await invited(b, email, 'editor');
      ctx.clock.advance(1000);
      expect(failureReason(await click(tb))).toBe('replaced');
      ctx.clock.reset();
      expect(landing(await click(next))).toBe(APP_URL + '/d/' + b.slug);
      expect((await memberOf(b.id, email))[0].accepted_at).not.toBeNull();
    });

    it('an expired membership answers expired', async () => {
      const { b, email, tb } = await registeredViaA();
      await q(
        "UPDATE memberships SET expires_at = now() - interval '1 day' WHERE deck_id = $1 AND accepted_at IS NULL",
        [b.id],
      );
      expect(failureReason(await click(tb))).toBe('expired');
      expect((await memberOf(b.id, email))[0].accepted_at).toBeNull();
    });
  });

  it('deck_invite.open records registered true/false and refusals by reason, never an address or token', async () => {
    const mark = capture.lines.length;
    const a = await sharedDeck();
    const b = await sharedDeck();
    const email = newEmail();
    const ta = await invited(a, email);
    const tb = await invited(b, email);
    await click(ta);
    await click(tb);

    const expiredE = newEmail();
    const tExpired = await invited(await sharedDeck(), expiredE);
    await q("UPDATE deck_invites SET expires_at = now() - interval '1 day' WHERE email = $1", [
      expiredE,
    ]);
    await click(tExpired);

    const repl = await sharedDeck();
    const replE = newEmail();
    const tOld = await invited(repl, replE);
    await invited(repl, replE);
    ctx.clock.advance(1000);
    await click(tOld);
    ctx.clock.reset();

    const cancelDeck = await sharedDeck();
    const cancelE = newEmail();
    const tCancel = await invited(cancelDeck, cancelE);
    const [row] = await deckInviteRows(cancelDeck.id, cancelE);
    await ctx.app.request('/decks/' + cancelDeck.id + '/invites/' + row.id, {
      method: 'DELETE',
      headers: ctx.as(),
    });
    await click(tCancel);

    const goneDeck = await sharedDeck();
    const goneE = newEmail();
    const tGone = await invited(goneDeck, goneE);
    await ctx.app.request('/decks/' + goneDeck.id, { method: 'DELETE', headers: ctx.as() });
    await click(tGone);

    await capture.flush();
    const lines = capture.lines.slice(mark);
    const accepted = lines.filter(
      (l) => l.event === 'deck_invite.open' && l.outcome === 'accepted',
    );
    expect(accepted.map((l) => l.registered)).toEqual([true, false]);
    for (const reason of ['expired', 'replaced', 'cancelled', 'deck_gone']) {
      expectDecision(lines, 'deck_invite.open', { outcome: 'refused', reason });
    }
    const dump = JSON.stringify(lines.filter((l) => l.event === 'deck_invite.open'));
    for (const secret of [email, expiredE, replE, cancelE, goneE, ta, tb, tOld, tCancel, tGone]) {
      expect(dump).not.toContain(secret);
    }
  });
});
