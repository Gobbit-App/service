import { beforeEach, describe, expect, it } from 'vitest';
import { magicLinks, rememberedDevices, sessions } from '@gobbit/db';
import { createAccountUser, openSession } from '@gobbit/db/test';
import { createPruneSignIns } from '../src/jobs/prune-sign-ins';
import { createMagicLinksRepo } from '../src/repositories/magic-links.repo';
import { createSecondStepRepo } from '../src/repositories/second-step.repo';
import { createSessionsRepo } from '../src/repositories/sessions.repo';
import { setupApiTest, tokenFromMail } from './helpers';

const ADMIN_EMAIL = 'prune-admin@example.test';
const DAY_MS = 86_400_000;
const NOW = new Date();
const inDays = (days: number) => new Date(NOW.getTime() + days * DAY_MS);

describe('daily prune of sign-in links and sessions', () => {
  const ctx = setupApiTest({ env: { PLATFORM_ADMINS: ADMIN_EMAIL } });
  const prune = (now = NOW) =>
    createPruneSignIns({
      links: createMagicLinksRepo(ctx.t.db),
      sessions: createSessionsRepo(ctx.t.db),
      devices: createSecondStepRepo(ctx.t.db),
      now: () => now,
    })('job-1');

  beforeEach(async () => {
    await ctx.t.db.delete(magicLinks);
    await ctx.t.db.delete(sessions);
    await ctx.t.db.delete(rememberedDevices);
  });

  it('deletes links 3 days after the later of expiry and creation', async () => {
    const link = (tokenHash: string, createdAt: Date, expiresAt: Date, usedAt?: Date) => ({
      email: 'prune@example.test',
      purpose: 'sign_in' as const,
      tokenHash,
      createdAt,
      expiresAt,
      usedAt,
    });
    const epoch = new Date(0);
    await ctx.t.db
      .insert(magicLinks)
      .values([
        link('expired-old', inDays(-3.2), inDays(-3.1)),
        link('used-old', inDays(-3.2), inDays(-3.1), inDays(-3.15)),
        link('epoch-old', inDays(-3.1), epoch),
        link('expired-recent', inDays(-10), inDays(-2.9)),
        link('epoch-recent', inDays(-2.9), epoch),
        link('live-long', inDays(-10), inDays(1)),
        link('live-used', inDays(-10), inDays(1), inDays(-9)),
      ]);

    expect(await prune()).toEqual({ linksDeleted: 3, sessionsDeleted: 0, devicesDeleted: 0 });
    const left = await ctx.t.db.select({ hash: magicLinks.tokenHash }).from(magicLinks);
    expect(left.map((r) => r.hash).sort()).toEqual([
      'epoch-recent',
      'expired-recent',
      'live-long',
      'live-used',
    ]);
  });

  it('deletes sessions 1 day after expiry or revocation', async () => {
    const user = await createAccountUser(ctx.t.db);
    const add = async (userAgent: string, expiresAt: Date, revokedAt?: Date) => {
      const { token } = await openSession(ctx.t.db, user, { userAgent, expiresAt });
      if (revokedAt) await createSessionsRepo(ctx.t.db).revokeAllForUser(user.id, revokedAt);
      return token;
    };
    // The revoked ones first: revoking ends every live session of the user.
    await add('revoked-old', inDays(80), inDays(-1.1));
    await add('revoked-recent', inDays(80), inDays(-0.9));
    await add('expired-old', inDays(-1.1));
    await add('expired-recent', inDays(-0.9));
    const live = await add('live', inDays(80));

    expect(await prune()).toEqual({ linksDeleted: 0, sessionsDeleted: 2, devicesDeleted: 0 });
    const left = await ctx.t.db.select({ name: sessions.userAgent }).from(sessions);
    expect(left.map((r) => r.name).sort()).toEqual(['expired-recent', 'live', 'revoked-recent']);
    const me = await ctx.app.request('/me', { headers: { Authorization: `Bearer ${live}` } });
    expect(me.status).toBe(200);
  });

  it('deletes remembered devices once they expire', async () => {
    const user = await createAccountUser(ctx.t.db);
    const repo = createSecondStepRepo(ctx.t.db);
    const add = (tokenHash: string, expiresAt: Date) =>
      repo.addDevice({ tokenHash, userId: user.id, passedAt: inDays(-14), expiresAt });
    await add('a'.repeat(64), NOW);
    await add('b'.repeat(64), inDays(0.1));

    expect(await prune()).toEqual({ linksDeleted: 0, sessionsDeleted: 0, devicesDeleted: 1 });
    const left = await ctx.t.db
      .select({ hash: rememberedDevices.tokenHash })
      .from(rememberedDevices);
    expect(left).toEqual([{ hash: 'b'.repeat(64) }]);
  });

  it('waitlist_summary still says joined once the session is gone', async () => {
    const email = 'prune-invited@example.test';
    const admin = await createAccountUser(ctx.t.db, { email: ADMIN_EMAIL });
    await ctx.t.pool.query(
      `INSERT INTO waitlist_entries (email, kind, source, status, confirmed_at, invited_at, invited_by,
                                     invite_expires_at, invite_mailed_at)
       VALUES ($1, 'family', 'landing', 'invited', $2, $2, $3, $4, $2)`,
      [email, NOW, admin.id, inDays(5)],
    );
    const summary = async () =>
      (await ctx.t.pool.query('SELECT status, entries FROM waitlist_summary')).rows;
    expect(await summary()).toEqual([{ status: 'invited', entries: 1 }]);

    await ctx.app.request('/auth/magic-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const token = encodeURIComponent(tokenFromMail(ctx.mailer));
    expect((await ctx.app.request(`/auth/callback?token=${token}`)).status).toBe(303);
    expect(await summary()).toEqual([{ status: 'joined', entries: 1 }]);

    expect(await prune(inDays(365))).toEqual({
      linksDeleted: 1,
      sessionsDeleted: 1,
      devicesDeleted: 0,
    });
    expect(await summary()).toEqual([{ status: 'joined', entries: 1 }]);
  });
});
