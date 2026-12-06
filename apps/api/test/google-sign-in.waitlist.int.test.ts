import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { sessions, users } from '@gobbit/db';
import { createAccountUser, createDeck } from '@gobbit/db/test';
import { GOOGLE_COOKIE } from '../src/lib/cookies';
import type { GoogleClient } from '../src/google/client';
import { captureLogger } from './capture-logger';
import { sessionTokenFromSetCookie, setupApiTest } from './helpers';

const APP_URL = 'http://app.test';
const CLIENT_ID = 'client-id';
const DAY_MS = 86_400_000;

type Claims = { sub: string; email: string; email_verified: boolean };

let seq = 0;
const nextIp = () => `10.6.0.${++seq}`;

describe('google sign-in in waitlist-only mode (058 US3, D549)', () => {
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
      REGISTRATION_MODE: 'waitlist',
      GOOGLE_CLIENT_ID: CLIENT_ID,
      GOOGLE_CLIENT_SECRET: 's',
      APP_URL,
      CLIENT_IP_HEADER: 'x-test-ip',
    },
    googleClient,
    logger: capture.logger,
  });

  beforeEach(() => ctx.mailer.clear());

  async function trip(c: Claims) {
    claims = c;
    const ip = nextIp();
    const start = await ctx.app.request('/auth/google/start', { headers: { 'x-test-ip': ip } });
    const state = new RegExp(`${GOOGLE_COOKIE}=([^;]+)`).exec(
      start.headers.get('Set-Cookie') ?? '',
    )![1];
    return ctx.app.request(`/auth/google/callback?code=c&state=${state}`, {
      headers: { 'x-test-ip': ip, Cookie: `${GOOGLE_COOKIE}=${state}` },
    });
  }

  const ok = (email: string, sub: string): Claims => ({ sub, email, email_verified: true });
  const userRows = (email: string) => ctx.t.db.select().from(users).where(eq(users.email, email));
  const entries = async (email: string) =>
    (
      await ctx.t.pool.query(
        'SELECT status, source, kind, confirmed_at FROM waitlist_entries WHERE email = $1',
        [email],
      )
    ).rows;
  const sessionTotal = async () => (await ctx.t.db.select().from(sessions)).length;

  it('lists an unknown address as confirmed, with no user, session or mail, once however often', async () => {
    const email = 'g-wait@example.test';
    const sessionsBefore = await sessionTotal();

    const res = await trip(ok(email, 'sub-wait'));
    expect(res.headers.get('Location')).toBe(`${APP_URL}/auth/error?reason=waitlisted`);
    expect(sessionTokenFromSetCookie(res)).toBeFalsy();
    expect(await userRows(email)).toHaveLength(0);
    expect(await sessionTotal()).toBe(sessionsBefore);
    expect(ctx.mailer.sent).toHaveLength(0);
    const first = await entries(email);
    expect(first).toMatchObject([{ status: 'confirmed', source: 'sign_in', kind: 'other' }]);
    expect(first[0].confirmed_at).toBeTruthy();

    const again = await trip(ok(email, 'sub-wait'));
    expect(again.headers.get('Location')).toBe(`${APP_URL}/auth/error?reason=waitlisted`);
    expect(await entries(email)).toHaveLength(1);
    expect(ctx.mailer.sent).toHaveLength(0);
  });

  it('confirms an existing pending entry in place, with no mail', async () => {
    const email = 'g-pending@example.test';
    await ctx.t.pool.query(
      `INSERT INTO waitlist_entries (email, kind, source, status, confirm_token_hash, confirm_expires_at)
       VALUES ($1, 'other', 'landing', 'pending', 'h', $2)`,
      [email, new Date(ctx.clock.now().getTime() + DAY_MS)],
    );
    const res = await trip(ok(email, 'sub-pending'));
    expect(res.headers.get('Location')).toBe(`${APP_URL}/auth/error?reason=waitlisted`);
    const rows = await entries(email);
    expect(rows).toMatchObject([{ status: 'confirmed', source: 'landing' }]);
    expect(rows[0].confirmed_at).toBeTruthy();
    expect(ctx.mailer.sent).toHaveLength(0);
  });

  it('still signs in an address that has an account', async () => {
    const u = await createAccountUser(ctx.t.db, { email: 'g-member@example.test' });
    const res = await trip(ok(u.email, 'sub-member'));
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe(`${APP_URL}/`);
    expect(sessionTokenFromSetCookie(res)).toBeTruthy();
    expect(await entries(u.email)).toHaveLength(0);
  });

  it('still registers an address with a waiting invite, without a mail or a waitlist entry', async () => {
    const email = 'g-invited@example.test';
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    await ctx.t.pool.query(
      `INSERT INTO deck_invites (deck_id, email, role, invited_by, expires_at)
       VALUES ($1, $2, 'reader', $3, $4)`,
      [deck.id, email, ctx.world.owner.id, new Date(ctx.clock.now().getTime() + DAY_MS)],
    );
    const res = await trip(ok(email, 'sub-invited'));
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe(`${APP_URL}/`);
    expect(sessionTokenFromSetCookie(res)).toBeTruthy();
    const rows = await userRows(email);
    expect(rows).toHaveLength(1);
    expect(rows[0].registeredVia).toBe('deck_invite');
    expect(await entries(email)).toHaveLength(0);
    expect(ctx.mailer.sent).toHaveLength(0);
  });
});
