import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { deckDomains, decks } from '@gobbit/db';
import { createAccountUser, createDeck, openSession } from '@gobbit/db/test';
import { captureLogger, expectDecision } from './capture-logger';
import { hashToken } from '../src/lib/tokens';
import { setupApiTest, TEST_API_URL, tokenFromMail } from './helpers';

const MAIN = 'app.test';
const DECK_COOKIE = '__Host-gobbit_session';

/** 062 D598: sessions are bound to the host they were made on. */
describe('session cookie and binding (062, D598)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({
    env: {
      APP_URL: `http://${MAIN}`,
      COOKIE_DOMAIN: 'app.test',
      CORS_ORIGINS: `http://${MAIN}`,
    },
    logger: capture.logger,
  });

  let n = 0;
  async function domain() {
    const hostname = `h${++n}.deck.test`;
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    const [row] = await ctx.t.db
      .insert(deckDomains)
      .values({ deckId: deck.id, hostname, status: 'active', providerId: `p-${hostname}` })
      .returning();
    return { ...row, hostname };
  }

  async function session(domainId?: string) {
    const user = await createAccountUser(ctx.t.db);
    return openSession(ctx.t.db, user, { kind: 'cookie', domainId });
  }

  const me = (host: string, cookie?: string) =>
    ctx.app.request('/me', { headers: { host, ...(cookie ? { Cookie: cookie } : {}) } });

  it('a scoped session works on its deck host with the __Host- cookie only', async () => {
    const a = await domain();
    const { token } = await session(a.id);
    expect((await me(a.hostname, `${DECK_COOKIE}=${token}`)).status).toBe(200);
    // a plain cookie (tossed by a sibling subdomain) is not read
    expect((await me(a.hostname, `gobbit_session=${token}`)).status).toBe(401);
    // and the __Host- cookie means nothing on main
    expect((await me(MAIN, `${DECK_COOKIE}=${token}`)).status).toBe(401);
  });

  it('refuses a main session on a deck host and a scoped one elsewhere (wrong_host)', async () => {
    const a = await domain();
    const b = await domain();
    const main = await session();
    const scoped = await session(a.id);

    expect((await me(a.hostname, `${DECK_COOKIE}=${main.token}`)).status).toBe(401);
    expect((await me(b.hostname, `${DECK_COOKIE}=${scoped.token}`)).status).toBe(401);
    expect((await me(MAIN, `gobbit_session=${scoped.token}`)).status).toBe(401);

    await capture.flush();
    const line = expectDecision(capture.lines, 'session.scope', {
      outcome: 'refused',
      reason: 'wrong_host',
    });
    expect(line.sessionId).toBe(scoped.session.id);
    expect(line.domainId).toBe(a.id);
  });

  it('logout on a deck host clears the host-only cookie, whatever COOKIE_DOMAIN says', async () => {
    const a = await domain();
    const { token } = await session(a.id);
    const res = await ctx.app.request('/auth/logout', {
      method: 'POST',
      headers: {
        host: a.hostname,
        Cookie: `${DECK_COOKIE}=${token}`,
        Origin: `http://${a.hostname}`,
      },
    });
    expect(res.status).toBe(204);
    const set = res.headers.get('Set-Cookie')!;
    expect(set).toContain(`${DECK_COOKIE}=;`);
    expect(set).toContain('Secure');
    expect(set).toContain('Path=/');
    expect(set).not.toContain('Domain');
  });

  it('main keeps gobbit_session with COOKIE_DOMAIN', async () => {
    const { token } = await session();
    const res = await ctx.app.request('/auth/logout', {
      method: 'POST',
      headers: { host: MAIN, Cookie: `gobbit_session=${token}`, Origin: `http://${MAIN}` },
    });
    const set = res.headers.get('Set-Cookie')!;
    expect(res.status).toBe(204);
    expect(set).toContain('gobbit_session=;');
    expect(set).toContain('Domain=app.test');
  });
});

