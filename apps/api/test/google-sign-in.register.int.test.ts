import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { googleIdentities } from '@gobbit/db';
import { createAccountUser, createDeck } from '@gobbit/db/test';
import { GOOGLE_COOKIE, SESSION_COOKIE } from '../src/lib/cookies';
import type { GoogleClient } from '../src/google/client';
import { captureLogger, expectDecision } from './capture-logger';
import { json, sessionTokenFromSetCookie, setupApiTest } from './helpers';

const APP_URL = 'http://app.test';
const CLIENT_ID = 'client-id';
const HOUR_MS = 3_600_000;

type Claims = { sub: string; email: string; email_verified: boolean };

let seq = 0;
const nextIp = () => `10.6.0.${++seq}`;
let emailSeq = 0;
const nextEmail = () => `g-reg-${++emailSeq}@example.test`;

describe('google sign-in registers a new person (058 US2)', () => {
  const capture = captureLogger();
  let nonce = '';
  let claims: Claims;
  const googleClient: GoogleClient = {
    authorizeUrl: async (p) => {
      nonce = p.nonce;
      return `https://google.test/authorize?state=${p.state}`;
    },
    exchangeCode: async () => {
      const body = {
        iss: 'https://accounts.google.com',
        aud: CLIENT_ID,
        exp: Math.floor(Date.now() / 1000) + 600,
        nonce,
        ...claims,
      };
      return `h.${Buffer.from(JSON.stringify(body)).toString('base64url')}.s`;
    },
  };
  const ctx = setupApiTest({
    env: {
      GOOGLE_CLIENT_ID: CLIENT_ID,
      GOOGLE_CLIENT_SECRET: 's',
      APP_URL,
      CLIENT_IP_HEADER: 'x-test-ip',
      REGISTRATION_MODE: 'open',
      PLATFORM_ADMINS: 'wl-admin@example.test',
    },
    googleClient,
    logger: capture.logger,
  });

  beforeEach(() => {
    ctx.mailer.clear();
    capture.lines.length = 0;
  });

  async function start(c: Claims) {
    claims = c;
    const ip = nextIp();
    const res = await ctx.app.request('/auth/google/start', { headers: { 'x-test-ip': ip } });
    expect(res.status).toBe(302);
    const state = new RegExp(`${GOOGLE_COOKIE}=([^;]+)`).exec(
      res.headers.get('Set-Cookie') ?? '',
    )![1];
    return { ip, state };
  }
  const callback = ({ ip, state }: { ip: string; state: string }) =>
    ctx.app.request(`/auth/google/callback?code=c&state=${state}`, {
      headers: { 'x-test-ip': ip, Cookie: `${GOOGLE_COOKIE}=${state}` },
    });
  const trip = async (c: Claims) => callback(await start(c));
  const ok = (email: string, sub: string): Claims => ({ sub, email, email_verified: true });
  const q = async <T>(sql: string, args: unknown[]) =>
    (await ctx.t.pool.query(sql, args)).rows as T[];
  const userOf = (email: string) =>
    q<{ id: string; registered_via: string; registered_by: string | null }>(
      'SELECT id, registered_via, registered_by FROM users WHERE email = $1',
      [email],
    );
  const personalDecks = (email: string) =>
    q<{ slug: string }>(
      `SELECT d.slug FROM decks d JOIN users u ON u.account_id = d.owner_account_id
       WHERE u.email = $1 AND d.is_default`,
      [email],
    );
  const memberships = (email: string, deckIds: string[]) =>
    q<{ deck_id: string; accepted_at: Date | null }>(
      `SELECT m.deck_id, m.accepted_at FROM memberships m JOIN users u ON u.id = m.user_id
       WHERE u.email = $1 AND m.deck_id = ANY($2)`,
      [email, deckIds],
    );
  const identities = (userId: string) =>
    ctx.t.db.select().from(googleIdentities).where(eq(googleIdentities.userId, userId));
  const me = (res: Response) =>
    ctx.app.request('/me', {
      headers: { Cookie: `${SESSION_COOKIE}=${sessionTokenFromSetCookie(res)}` },
    });

  async function deckInvite(email: string, inviter: { id: string }, invitedAt: Date) {
    const deck = await createDeck(ctx.t.db, inviter as never);
    await ctx.t.pool.query(
      `INSERT INTO deck_invites (deck_id, email, role, invited_by, invited_at, expires_at)
       VALUES ($1, $2, 'reader', $3, $4, $5)`,
      [deck.id, email, inviter.id, invitedAt, new Date(invitedAt.getTime() + 24 * HOUR_MS)],
    );
    return { deckId: deck.id };
  }

  it('registers a fresh address: one user, one personal deck, open_sign_in, identity, no mail', async () => {
    const email = nextEmail();
    const res = await trip(ok(email, 'sub-fresh'));

    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe(`${APP_URL}/`);
    expect(ctx.mailer.sent).toHaveLength(0);
    const rows = await userOf(email);
    expect(rows).toMatchObject([{ registered_via: 'open_sign_in', registered_by: null }]);
    expect(await personalDecks(email)).toHaveLength(1);
    expect(await identities(rows[0].id)).toMatchObject([{ subject: 'sub-fresh' }]);
    expect((await json(await me(res))).user.id).toBe(rows[0].id);
    await capture.flush();
    expectDecision(capture.lines, 'users.register', {
      outcome: 'created',
      via: 'open_sign_in',
      method: 'google',
    });
  });

  it('a waiting deck invite is the door and stays pending, not accepted', async () => {
    const email = nextEmail();
    const inviter = await createAccountUser(ctx.t.db, { email: nextEmail() });
    const inv = await deckInvite(email, inviter, ctx.clock.now());

    const res = await trip(ok(email, 'sub-deck-invite'));

    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe(`${APP_URL}/`);
    expect(ctx.mailer.sent).toHaveLength(0);
    expect(await userOf(email)).toMatchObject([
      { registered_via: 'deck_invite', registered_by: inviter.id },
    ]);
    expect(await personalDecks(email)).toHaveLength(1);
    const ms = await memberships(email, [inv.deckId]);
    expect(ms).toHaveLength(1);
    expect(ms[0].accepted_at).toBeNull();
  });

  it('a waiting waitlist invite is the door and its entry is marked registered', async () => {
    const email = nextEmail();
    const admin = await createAccountUser(ctx.t.db, { email: 'wl-admin@example.test' });
    const now = ctx.clock.now();
    const { rows } = await ctx.t.pool.query(
      `INSERT INTO waitlist_entries (email, kind, source, status, confirmed_at, invited_at, invited_by,
                                     invite_expires_at, invite_mailed_at)
       VALUES ($1, 'family', 'landing', 'invited', $2, $2, $3, $4, $2) RETURNING id`,
      [email, now, admin.id, new Date(now.getTime() + 24 * HOUR_MS)],
    );

    const res = await trip(ok(email, 'sub-wl-invite'));

    expect(res.status).toBe(303);
    expect(await userOf(email)).toMatchObject([
      { registered_via: 'waitlist_invite', registered_by: admin.id },
    ]);
    const [entry] = await q<{ registered_at: Date | null }>(
      'SELECT registered_at FROM waitlist_entries WHERE id = $1',
      [rows[0].id],
    );
    expect(entry.registered_at).not.toBeNull();
  });

  it('with two waiting invites the newest is the door and the other stays pending', async () => {
    const email = nextEmail();
    const older = await createAccountUser(ctx.t.db, { email: nextEmail() });
    const newer = await createAccountUser(ctx.t.db, { email: nextEmail() });
    const a = await deckInvite(email, older, new Date(ctx.clock.now().getTime() - HOUR_MS));
    const b = await deckInvite(email, newer, ctx.clock.now());

    await trip(ok(email, 'sub-two'));

    expect(await userOf(email)).toMatchObject([
      { registered_via: 'deck_invite', registered_by: newer.id },
    ]);
    const ms = await memberships(email, [a.deckId, b.deckId]);
    expect(ms).toHaveLength(2);
    expect(ms.every((m) => m.accepted_at === null)).toBe(true);
  });

  it('a concurrent double callback for one new address makes one user', async () => {
    const email = nextEmail();
    const attempt = await start(ok(email, 'sub-race'));

    const results = await Promise.all([callback(attempt), callback(attempt)]);

    expect(results.some((r) => r.status === 303)).toBe(true);
    const rows = await userOf(email);
    expect(rows).toHaveLength(1);
    expect(await personalDecks(email)).toHaveLength(1);
    expect(await identities(rows[0].id)).toHaveLength(1);
  });

  it('replaces the identity row of a soft-deleted user when the same Google account registers again (FR-003)', async () => {
    const email = nextEmail();
    const old = await createAccountUser(ctx.t.db, { email });
    await trip(ok(email, 'sub-reborn'));
    expect(await identities(old.id)).toHaveLength(1);
    await ctx.t.pool.query('UPDATE users SET deleted_at = now(), email = $2 WHERE id = $1', [
      old.id,
      `deleted-${old.id}@example.test`,
    ]);

    const res = await trip(ok(email, 'sub-reborn'));

    expect(res.status).toBe(303);
    const [fresh] = await userOf(email);
    expect(fresh.id).not.toBe(old.id);
    expect(await identities(old.id)).toHaveLength(0);
    expect(await identities(fresh.id)).toMatchObject([{ subject: 'sub-reborn' }]);
    expect((await json(await me(res))).user.id).toBe(fresh.id);
  });
});
