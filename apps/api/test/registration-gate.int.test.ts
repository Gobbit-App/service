import { beforeEach, describe, expect, it } from 'vitest';
import { createAccountUser, createDeck } from '@gobbit/db/test';
import { generateToken, hashToken } from '../src/lib/tokens';
import { captureLogger, expectDecision } from './capture-logger';
import { RATE_MAGIC_LINK_PER_EMAIL } from '@gobbit/shared';
import { RATE_WINDOW_MS, windowStart } from '../src/lib/rate-window';
import { json, OWNER_EMAIL, setupApiTest, tokenFromMail, type ApiTestContext } from './helpers';

const IP_HEADER = 'x-test-ip';
const APP_URL = 'http://app.test';
const HOUR_MS = 3_600_000;

let ipSeq = 0;
const nextIp = () => `10.9.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`;
let emailSeq = 0;
const nextEmail = () => `gate-${++emailSeq}@example.test`;

function harness(ctx: ApiTestContext) {
  const requestLink = (email: string) =>
    ctx.app.request('/auth/magic-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [IP_HEADER]: nextIp() },
      body: JSON.stringify({ email }),
    });
  const callback = (token: string) =>
    ctx.app.request(`/auth/callback?token=${encodeURIComponent(token)}`, {
      headers: { [IP_HEADER]: nextIp() },
    });
  const user = async (email: string) =>
    (
      await ctx.t.pool.query(
        'SELECT id, registered_via, registered_by FROM users WHERE email = $1',
        [email],
      )
    ).rows[0] as
      { id: string; registered_via: string | null; registered_by: string | null } | undefined;
  const links = async (email: string) =>
    (await ctx.t.pool.query('SELECT used_at FROM magic_links WHERE email = $1', [email])).rows;
  /** A sign-in link minted outside the gate, e.g. requested before the mode switched to waitlist. */
  const plantSignInLink = async (email: string) => {
    const token = generateToken();
    await ctx.t.pool.query(
      `INSERT INTO magic_links (email, token_hash, purpose, expires_at)
       VALUES ($1, $2, 'sign_in', $3)`,
      [email, hashToken(token), new Date(ctx.clock.now().getTime() + HOUR_MS)],
    );
    return token;
  };
  return { requestLink, callback, user, links, plantSignInLink };
}

