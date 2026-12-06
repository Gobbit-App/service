import { beforeAll, describe, expect, it } from 'vitest';
import { addMember, createAccountUser, createDeck } from '@gobbit/db/test';
import { GOOGLE_COOKIE } from '../src/lib/cookies';
import type { GoogleClient } from '../src/google/client';
import { json, sessionTokenFromSetCookie, setupApiTest } from './helpers';

const APP_URL = 'http://app.test';
const CLIENT_ID = 'client-id';

type Claims = { sub: string; email: string; email_verified: boolean };

let seq = 0;
const nextIp = () => `10.9.0.${++seq}`;
const nextEmail = () => `g-inv-${++seq}-${Date.now()}@example.test`;

function harness(mode: 'open' | 'waitlist') {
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
      REGISTRATION_MODE: mode,
    },
    googleClient,
  });
  beforeAll(async () => {
    await ctx.sessionFor(ctx.world.owner);
  });

  const q = async (sql: string, args: unknown[] = []) => (await ctx.t.pool.query(sql, args)).rows;

  async function makeLink(creator?: { id: string; email: string }) {
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    if (creator) await addMember(ctx.t.db, deck, creator as never, 'owner');
    const res = await ctx.app.request(`/decks/${deck.id}/invite-links`, {
      method: 'POST',
      headers: ctx.as(creator?.email),
      body: JSON.stringify({ name: 'Cousins', role: 'reader' }),
    });
    const link = await json(res);
    return { deck, id: link.id as string, t: new URL(link.url).searchParams.get('t')! };
  }

  async function trip(c: Claims, invite?: string) {
    claims = c;
    const ip = nextIp();
    const start = await ctx.app.request(
      `/auth/google/start${invite ? `?invite=${encodeURIComponent(invite)}` : ''}`,
      { headers: { 'x-test-ip': ip } },
    );
    expect(start.status).toBe(302);
    const state = new RegExp(`${GOOGLE_COOKIE}=([^;]+)`).exec(
      start.headers.get('Set-Cookie') ?? '',
    )![1];
    return ctx.app.request(`/auth/google/callback?code=c&state=${state}`, {
      headers: { 'x-test-ip': ip, Cookie: `${GOOGLE_COOKIE}=${state}` },
    });
  }
  const ok = (email: string, sub: string): Claims => ({ sub, email, email_verified: true });
  const userOf = (email: string) =>
    q('SELECT id, registered_via, registered_by FROM users WHERE email = $1', [email]);
  const memberships = (email: string, deckId: string) =>
    q(
      `SELECT m.role, (m.accepted_at IS NOT NULL) AS accepted FROM memberships m
       JOIN users u ON u.id = m.user_id WHERE u.email = $1 AND m.deck_id = $2`,
      [email, deckId],
    );

  return { ctx, q, makeLink, trip, ok, userOf, memberships };
}

