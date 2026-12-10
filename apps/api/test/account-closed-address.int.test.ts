import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { waitlistEntries } from '@gobbit/db';
import { addMember, createAccountUser, createDeck } from '@gobbit/db/test';
import { GOOGLE_COOKIE } from '../src/lib/cookies';
import type { GoogleClient } from '../src/google/client';
import { createClosedAddressMailer } from '../src/mail/closed-address-mailer';
import { MAIL_DECISION_LEVELS, type MailDecisions } from '../src/mail/mail.events';
import { MAIL_KINDS } from '../src/metrics/catalogue';
import { decisionLogger } from '../src/lib/decision-event';
import { createLogHash } from '../src/lib/log-hash';
import { generateToken, hashToken } from '../src/lib/tokens';
import { buildNotifyService } from '../src/push/push-wiring';
import { captureLogger, expectDecision } from './capture-logger';
import { json, setupApiTest } from './helpers';

const APP_URL = 'http://app.test';
const CLIENT_ID = 'client-id';
const ADMIN_EMAIL = 'closed-admin@example.test';

let seq = 0;
const nextEmail = () => `closed-${++seq}@example.test`;
const nextIp = () => `10.9.0.${++seq}`;

/** 060 US2: during the undo window a closed address is refused everywhere it could come back (FR-012, FR-022). */
describe('closed address (060)', () => {
  const capture = captureLogger();
  let nonce = '';
  let claims = { sub: '', email: '', email_verified: true };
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
      APP_URL,
      CORS_ORIGINS: APP_URL,
      CLIENT_IP_HEADER: 'x-test-ip',
      GOOGLE_CLIENT_ID: CLIENT_ID,
      GOOGLE_CLIENT_SECRET: 's',
      PLATFORM_ADMINS: ADMIN_EMAIL,
    },
    googleClient,
    logger: capture.logger,
  });

  beforeAll(async () => {
    await ctx.sessionFor(ctx.world.owner);
  });
  beforeEach(() => {
    ctx.mailer.clear();
    capture.lines.length = 0;
  });

  const q = async (query: string, args: unknown[] = []) =>
    (await ctx.t.pool.query(query, args)).rows;
  const hashOf = (email: string) => createLogHash(ctx.env.LOG_HASH_KEY)('email', email);
  const sentTo = (email: string) => ctx.mailer.sent.filter((m) => m.to === email);
  const ip = () => ({ 'x-test-ip': nextIp() });

  /** A live person, closed through the real route; returns the closed address. */
  async function closedAddress(): Promise<string> {
    const user = await createAccountUser(ctx.t.db, { email: nextEmail() });
    await ctx.sessionFor(user);
    const res = await ctx.app.request('/me/deletion', {
      method: 'POST',
      headers: ctx.as(user.email),
      body: JSON.stringify({ confirm: true, decks: [] }),
    });
    expect(res.status).toBe(204);
    ctx.mailer.clear();
    capture.lines.length = 0;
    return user.email;
  }

  /** Every captured event names the address only by its keyed hash. */
  async function expectNoAddress(email: string) {
    await capture.flush();
    expect(JSON.stringify(capture.lines)).not.toContain(email);
  }

  /** Gives the magic link of `where` a token the test knows. */
  async function knownToken(where: string, args: unknown[]) {
    const token = generateToken();
    const res = await ctx.t.pool.query(
      `UPDATE magic_links SET token_hash = $1 WHERE id = (SELECT id FROM magic_links WHERE ${where} ORDER BY created_at DESC LIMIT 1)`,
      [hashToken(token), ...args],
    );
    expect(res.rowCount).toBe(1);
    return token;
  }

  const click = (token: string) =>
    ctx.app.request(`/auth/callback?token=${encodeURIComponent(token)}`, { headers: ip() });
  const refused = (res: Response) => {
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toContain('/auth/error');
    expect(res.headers.get('Set-Cookie') ?? '').not.toContain('gobbit_session=');
  };
  const registerRefused = async (email: string) => {
    await capture.flush();
    const line = expectDecision(capture.lines, 'users.register', {
      outcome: 'refused',
      reason: 'account_closed',
    });
    expect(line.emailHash).toBe(hashOf(email));
    expect(await q('SELECT 1 FROM users WHERE email = $1 AND deleted_at IS NULL', [email])).toEqual(
      [],
    );
    await expectNoAddress(email);
  };

  it('the closing mail itself is sent (allowClosed)', async () => {
    const user = await createAccountUser(ctx.t.db, { email: nextEmail() });
    await ctx.sessionFor(user);
    ctx.mailer.clear();
    const res = await ctx.app.request('/me/deletion', {
      method: 'POST',
      headers: ctx.as(user.email),
      body: JSON.stringify({ confirm: true, decks: [] }),
    });
    expect(res.status).toBe(204);
    expect(sentTo(user.email)).toHaveLength(1);
    expect(sentTo(user.email)[0].allowClosed).toBe(true);
  });

  it('POST /auth/magic-link answers 202, creates no link and sends no mail', async () => {
    const email = await closedAddress();
    const res = await ctx.app.request('/auth/magic-link', {
      method: 'POST',
      headers: { ...ctx.anon(), ...ip() },
      body: JSON.stringify({ email }),
    });
    expect(res.status).toBe(200);
    expect(ctx.mailer.sent).toHaveLength(0);
    expect(await q('SELECT 1 FROM magic_links WHERE email = $1', [email])).toEqual([]);
    await capture.flush();
    const line = expectDecision(capture.lines, 'auth.magic_link', {
      outcome: 'dropped',
      reason: 'account_closed',
    });
    expect(line.emailHash).toBe(hashOf(email));
    await expectNoAddress(email);
  });

  it('POST /waitlist and the landing form answer as today with no entry and no mail', async () => {
    const email = await closedAddress();
    const api = await ctx.app.request('/waitlist', {
      method: 'POST',
      headers: { ...ctx.anon(), ...ip() },
      body: JSON.stringify({ email, kind: 'family' }),
    });
    expect(api.status).toBe(202);
    const form = await ctx.app.request('/welcome', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: APP_URL,
        ...ip(),
      },
      body: new URLSearchParams({ email, kind: 'family' }).toString(),
    });
    expect(form.status).toBe(303);
    expect(ctx.mailer.sent).toHaveLength(0);
    expect(
      await ctx.t.db
        .select()
        .from(waitlistEntries)
        .where(sql`email = ${email}`),
    ).toEqual([]);
    await capture.flush();
    const line = expectDecision(capture.lines, 'waitlist.join', {
      outcome: 'dropped',
      reason: 'account_closed',
    });
    expect(line.emailHash).toBe(hashOf(email));
    await expectNoAddress(email);
  });

  it('an invite typed to the address is created and its mail dropped; its link cannot register', async () => {
    const email = await closedAddress();
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    const res = await ctx.app.request(`/decks/${deck.id}/invites`, {
      method: 'POST',
      headers: ctx.as(),
      body: JSON.stringify({ email, role: 'reader' }),
    });
    expect(res.status).toBe(201);
    expect(
      await q('SELECT 1 FROM deck_invites WHERE deck_id = $1 AND email = $2', [deck.id, email]),
    ).toHaveLength(1);
    expect(sentTo(email)).toHaveLength(0);
    await capture.flush();
    const dropped = expectDecision(capture.lines, 'mail.send', {
      outcome: 'dropped',
      reason: 'account_closed',
    });
    expect(dropped.emailHash).toBe(hashOf(email));
    expect(dropped.template).toBeTruthy();

    const token = await knownToken(`email = $2 AND purpose = 'invite'`, [email]);
    refused(await click(token));
    await registerRefused(email);
  });

  it('a link invite callback refuses registration', async () => {
    const email = await closedAddress();
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    const link = await json(
      await ctx.app.request(`/decks/${deck.id}/invite-links`, {
        method: 'POST',
        headers: ctx.as(),
        body: JSON.stringify({ name: 'Cousins', role: 'reader' }),
      }),
    );
    const token = generateToken();
    await q(
      `INSERT INTO magic_links (email, token_hash, purpose, invite_link_id, expires_at)
       VALUES ($1, $2, 'sign_in', $3, now() + interval '1 hour')`,
      [email, hashToken(token), link.id],
    );
    refused(await click(token));
    await registerRefused(email);
    expect(
      await q(
        'SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id WHERE u.email = $1 AND m.deck_id = $2',
        [email, deck.id],
      ),
    ).toEqual([]);
  });

  it('a waitlist invite callback refuses registration', async () => {
    const email = await closedAddress();
    const admin = await createAccountUser(ctx.t.db, { email: ADMIN_EMAIL }).catch(
      async () => (await q('SELECT * FROM users WHERE email = $1', [ADMIN_EMAIL]))[0],
    );
    const [entry] = await ctx.t.db
      .insert(waitlistEntries)
      .values({
        email,
        kind: 'family',
        source: 'landing',
        status: 'invited',
        confirmedAt: new Date(),
        invitedAt: new Date(),
        invitedBy: admin.id,
        inviteExpiresAt: new Date(Date.now() + 86_400_000),
      })
      .returning();
    const token = generateToken();
    await q(
      `INSERT INTO magic_links (email, token_hash, purpose, waitlist_entry_id, expires_at)
       VALUES ($1, $2, 'sign_in', $3, now() + interval '1 hour')`,
      [email, hashToken(token), entry.id],
    );
    refused(await click(token));
    await registerRefused(email);
  });

  it('the Google callback refuses with reason=closed', async () => {
    const email = await closedAddress();
    claims = { sub: `sub-${email}`, email, email_verified: true };
    const clientIp = nextIp();
    const start = await ctx.app.request('/auth/google/start', {
      headers: { 'x-test-ip': clientIp },
    });
    const state = new RegExp(`${GOOGLE_COOKIE}=([^;]+)`).exec(
      start.headers.get('Set-Cookie') ?? '',
    )![1];
    const res = await ctx.app.request(`/auth/google/callback?code=c&state=${state}`, {
      headers: { 'x-test-ip': clientIp, Cookie: `${GOOGLE_COOKIE}=${state}` },
    });
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe(`${APP_URL}/auth/error?reason=closed`);
    expect(res.headers.get('Set-Cookie') ?? '').not.toContain('gobbit_session=');
    await registerRefused(email);
  });

  it('the worker mailer drops every template to the address, including a due reminder', async () => {
    const deck = await createDeck(ctx.t.db, ctx.world.owner, { kind: 'shared' });
    const user = await createAccountUser(ctx.t.db, { email: nextEmail() });
    await addMember(ctx.t.db, deck, user, 'editor');
    await ctx.sessionFor(user);
    const created = await ctx.app.request(`/decks/${deck.slug}/items`, {
      method: 'POST',
      headers: ctx.as(user.email),
      body: JSON.stringify({
        type: 'reminder',
        title: 'Closed person reminder',
        payload: {
          deadline: new Date(Date.now() + 86_400_000).toISOString(),
          showBefore: { amount: 1, unit: 'hours' },
          dismiss: { userIds: [], mode: 'writers' },
          timeZone: 'Europe/London',
        },
      }),
    });
    expect(created.status).toBe(201);
    const { id } = await json(created);
    await ctx.t.db.execute(
      sql`update reminders set deadline = date_trunc('milliseconds', now() - interval '5 minutes') where item_id = ${id}`,
    );
    await ctx.t.db.execute(
      sql`update items set payload = jsonb_set(payload, '{deadline}', to_jsonb(to_char((now() - interval '5 minutes') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))) where id = ${id}`,
    );
    const res = await ctx.app.request('/me/deletion', {
      method: 'POST',
      headers: ctx.as(user.email),
      body: JSON.stringify({ confirm: true, decks: [] }),
    });
    expect(res.status).toBe(204);
    ctx.mailer.clear();
    capture.lines.length = 0;

    // built as in worker.ts
    const mailer = createClosedAddressMailer(ctx.mailer, {
      isClosed: async (email) =>
        (await q('SELECT 1 FROM users WHERE email = $1 AND deleted_at IS NOT NULL', [email]))
          .length > 0,
      logHash: createLogHash(ctx.env.LOG_HASH_KEY),
      decisions: decisionLogger<MailDecisions>('mail', {
        levels: MAIL_DECISION_LEVELS,
        parent: capture.logger,
      }),
    });
    await buildNotifyService({
      db: ctx.t.db,
      env: ctx.env,
      mailer,
      push: null,
      logger: capture.logger,
    }).tick('job-closed');
    for (const kind of MAIL_KINDS) {
      await mailer.send({ kind, to: user.email, subject: 's', text: 't', html: 'h' });
    }
    expect(sentTo(user.email)).toHaveLength(0);
    await capture.flush();
    const dropped = capture.lines.filter(
      (l) => l.event === 'mail.send' && l.reason === 'account_closed',
    );
    expect(dropped.length).toBeGreaterThanOrEqual(MAIL_KINDS.length);
    expect(dropped.every((l) => l.emailHash === hashOf(user.email))).toBe(true);
    await expectNoAddress(user.email);
  });
});