describe('registration gate in waitlist mode (D222, D241)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({ env: { CLIENT_IP_HEADER: IP_HEADER }, logger: capture.logger });
  const h = harness(ctx);

  beforeEach(() => {
    ctx.mailer.clear();
    capture.lines.length = 0;
  });

  it('answers an unknown address exactly like a known one and lists it instead', async () => {
    const unknown = nextEmail();

    const known = await h.requestLink(OWNER_EMAIL);
    const listed = await h.requestLink(unknown);

    expect(listed.status).toBe(known.status);
    expect(await json(listed)).toEqual(await json(known));
    expect(await h.user(unknown)).toBeUndefined();
    expect(await h.links(unknown)).toHaveLength(0);
    const { rows } = await ctx.t.pool.query(
      'SELECT source, kind FROM waitlist_entries WHERE email = $1',
      [unknown],
    );
    expect(rows).toEqual([{ source: 'sign_in', kind: 'other' }]);

    await capture.flush();
    expectDecision(capture.lines, 'auth.magic_link', { outcome: 'sent' });
    expectDecision(capture.lines, 'auth.magic_link', { outcome: 'waitlisted' });
    const logged = JSON.stringify(capture.lines);
    expect(logged).not.toContain(unknown);
    expect(logged).not.toContain(OWNER_EMAIL);
  });

  it('refuses a sign-in link for an address without a user and keeps the link unused', async () => {
    const unknown = nextEmail();
    const token = await h.plantSignInLink(unknown);

    const res = await h.callback(token);

    expect(res.status).toBe(401);
    const body = await json(res);
    expect(body.type).toBe('/problems/magic-link-invalid');
    expect(body.detail).toBe('Registration is closed');
    expect(await h.user(unknown)).toBeUndefined();
    expect(await h.links(unknown)).toEqual([{ used_at: null }]);

    await capture.flush();
    expectDecision(capture.lines, 'auth.callback', { outcome: 'failed', reason: 'closed' });
    expectDecision(capture.lines, 'users.register', {
      outcome: 'refused',
      reason: 'registration_closed',
    });
    expect(JSON.stringify(capture.lines)).not.toContain(unknown);
  });

  it('registers a deck invitee as deck_invite by the inviter, who can then sign in', async () => {
    const invitee = nextEmail();
    const owner = await h.user(OWNER_EMAIL);

    const invite = await ctx.app.request('/decks/family/invites', {
      method: 'POST',
      headers: ctx.as(),
      body: JSON.stringify({ email: invitee, role: 'reader' }),
    });
    expect(invite.status).toBe(201);

    expect(await h.user(invitee)).toBeUndefined();
    expect((await h.callback(tokenFromMail(ctx.mailer))).status).toBe(303);
    expect(await h.user(invitee)).toMatchObject({
      registered_via: 'deck_invite',
      registered_by: owner!.id,
    });

    ctx.mailer.clear();
    await h.requestLink(invitee);
    expect((await h.callback(tokenFromMail(ctx.mailer))).status).toBe(303);

    await capture.flush();
    expectDecision(capture.lines, 'users.register', { outcome: 'created' });
  });

  it('leaves an existing user untouched when they are invited again', async () => {
    const before = await h.user(OWNER_EMAIL);
    await h.requestLink(OWNER_EMAIL);
    expect((await h.callback(tokenFromMail(ctx.mailer))).status).toBe(303);
    expect(await h.user(OWNER_EMAIL)).toEqual(before);
  });
});

describe('registration gate with APP_URL (D222)', () => {
  const ctx = setupApiTest({ env: { CLIENT_IP_HEADER: IP_HEADER, APP_URL } });
  const h = harness(ctx);

  it('redirects a closed sign-in to the web error page', async () => {
    const res = await h.callback(await h.plantSignInLink(nextEmail()));
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe(`${APP_URL}/auth/error?reason=closed`);
  });
});

describe('registration gate in open mode (D222)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({
    env: { CLIENT_IP_HEADER: IP_HEADER, REGISTRATION_MODE: 'open' },
    logger: capture.logger,
  });
  const h = harness(ctx);

  it('registers an unknown address on sign-in as open_sign_in', async () => {
    const fresh = nextEmail();

    await h.requestLink(fresh);
    expect((await h.callback(tokenFromMail(ctx.mailer))).status).toBe(303);

    expect(await h.user(fresh)).toMatchObject({
      registered_via: 'open_sign_in',
      registered_by: null,
    });
    const { rows } = await ctx.t.pool.query('SELECT 1 FROM waitlist_entries WHERE email = $1', [
      fresh,
    ]);
    expect(rows).toHaveLength(0);

    await capture.flush();
    expectDecision(capture.lines, 'users.register', { outcome: 'created' });
    expect(expectDecision(capture.lines, 'auth.callback', { outcome: 'signed_in' })).toMatchObject({
      created: true,
    });
    expect(JSON.stringify(capture.lines)).not.toContain(fresh);
  });
});

