import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  authenticatorApps,
  deckDomains,
  ingestJobs,
  magicLinks,
  passkeys,
  pushSubscriptions,
  recoveryCodes,
  rememberedDevices,
  users,
  type UserRow,
} from '@gobbit/db';
import { createAccountUser, createDeck, openSession } from '@gobbit/db/test';
import { NOTHING_TO_RESET_PROBLEM, SECOND_STEP_REQUIRED_PROBLEM } from '@gobbit/shared';
import { generateToken, hashToken } from '../src/lib/tokens';
import { hashRecoveryCode } from '../src/second-step/recovery-codes';
import { captureLogger, expectDecision } from './capture-logger';
import { MemoryIngestUploads } from '../src/media/ingest-uploads';
import { json, setupApiTest } from './helpers';

const ADMIN_EMAIL = 'reset-admin@example.test';
const MINUTE = 60_000;

/** 072 D730: a platform administrator resets a person's second step. */
describe('administrator second-step reset', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({
    logger: capture.logger,
    env: { PLATFORM_ADMINS: ADMIN_EMAIL },
    ingest: {
      enabled: true,
      uploads: new MemoryIngestUploads(),
      queue: { enqueue: async () => {} },
    },
  });
  const q = async (query: string, args: unknown[] = []) =>
    (await ctx.t.pool.query(query, args)).rows;

  beforeEach(() => {
    ctx.mailer.clear();
    capture.lines.length = 0;
  });

  const addApp = (user: UserRow) =>
    ctx.t.db
      .insert(authenticatorApps)
      .values({ userId: user.id, keySealed: 'sealed', confirmedAt: ctx.clock.now(), lastStep: 1 });
  const addPasskey = (user: UserRow) =>
    ctx.t.db.insert(passkeys).values({
      userId: user.id,
      credentialId: generateToken(),
      publicKey: Buffer.from('key'),
      signCount: 0,
    });

  let adminMemo: Promise<UserRow> | undefined;
  const admin = () =>
    (adminMemo ??= createAccountUser(ctx.t.db, { email: ADMIN_EMAIL }).then(async (u) => {
      await addApp(u);
      return u;
    }));

  /** The administrator's headers, with a pass that is `age` old. */
  async function asAdmin(age = 0): Promise<Record<string, string>> {
    const secondStepAt = new Date(ctx.clock.now().getTime() - age);
    const { token } = await openSession(ctx.t.db, await admin(), { kind: 'bearer', secondStepAt });
    return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  }
  const reset = async (email: string, headers?: Record<string, string>) =>
    ctx.app.request('/admin/second-step-reset', {
      method: 'POST',
      headers: headers ?? (await asAdmin()),
      body: JSON.stringify({ email }),
    });

  const count = async (table: string, user: UserRow) =>
    (await q(`SELECT 1 FROM ${table} WHERE user_id = $1`, [user.id])).length;

  async function rawOfShare(token: string): Promise<unknown> {
    const res = await ctx.app.request('/ingest', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: `Bakery opens at 7 ${generateToken()}` }),
    });
    expect(res.status).toBe(202);
    const [job] = await ctx.t.db
      .select()
      .from(ingestJobs)
      .where(eq(ingestJobs.id, (await json(res)).id));
    return job!.raw;
  }

  it('deletes the methods, ends everything and tells the person', async () => {
    const user = await createAccountUser(ctx.t.db);
    const deck = await createDeck(ctx.t.db, user);
    await addApp(user);
    await addPasskey(user);
    await ctx.t.db
      .insert(recoveryCodes)
      .values({ userId: user.id, codeHash: hashRecoveryCode('abcd-efgh') });
    await ctx.sessionFor(user);
    const sessionHeaders = ctx.as(user.email);
    await ctx.t.db.insert(rememberedDevices).values({
      tokenHash: hashToken(generateToken()),
      userId: user.id,
      passedAt: ctx.clock.now(),
      expiresAt: new Date(ctx.clock.now().getTime() + 86_400_000),
    });
    await ctx.t.db.insert(pushSubscriptions).values({
      userId: user.id,
      endpoint: `https://push.example/${generateToken()}`,
      p256dh: 'p256',
      auth: 'auth',
    });
    const made = await ctx.app.request('/me/ingest-tokens', {
      method: 'POST',
      headers: sessionHeaders,
      body: JSON.stringify({ label: 'shortcut', deckId: deck.id }),
    });
    expect(made.status).toBe(201);
    const ingestToken: string = (await json(made)).token;
    const [domain] = await ctx.t.db
      .insert(deckDomains)
      .values({ deckId: deck.id, hostname: 'reset.deck.test', status: 'active', providerId: 'r1' })
      .returning();
    await ctx.t.db.insert(magicLinks).values({
      email: user.email,
      tokenHash: hashToken(generateToken()),
      expiresAt: new Date(ctx.clock.now().getTime() + MINUTE),
      purpose: 'handoff',
      domainId: domain!.id,
      secondStepAt: ctx.clock.now(),
    });
    expect(await rawOfShare(ingestToken)).toMatchObject({ stepPassed: true });

    const res = await reset(user.email.toUpperCase());
    expect(res.status).toBe(204);

    for (const table of [
      'authenticator_apps',
      'passkeys',
      'recovery_codes',
      'remembered_devices',
      'push_subscriptions',
    ]) {
      expect(await count(table, user), table).toBe(0);
    }
    expect((await ctx.app.request('/me', { headers: sessionHeaders })).status).toBe(401);
    expect(
      await q('SELECT 1 FROM sessions WHERE user_id = $1 AND revoked_at IS NULL', [user.id]),
    ).toEqual([]);
    expect(
      await q('SELECT second_step_at, revoked_at FROM ingest_tokens WHERE user_id = $1', [user.id]),
    ).toEqual([{ second_step_at: null, revoked_at: null }]);
    const [link] = await ctx.t.db.select().from(magicLinks).where(eq(magicLinks.email, user.email));
    expect(link!.usedAt).not.toBeNull();

    expect(ctx.mailer.sent).toHaveLength(1);
    expect(ctx.mailer.sent[0]!.to).toBe(user.email);
    expect(ctx.mailer.sent[0]!.text).toMatch(/administrator reset/);
    expect(ctx.mailer.sent[0]!.text).toMatch(/share tokens/i);

    const line = expectDecision(capture.lines, 'auth.second_step_reset', { outcome: 'reset' });
    expect(line).toMatchObject({
      actorId: (await admin()).id,
      userId: user.id,
      sessionsRevoked: 2,
      devicesForgotten: 1,
    });
    expect(line.level).toBe('warn');
    expect(JSON.stringify(capture.lines)).not.toContain(user.email);

    // A new method does not bring the token's pass back: what it sends is held.
    await addApp(user);
    expect(await rawOfShare(ingestToken)).not.toHaveProperty('stepPassed');
  });

  it('resets a person whose only method is a passkey', async () => {
    const user = await createAccountUser(ctx.t.db);
    await addPasskey(user);
    expect((await reset(user.email)).status).toBe(204);
    expect(await count('passkeys', user)).toBe(0);
  });

  it.each([
    ['an unknown address', 'no_account'],
    ['a closed account', 'no_account'],
    ['a person without a method', 'no_method'],
  ])('has nothing to reset for %s', async (who, reason) => {
    const user = await createAccountUser(ctx.t.db);
    if (who === 'a closed account') {
      await addApp(user);
      await ctx.t.db.update(users).set({ deletedAt: ctx.clock.now() }).where(eq(users.id, user.id));
    }
    // an unfinished app setup is not a method
    if (reason === 'no_method') {
      await ctx.t.db.insert(authenticatorApps).values({ userId: user.id, keySealed: 'sealed' });
    }
    const res = await reset(who === 'an unknown address' ? 'nobody@example.test' : user.email);
    expect(res.status).toBe(404);
    expect((await json(res)).type).toBe(NOTHING_TO_RESET_PROBLEM);
    expect(ctx.mailer.sent).toEqual([]);
    const line = expectDecision(capture.lines, 'auth.second_step_reset', {
      outcome: 'refused',
      reason,
    });
    expect(line.actorId).toBe((await admin()).id);
    expect(line.userId).toBe(reason === 'no_method' ? user.id : undefined);
  });

  it('asks the administrator for a pass from the last ten minutes', async () => {
    const user = await createAccountUser(ctx.t.db);
    await addApp(user);
    const res = await reset(user.email, await asAdmin(11 * MINUTE));
    expect(res.status).toBe(403);
    expect(await json(res)).toMatchObject({
      type: SECOND_STEP_REQUIRED_PROBLEM,
      reason: 'not_fresh',
    });
    expect(await count('authenticator_apps', user)).toBe(1);
    expectDecision(capture.lines, 'auth.second_step_gate', {
      outcome: 'required',
      reason: 'not_fresh',
    });
    expect((await reset(user.email, await asAdmin(9 * MINUTE))).status).toBe(204);
  });

  it('is the unknown-route 404 for everyone else', async () => {
    const user = await createAccountUser(ctx.t.db);
    await addApp(user);
    await ctx.sessionFor(user);
    const res = await reset(user.email, ctx.as(user.email));
    expect(res.status).toBe(404);
    expect((await json(res)).detail).toBe('Route not found');
    expect(await count('authenticator_apps', user)).toBe(1);
    const denied = expectDecision(capture.lines, 'admin.denied', { outcome: 'denied' });
    expect(denied.route).toBe('POST /admin/second-step-reset');
  });
});