/** 062 D600: every sign-in token is bound to the host it was asked for. */
describe('magic links on a deck host (062, D600, FR-009, FR-011-FR-013)', () => {
  const MAIN_ORIGIN = `http://${MAIN}`;
  const ctx = setupApiTest({
    env: {
      APP_URL: MAIN_ORIGIN,
      COOKIE_DOMAIN: MAIN,
      CORS_ORIGINS: MAIN_ORIGIN,
      CLIENT_IP_HEADER: 'x-test-ip',
      GOOGLE_CLIENT_ID: 'id',
      GOOGLE_CLIENT_SECRET: 'secret',
    },
  });

  let n = 0;
  const ip = () => `10.1.0.${++n}`;
  async function domain(language: 'en' | 'he' = 'en') {
    const hostname = `l${++n}.deck.test`;
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    await ctx.t.db.update(decks).set({ language }).where(eq(decks.id, deck.id));
    const [row] = await ctx.t.db
      .insert(deckDomains)
      .values({ deckId: deck.id, hostname, status: 'active', providerId: `p-${hostname}` })
      .returning();
    return { ...row, deck, origin: `http://${hostname}` };
  }

  const ask = (host: string, email: string, extra: Record<string, unknown> = {}) =>
    ctx.app.request('/auth/magic-link', {
      method: 'POST',
      headers: { host, 'Content-Type': 'application/json', 'x-test-ip': ip() },
      body: JSON.stringify({ email, ...extra }),
    });
  const callback = (host: string, token: string) =>
    ctx.app.request(`/auth/callback?token=${encodeURIComponent(token)}`, {
      headers: { host, 'x-test-ip': ip() },
    });
  const member = async (email = `m-${++n}@example.test`) => {
    const user = await createAccountUser(ctx.t.db, { email });
    return user;
  };
  const scopedOf = async (token: string) => {
    const { rows } = await ctx.t.pool.query(
      'SELECT s.domain_id FROM sessions s WHERE s.token_hash = $1',
      [hashToken(token)],
    );
    return rows[0]?.domain_id ?? null;
  };

  it('mails a link on the deck origin in the deck language, and signs in there only', async () => {
    const a = await domain('he');
    const user = await member();
    ctx.mailer.clear();
    expect((await ask(a.hostname, user.email, { next: '/c/general' })).status).toBe(200);
    const mail = ctx.mailer.last()!;
    expect(mail.text).toContain(`${a.origin}/api/auth/callback?token=`);
    expect(mail.subject).toBe('קישור ההתחברות שלך ל-Gobbit');
    const token = tokenFromMail(ctx.mailer);
    const { rows } = await ctx.t.pool.query(
      'SELECT domain_id FROM magic_links WHERE token_hash = $1',
      [hashToken(token)],
    );
    expect(rows[0].domain_id).toBe(a.id);

    const res = await callback(a.hostname, token);
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe('/c/general');
    const set = res.headers.get('Set-Cookie')!;
    expect(set).toContain(`${DECK_COOKIE}=`);
    expect(set).not.toContain('Domain');
    const session = /__Host-gobbit_session=([^;]+)/.exec(set)![1];
    expect(await scopedOf(session)).toBe(a.id);
  });

  it('refuses the link on main and on another deck host without using it (wrong_host)', async () => {
    const a = await domain();
    const b = await domain();
    const user = await member();
    await ask(a.hostname, user.email);
    const token = tokenFromMail(ctx.mailer);

    for (const host of [MAIN, b.hostname]) {
      const res = await callback(host, token);
      expect(res.status).toBe(303);
      expect(res.headers.get('Location')).toMatch(/\/auth\/error\?reason=wrong_host$/);
      expect(res.headers.get('Set-Cookie')).toBeNull();
    }
    expect((await callback(a.hostname, token)).headers.get('Set-Cookie')).toContain(DECK_COOKIE);
  });

  it('refuses a main link opened on a deck host, relative to that host', async () => {
    const a = await domain();
    const user = await member();
    await ask(MAIN, user.email);
    const res = await callback(a.hostname, tokenFromMail(ctx.mailer));
    expect(res.headers.get('Location')).toBe('/auth/error?reason=wrong_host');
    expect(res.headers.get('Set-Cookie')).toBeNull();
  });

  it.each(['//evil.test', 'https://evil.test/x', '/\\evil.test'])(
    'next=%s lands on /',
    async (next) => {
      const a = await domain();
      const user = await member();
      await ask(a.hostname, user.email, { next });
      const res = await callback(a.hostname, tokenFromMail(ctx.mailer));
      expect(res.headers.get('Location')).toBe('/');
    },
  );

  it('Google start and callback are 404 on a deck host', async () => {
    const a = await domain();
    for (const path of ['/auth/google/start', '/auth/google/callback?code=x&state=y']) {
      expect((await ctx.app.request(path, { headers: { host: a.hostname } })).status).toBe(404);
    }
  });

  it('an unknown address joins the waitlist; its confirm mail names the main domain in English', async () => {
    const a = await domain('he');
    ctx.mailer.clear();
    const email = `new-${++n}@example.test`;
    expect((await ask(a.hostname, email)).status).toBe(200);
    const mail = ctx.mailer.last()!;
    expect(mail.to).toBe(email);
    expect(mail.subject).toBe('Join the Gobbit waitlist');
    expect(mail.text).toContain(`${TEST_API_URL}/waitlist/confirm?token=`);
    expect(mail.text).not.toContain(a.hostname);
    const { rows } = await ctx.t.pool.query('SELECT 1 FROM users WHERE email = $1', [email]);
    expect(rows).toHaveLength(0);
  });
});

describe('registration on a deck host (062, FR-024)', () => {
  const ctx = setupApiTest({
    env: {
      APP_URL: `http://${MAIN}`,
      CLIENT_IP_HEADER: 'x-test-ip',
      REGISTRATION_MODE: 'open',
    },
  });

  it('an account first made on a deck host is the same account on main', async () => {
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    const hostname = 'reg.deck.test';
    await ctx.t.db
      .insert(deckDomains)
      .values({ deckId: deck.id, hostname, status: 'active', providerId: 'p-reg' });
    const email = 'first-on-deck@example.test';
    const send = (host: string, i: number) =>
      ctx.app.request('/auth/magic-link', {
        method: 'POST',
        headers: { host, 'Content-Type': 'application/json', 'x-test-ip': `10.2.0.${i}` },
        body: JSON.stringify({ email }),
      });
    await send(hostname, 1);
    const first = await ctx.app.request(`/auth/callback?token=${tokenFromMail(ctx.mailer)}`, {
      headers: { host: hostname, 'x-test-ip': '10.2.0.2' },
    });
    expect(first.status).toBe(303);
    await send(MAIN, 3);
    const second = await ctx.app.request(`/auth/callback?token=${tokenFromMail(ctx.mailer)}`, {
      headers: { host: MAIN, 'x-test-ip': '10.2.0.4' },
    });
    expect(second.headers.get('Set-Cookie')).toContain('gobbit_session=');
    const { rows } = await ctx.t.pool.query(
      'SELECT count(*)::int AS n FROM users WHERE email = $1',
      [email],
    );
    expect(rows[0].n).toBe(1);
  });
});