/** 055 FR-007, FR-010, D512: a waiting deck invite is a door in waitlist mode. */
describe('sign-in through a waiting deck invite (055, D512)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({ env: { CLIENT_IP_HEADER: IP_HEADER }, logger: capture.logger });
  const h = harness(ctx);

  beforeEach(() => {
    ctx.mailer.clear();
    capture.lines.length = 0;
  });

  async function invite(
    email: string,
    o: {
      inviter?: { id: string; accountId: string };
      deckId?: string;
      invitedAt?: Date;
      expiresAt?: Date;
      cancelled?: boolean;
      deckDeleted?: boolean;
    } = {},
  ) {
    const inviter = o.inviter ?? ctx.world.owner;
    const deckId = o.deckId ?? (await createDeck(ctx.t.db, inviter)).id;
    if (o.deckDeleted)
      await ctx.t.pool.query('UPDATE decks SET deleted_at = now() WHERE id = $1', [deckId]);
    const now = ctx.clock.now();
    const { rows } = await ctx.t.pool.query(
      `INSERT INTO deck_invites (deck_id, email, role, invited_by, invited_at, expires_at, cancelled_at)
       VALUES ($1, $2, 'reader', $3, $4, $5, $6) RETURNING id`,
      [
        deckId,
        email,
        inviter.id,
        o.invitedAt ?? now,
        o.expiresAt ?? new Date(now.getTime() + 24 * HOUR_MS),
        o.cancelled ? now : null,
      ],
    );
    return { id: rows[0].id as string, deckId };
  }

  it('sends a sign-in link, identical to the waitlist answer, and registers on opening', async () => {
    const email = nextEmail();
    const other = await createAccountUser(ctx.t.db, { email: nextEmail() });
    await createDeck(ctx.t.db, other);
    const older = await invite(email, {
      invitedAt: new Date(ctx.clock.now().getTime() - HOUR_MS),
    });
    const newer = await invite(email, { inviter: other, invitedAt: ctx.clock.now() });

    const waitlisted = await h.requestLink(nextEmail());
    ctx.mailer.clear();
    const res = await h.requestLink(email);
    expect(res.status).toBe(waitlisted.status);
    expect(await json(res)).toEqual(await json(waitlisted));
    expect(await h.links(email)).toHaveLength(1);
    const { rows: entries } = await ctx.t.pool.query(
      'SELECT 1 FROM waitlist_entries WHERE email = $1',
      [email],
    );
    expect(entries).toHaveLength(0);

    expect((await h.callback(tokenFromMail(ctx.mailer))).status).toBe(303);

    expect(await h.user(email)).toMatchObject({
      registered_via: 'deck_invite',
      registered_by: other.id,
    });
    const { rows: personal } = await ctx.t.pool.query(
      `SELECT d.slug FROM decks d JOIN users u ON u.account_id = d.owner_account_id
       WHERE u.email = $1 AND d.is_default`,
      [email],
    );
    expect(personal).toHaveLength(1);
    const { rows: ms } = await ctx.t.pool.query(
      `SELECT m.deck_id, m.accepted_at FROM memberships m JOIN users u ON u.id = m.user_id
       WHERE u.email = $1 AND m.deck_id = ANY($2)`,
      [email, [older.deckId, newer.deckId]],
    );
    expect(ms).toHaveLength(2);
    expect(ms.every((m) => m.accepted_at === null)).toBe(true);
  });

  const refused: [string, (email: string) => Promise<unknown>][] = [
    ['expired', (e) => invite(e, { expiresAt: new Date(ctx.clock.now().getTime() - HOUR_MS) })],
    ['cancelled', (e) => invite(e, { cancelled: true })],
    ['on a deleted deck', (e) => invite(e, { deckDeleted: true })],
    [
      'from an inviter who is not an owner',
      async (e) => {
        const stranger = await createAccountUser(ctx.t.db, { email: nextEmail() });
        const deck = await createDeck(ctx.t.db, ctx.world.owner);
        return invite(e, { inviter: stranger, deckId: deck.id });
      },
    ],
  ];
  it.each(refused)('an invite that is %s gets the waitlist and no user', async (_n, plant) => {
    const email = nextEmail();
    await plant(email);

    expect((await h.requestLink(email)).status).toBeLessThan(300);

    expect(await h.links(email)).toHaveLength(0);
    expect(await h.user(email)).toBeUndefined();
    const { rows } = await ctx.t.pool.query(
      'SELECT source FROM waitlist_entries WHERE email = $1',
      [email],
    );
    expect(rows).toEqual([{ source: 'sign_in' }]);
  });

  it('registers without waitlist approval (FR-010)', async () => {
    const email = nextEmail();
    await invite(email);
    await h.requestLink(email);
    expect((await h.callback(tokenFromMail(ctx.mailer))).status).toBe(303);
    expect((await h.user(email))?.registered_via).toBe('deck_invite');
    await capture.flush();
    expectDecision(capture.lines, 'users.register', { outcome: 'created' });
  });
});