describe('google sign-in with link invites, open registration (058 US4)', () => {
  const h = harness('open');
  const { ctx } = h;

  it('a stranger is registered by the link creator and joined in one step (FR-011)', async () => {
    const { deck, t } = await h.makeLink();
    const email = nextEmail();

    const res = await h.trip(h.ok(email, 'sub-link-new'), t);

    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe(`${APP_URL}/d/${deck.slug}`);
    expect(sessionTokenFromSetCookie(res)).toBeTruthy();
    expect(await h.userOf(email)).toMatchObject([
      { registered_via: 'link_invite', registered_by: ctx.world.owner.id },
    ]);
    expect(await h.memberships(email, deck.id)).toMatchObject([{ role: 'reader', accepted: true }]);
    expect(ctx.mailer.sent).toHaveLength(0);
  });

  it('a used link does not join a second stranger, who falls through to the normal gate', async () => {
    const { deck, t } = await h.makeLink();
    await h.trip(h.ok(nextEmail(), 'sub-first'), t);
    const email = nextEmail();

    const res = await h.trip(h.ok(email, 'sub-second'), t);

    expect(res.status).toBe(303);
    expect(await h.userOf(email)).toMatchObject([{ registered_via: 'open_sign_in' }]);
    expect(await h.memberships(email, deck.id)).toHaveLength(0);
  });

  it('an account holder is signed in and sent to the join page, not joined', async () => {
    const { deck, t } = await h.makeLink();
    const member = await createAccountUser(ctx.t.db, { email: nextEmail() });

    const res = await h.trip(h.ok(member.email, 'sub-holder'), t);

    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe(`${APP_URL}/join?t=${t}`);
    expect(sessionTokenFromSetCookie(res)).toBeTruthy();
    expect(await h.memberships(member.email, deck.id)).toHaveLength(0);
  });

  it('an address invite for another address is untouched and its address gets no user (FR-010)', async () => {
    const { t } = await h.makeLink();
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    const invited = nextEmail();
    const inv = await ctx.app.request(`/decks/${deck.id}/invites`, {
      method: 'POST',
      headers: ctx.as(),
      body: JSON.stringify({ email: invited, role: 'editor' }),
    });
    expect([200, 201]).toContain(inv.status);
    const before = await h.q('SELECT * FROM deck_invites WHERE deck_id = $1', [deck.id]);

    const res = await h.trip(h.ok(nextEmail(), 'sub-other'), t);

    expect(res.status).toBe(303);
    expect(await h.userOf(invited)).toHaveLength(0);
    expect(await h.q('SELECT * FROM deck_invites WHERE deck_id = $1', [deck.id])).toEqual(before);
  });
});

describe('google sign-in with link invites, waitlist-only (058 US4)', () => {
  const h = harness('waitlist');
  const { ctx } = h;
  const waitlisted = `${APP_URL}/auth/error?reason=waitlisted`;

  it('a stranger on a waiting link is registered and joined', async () => {
    const { deck, t } = await h.makeLink();
    const email = nextEmail();

    const res = await h.trip(h.ok(email, 'sub-wl-link'), t);

    expect(res.headers.get('Location')).toBe(`${APP_URL}/d/${deck.slug}`);
    expect(await h.userOf(email)).toMatchObject([{ registered_via: 'link_invite' }]);
    expect(await h.memberships(email, deck.id)).toHaveLength(1);
  });

  it('a second stranger on the same single-use link is not joined and is waitlisted', async () => {
    const { deck, t } = await h.makeLink();
    await h.trip(h.ok(nextEmail(), 'sub-wl-first'), t);
    const email = nextEmail();

    const res = await h.trip(h.ok(email, 'sub-wl-second'), t);

    expect(res.headers.get('Location')).toBe(waitlisted);
    expect(await h.userOf(email)).toHaveLength(0);
    expect(await h.memberships(email, deck.id)).toHaveLength(0);
  });

  it('a revoked link falls through to the waitlist', async () => {
    const { deck, id, t } = await h.makeLink();
    await h.q('UPDATE deck_invite_links SET revoked_at = now() WHERE id = $1', [id]);
    const email = nextEmail();

    const res = await h.trip(h.ok(email, 'sub-wl-revoked'), t);

    expect(res.headers.get('Location')).toBe(waitlisted);
    expect(await h.userOf(email)).toHaveLength(0);
    expect(await h.memberships(email, deck.id)).toHaveLength(0);
  });

  it('a link whose creator is no longer an owner falls through to the waitlist', async () => {
    const creator = await createAccountUser(ctx.t.db, { email: nextEmail() });
    await ctx.sessionFor(creator);
    const { deck, t } = await h.makeLink(creator);
    await h.q("UPDATE memberships SET role = 'editor' WHERE deck_id = $1 AND user_id = $2", [
      deck.id,
      creator.id,
    ]);
    const email = nextEmail();

    const res = await h.trip(h.ok(email, 'sub-wl-demoted'), t);

    expect(res.headers.get('Location')).toBe(waitlisted);
    expect(await h.userOf(email)).toHaveLength(0);
  });
});