/** 052 D477 / FR-018: registering outside the waitlist flow takes the address off the list. */
describe('waitlist tidy on registration (052, D477)', () => {
  const ADMIN = 'gate-admin@example.test';
  const ctx = setupApiTest({
    env: { CLIENT_IP_HEADER: IP_HEADER, PLATFORM_ADMINS: ADMIN },
  });
  const h = harness(ctx);

  async function waiting(email: string) {
    const at = ctx.clock.now();
    const { rows } = await ctx.t.pool.query(
      `INSERT INTO waitlist_entries (email, kind, source, status, confirmed_at)
       VALUES ($1, 'family', 'landing', 'confirmed', $2) RETURNING id`,
      [email, at],
    );
    return rows[0].id as string;
  }
  const entry = async (id: string) =>
    (await ctx.t.pool.query('SELECT status, removed_by FROM waitlist_entries WHERE id = $1', [id]))
      .rows[0];
  const events = async (id: string) =>
    (
      await ctx.t.pool.query(
        'SELECT action, actor_id FROM waitlist_events WHERE entry_id = $1 ORDER BY created_at',
        [id],
      )
    ).rows;

  it('a mailed deck invite removes a confirmed entry with a null-actor event', async () => {
    const email = nextEmail();
    const id = await waiting(email);
    const res = await ctx.app.request('/decks/family/invites', {
      method: 'POST',
      headers: ctx.as(),
      body: JSON.stringify({ email, role: 'reader' }),
    });
    expect(res.status).toBe(201);
    expect(await entry(id)).toEqual({ status: 'confirmed', removed_by: null });
    expect((await h.callback(tokenFromMail(ctx.mailer))).status).toBe(303);
    expect(await entry(id)).toEqual({ status: 'removed', removed_by: null });
    expect(await events(id)).toEqual([{ action: 'removed', actor_id: null }]);
  });

  it('registering through an invite link removes a confirmed entry with a null-actor event', async () => {
    const email = nextEmail();
    const id = await waiting(email);
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    const made = await json(
      await ctx.app.request(`/decks/${deck.id}/invite-links`, {
        method: 'POST',
        headers: ctx.as(),
        body: JSON.stringify({ name: 'Cousins', role: 'reader' }),
      }),
    );
    const invite = new URL(made.url).searchParams.get('t');
    const sent = await ctx.app.request('/auth/magic-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [IP_HEADER]: nextIp() },
      body: JSON.stringify({ email, invite }),
    });
    expect(sent.status).toBe(200);
    expect((await h.callback(tokenFromMail(ctx.mailer))).status).toBe(303);

    expect((await h.user(email))?.registered_via).toBe('link_invite');
    expect(await entry(id)).toEqual({ status: 'removed', removed_by: null });
    expect(await events(id)).toEqual([{ action: 'removed', actor_id: null }]);
  });

  it('a failing removed event rolls back the user and the removal together', async () => {
    const email = nextEmail();
    const id = await waiting(email);
    const sent = await ctx.app.request('/decks/family/invites', {
      method: 'POST',
      headers: ctx.as(),
      body: JSON.stringify({ email, role: 'reader' }),
    });
    expect(sent.status).toBe(201);
    await ctx.t.pool.query(`
      CREATE FUNCTION fail_removed_event() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'removed event refused'; END $$;
      CREATE TRIGGER fail_removed_event BEFORE INSERT ON waitlist_events
      FOR EACH ROW EXECUTE FUNCTION fail_removed_event()`);
    try {
      const res = await h.callback(tokenFromMail(ctx.mailer));
      expect(res.status).toBeGreaterThanOrEqual(500);
    } finally {
      await ctx.t.pool.query(
        'DROP TRIGGER fail_removed_event ON waitlist_events; DROP FUNCTION fail_removed_event()',
      );
    }
    expect(await h.user(email)).toBeUndefined();
    expect(await entry(id)).toEqual({ status: 'confirmed', removed_by: null });
    expect(await events(id)).toEqual([]);
  });

  it('a waitlist_invite still marks its entry invited', async () => {
    const admin = await createAccountUser(ctx.t.db, { email: ADMIN });
    await ctx.sessionFor(admin);
    const email = nextEmail();
    const id = await waiting(email);
    const res = await ctx.app.request(`/admin/waitlist/${id}/invite`, {
      method: 'POST',
      headers: ctx.as(ADMIN),
    });
    expect(res.status).toBe(201);
    expect((await entry(id)).status).toBe('invited');
    expect(await events(id)).toEqual([{ action: 'invited', actor_id: admin.id }]);
  });

  it('a refused registration leaves the entry', async () => {
    const email = nextEmail();
    const id = await waiting(email);
    const res = await h.callback(await h.plantSignInLink(email));
    expect(res.status).toBe(401);
    expect(await h.user(email)).toBeUndefined();
    expect(await entry(id)).toEqual({ status: 'confirmed', removed_by: null });
    expect(await events(id)).toEqual([]);
  });
});

/** 055 FR-007, FR-019, D511, D512: an invited waitlist entry is a door; every door marks it registered. */
describe('invited waitlist entry as a door (055)', () => {
  const ADMIN = 'gate-wl-admin@example.test';
  const capture = captureLogger();
  const ctx = setupApiTest({
    env: { CLIENT_IP_HEADER: IP_HEADER, PLATFORM_ADMINS: ADMIN, APP_URL },
    logger: capture.logger,
  });
  const h = harness(ctx);
  let admin: Awaited<ReturnType<typeof createAccountUser>> | undefined;

  beforeEach(() => {
    ctx.mailer.clear();
    capture.lines.length = 0;
    const at = ctx.clock.now();
    ctx.clock.advance(windowStart(at).getTime() + RATE_WINDOW_MS - at.getTime() + 1_000);
  });

  /** An entry the admin invited, with or without a ride-along deck invite. */
  async function invitedEntry(email: string, o: { rideAlong?: boolean; expired?: boolean } = {}) {
    admin ??= await createAccountUser(ctx.t.db, { email: ADMIN });
    const now = ctx.clock.now();
    const expires = new Date(now.getTime() + (o.expired ? -HOUR_MS : 24 * HOUR_MS));
    let deckInviteId: string | null = null;
    let deckId: string | null = null;
    if (o.rideAlong) {
      deckId = (await createDeck(ctx.t.db, admin)).id;
      const { rows } = await ctx.t.pool.query(
        `INSERT INTO deck_invites (deck_id, email, role, invited_by, invited_at, expires_at)
         VALUES ($1, $2, 'reader', $3, $4, $5) RETURNING id`,
        [deckId, email, admin.id, now, expires],
      );
      deckInviteId = rows[0].id;
    }
    const { rows } = await ctx.t.pool.query(
      `INSERT INTO waitlist_entries (email, kind, source, status, confirmed_at, invited_at, invited_by,
                                     invite_expires_at, deck_invite_id, invite_mailed_at)
       VALUES ($1, 'family', 'landing', 'invited', $2, $2, $3, $4, $5, $2) RETURNING id`,
      [email, now, admin.id, expires, deckInviteId],
    );
    return { id: rows[0].id as string, admin, deckId };
  }
  const entry = async (id: string) =>
    (
      await ctx.t.pool.query('SELECT status, registered_at FROM waitlist_entries WHERE id = $1', [
        id,
      ])
    ).rows[0] as { status: string; registered_at: Date | null };

  it('a deck-invite mail registers the address and marks the entry registered (FR-019)', async () => {
    const email = nextEmail();
    const { id } = await invitedEntry(email);
    const sent = await ctx.app.request('/decks/family/invites', {
      method: 'POST',
      headers: ctx.as(),
      body: JSON.stringify({ email, role: 'reader' }),
    });
    expect(sent.status).toBe(201);
    expect((await h.callback(tokenFromMail(ctx.mailer))).status).toBe(303);

    expect((await h.user(email))?.registered_via).toBe('deck_invite');
    const row = await entry(id);
    expect(row.status).toBe('invited');
    expect(row.registered_at).not.toBeNull();
    await capture.flush();
    expect(
      expectDecision(capture.lines, 'waitlist.registered', {
        outcome: 'registered',
        via: 'deck_invite',
      }),
    ).toMatchObject({ entryId: id });
  });

  it('a link invite registers the address and marks the entry registered (FR-019)', async () => {
    const email = nextEmail();
    const { id } = await invitedEntry(email);
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    const made = await json(
      await ctx.app.request(`/decks/${deck.id}/invite-links`, {
        method: 'POST',
        headers: ctx.as(),
        body: JSON.stringify({ name: 'Cousins', role: 'reader' }),
      }),
    );
    const invite = new URL(made.url).searchParams.get('t');
    const sent = await ctx.app.request('/auth/magic-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [IP_HEADER]: nextIp() },
      body: JSON.stringify({ email, invite }),
    });
    expect(sent.status).toBe(200);
    expect((await h.callback(tokenFromMail(ctx.mailer))).status).toBe(303);

    expect((await h.user(email))?.registered_via).toBe('link_invite');
    const row = await entry(id);
    expect(row.status).toBe('invited');
    expect(row.registered_at).not.toBeNull();
    await capture.flush();
    expectDecision(capture.lines, 'waitlist.registered', {
      outcome: 'registered',
      via: 'link_invite',
    });
  });

  it('opening a waitlist sign-in link registers waitlist_invite by the admin (FR-007, D512)', async () => {
    const email = nextEmail();
    const { id, admin, deckId } = await invitedEntry(email, { rideAlong: true });

    const waitlisted = await h.requestLink(nextEmail());
    ctx.mailer.clear();
    const res = await h.requestLink(email);
    expect(res.status).toBe(waitlisted.status);
    expect(await json(res)).toEqual(await json(waitlisted));
    expect(await h.links(email)).toHaveLength(1);
    const { rows: tied } = await ctx.t.pool.query(
      'SELECT waitlist_entry_id FROM magic_links WHERE email = $1',
      [email],
    );
    expect(tied).toEqual([{ waitlist_entry_id: id }]);
    await capture.flush();
    expectDecision(capture.lines, 'auth.magic_link', { outcome: 'sent', via: 'waitlist_invite' });

    const cb = await h.callback(tokenFromMail(ctx.mailer));
    expect(cb.status).toBe(303);
    expect(cb.headers.get('Location')).toBe(`${APP_URL}/`);

    expect(await h.user(email)).toMatchObject({
      registered_via: 'waitlist_invite',
      registered_by: admin.id,
    });
    const row = await entry(id);
    expect(row.status).toBe('invited');
    expect(row.registered_at).not.toBeNull();
    const { rows: ms } = await ctx.t.pool.query(
      `SELECT m.accepted_at FROM memberships m JOIN users u ON u.id = m.user_id
       WHERE u.email = $1 AND m.deck_id = $2`,
      [email, deckId],
    );
    expect(ms).toEqual([{ accepted_at: null }]);
    await capture.flush();
    expectDecision(capture.lines, 'waitlist.registered', {
      outcome: 'registered',
      via: 'waitlist_invite',
    });
  });

  it('over the per-email limit an invited unknown address gets 429 and no link', async () => {
    const email = nextEmail();
    await invitedEntry(email);
    for (let i = 0; i < RATE_MAGIC_LINK_PER_EMAIL; i++) {
      expect((await h.requestLink(email)).status).toBe(200);
    }
    ctx.mailer.clear();

    const res = await h.requestLink(email);

    expect(res.status).toBe(429);
    expect(await h.links(email)).toHaveLength(RATE_MAGIC_LINK_PER_EMAIL);
    expect(ctx.mailer.sent).toHaveLength(0);
  });
});

describe('sign-in link on an invited entry in open mode (055 FR-019)', () => {
  const ctx = setupApiTest({
    env: { CLIENT_IP_HEADER: IP_HEADER, REGISTRATION_MODE: 'open' },
  });
  const h = harness(ctx);

  it('registers open_sign_in and marks the entry registered, still invited', async () => {
    const email = nextEmail();
    const admin = await createAccountUser(ctx.t.db, { email: nextEmail() });
    const now = ctx.clock.now();
    const { rows } = await ctx.t.pool.query(
      `INSERT INTO waitlist_entries (email, kind, source, status, confirmed_at, invited_at, invited_by, invite_expires_at)
       VALUES ($1, 'family', 'landing', 'invited', $2, $2, $3, $4) RETURNING id`,
      [email, now, admin.id, new Date(now.getTime() + 24 * HOUR_MS)],
    );

    await h.requestLink(email);
    expect((await h.callback(tokenFromMail(ctx.mailer))).status).toBe(303);

    expect((await h.user(email))?.registered_via).toBe('open_sign_in');
    const { rows: after } = await ctx.t.pool.query(
      'SELECT status, registered_at FROM waitlist_entries WHERE id = $1',
      [rows[0].id],
    );
    expect(after[0].status).toBe('invited');
    expect(after[0].registered_at).not.toBeNull();
  });
});

/** 055 US3, SC-004, SC-006: every door gives one user, one personal deck, the right provenance and landing. */
describe('every registration door ends alike (055 US3)', () => {
  const ADMIN = 'gate-doors-admin@example.test';
  const ctx = setupApiTest({
    env: { CLIENT_IP_HEADER: IP_HEADER, PLATFORM_ADMINS: ADMIN, APP_URL },
  });
  const h = harness(ctx);

  beforeEach(() => {
    ctx.mailer.clear();
    const at = ctx.clock.now();
    ctx.clock.advance(windowStart(at).getTime() + RATE_WINDOW_MS - at.getTime() + 1_000);
  });

  let admin: Awaited<ReturnType<typeof createAccountUser>> | undefined;
  async function invitedEntry(email: string, deckId?: string) {
    admin ??= await createAccountUser(ctx.t.db, { email: ADMIN });
    const now = ctx.clock.now();
    const expires = new Date(now.getTime() + 24 * HOUR_MS);
    let deckInviteId: string | null = null;
    if (deckId) {
      const { rows } = await ctx.t.pool.query(
        `INSERT INTO deck_invites (deck_id, email, role, invited_by, invited_at, expires_at)
         VALUES ($1, $2, 'reader', $3, $4, $5) RETURNING id`,
        [deckId, email, ctx.world.owner.id, now, expires],
      );
      deckInviteId = rows[0].id;
    }
    await ctx.t.pool.query(
      `INSERT INTO waitlist_entries (email, kind, source, status, confirmed_at, invited_at, invited_by,
                                     invite_expires_at, deck_invite_id, invite_mailed_at)
       VALUES ($1, 'family', 'landing', 'invited', $2, $2, $3, $4, $5, $2)`,
      [email, now, admin.id, expires, deckInviteId],
    );
    return admin!;
  }
  const slugOf = async (deckId: string) =>
    (await ctx.t.pool.query('SELECT slug FROM decks WHERE id = $1', [deckId])).rows[0]
      .slug as string;

  type Outcome = {
    loc: string | null;
    via: string;
    by: string | null;
    lands: 'personal' | string;
    second?: string;
  };
  const doors: [string, (email: string) => Promise<Outcome>][] = [
    [
      'deck-invite mail',
      async (email) => {
        const second = await createDeck(
          ctx.t.db,
          await createAccountUser(ctx.t.db, { email: nextEmail() }),
        );
        await ctx.t.pool.query(
          `INSERT INTO deck_invites (deck_id, email, role, invited_by, invited_at, expires_at)
           VALUES ($1, $2, 'reader', $3, $4, $5)`,
          [
            second.id,
            email,
            ctx.world.owner.id,
            ctx.clock.now(),
            new Date(ctx.clock.now().getTime() + HOUR_MS),
          ],
        );
        const sent = await ctx.app.request('/decks/family/invites', {
          method: 'POST',
          headers: ctx.as(),
          body: JSON.stringify({ email, role: 'reader' }),
        });
        expect(sent.status).toBe(201);
        const cb = await h.callback(tokenFromMail(ctx.mailer));
        return {
          loc: cb.headers.get('Location'),
          via: 'deck_invite',
          by: ctx.world.owner.id,
          lands: 'family',
          second: second.id,
        };
      },
    ],
    [
      'link invite',
      async (email) => {
        const deck = await createDeck(ctx.t.db, ctx.world.owner);
        const made = await json(
          await ctx.app.request(`/decks/${deck.id}/invite-links`, {
            method: 'POST',
            headers: ctx.as(),
            body: JSON.stringify({ name: 'Cousins', role: 'reader' }),
          }),
        );
        const res = await ctx.app.request('/auth/magic-link', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', [IP_HEADER]: nextIp() },
          body: JSON.stringify({ email, invite: new URL(made.url).searchParams.get('t') }),
        });
        expect(res.status).toBe(200);
        const cb = await h.callback(tokenFromMail(ctx.mailer));
        return {
          loc: cb.headers.get('Location'),
          via: 'link_invite',
          by: ctx.world.owner.id,
          lands: await slugOf(deck.id),
        };
      },
    ],
    [
      'waitlist invite with a deck',
      async (email) => {
        const deck = await createDeck(ctx.t.db, ctx.world.owner);
        const admin = await invitedEntry(email, deck.id);
        await h.requestLink(email);
        const cb = await h.callback(tokenFromMail(ctx.mailer));
        return {
          loc: cb.headers.get('Location'),
          via: 'waitlist_invite',
          by: admin.id,
          lands: 'personal',
          second: deck.id,
        };
      },
    ],
    [
      'waitlist invite without a deck',
      async (email) => {
        const admin = await invitedEntry(email);
        await h.requestLink(email);
        const cb = await h.callback(tokenFromMail(ctx.mailer));
        return {
          loc: cb.headers.get('Location'),
          via: 'waitlist_invite',
          by: admin.id,
          lands: 'personal',
        };
      },
    ],
  ];

  it.each(doors)('%s', async (_name, run) => {
    const email = nextEmail();
    const out = await run(email);

    const { rows: users } = await ctx.t.pool.query(
      'SELECT id, account_id, registered_via, registered_by FROM users WHERE email = $1',
      [email],
    );
    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({ registered_via: out.via, registered_by: out.by });
    const { rows: personal } = await ctx.t.pool.query(
      'SELECT slug FROM decks WHERE owner_account_id = $1 AND is_default',
      [users[0].account_id],
    );
    expect(personal).toHaveLength(1);
    const { rows: mine } = await ctx.t.pool.query(
      'SELECT deck_id, accepted_at FROM memberships WHERE user_id = $1',
      [users[0].id],
    );
    if (out.second) expect(mine.find((m) => m.deck_id === out.second)?.accepted_at).toBeNull();
    expect(out.loc).toBe(`${APP_URL}${out.lands === 'personal' ? '/' : `/d/${out.lands}`}`);
  });
});
