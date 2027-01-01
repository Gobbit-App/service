import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { deckInviteLinks, magicLinks, type UserRow, rememberedDevices } from '@gobbit/db';
import { createAccountUser, createDeck, openSession } from '@gobbit/db/test';
import { generateToken, hashToken } from '../src/lib/tokens';
import { captureLogger, expectDecision } from './capture-logger';
import { setupApiTest } from './helpers';
// @ts-expect-error plain .mjs without types
import { createServer } from '../../../e2e/fake-cloudflare/server.mjs';

const ADMIN_EMAIL = 'sessions-admin@example.test';

const server = createServer();
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const root = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const cfEnv = { CLOUDFLARE_API_TOKEN: 't', CLOUDFLARE_ZONE_ID: 'z', CLOUDFLARE_API_URL: root };
const HOUR = 3_600_000;

/** 062: failure and removal end everything bearing the domain; restore revives none (D598, D615). */
describe('domain sessions, links and invite links end (062, D598)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({
    env: { PLATFORM_ADMINS: ADMIN_EMAIL, ...cfEnv },
    logger: capture.logger,
  });
  let admin: UserRow;
  let n = 0;

  beforeAll(async () => {
    admin = await createAccountUser(ctx.t.db, { email: ADMIN_EMAIL });
    await ctx.sessionFor(admin);
  });
  afterAll(() => server.close());
  beforeEach(() => {
    capture.lines.length = 0;
  });

  const call = (method: string, path: string, body?: unknown) =>
    ctx.app.request(path, {
      method,
      headers: ctx.as(ADMIN_EMAIL),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const q = async (sql: string, args: unknown[] = []) => (await ctx.t.pool.query(sql, args)).rows;
  const control = (hostname: string, body: unknown) =>
    fetch(`${root}/__control/custom_hostnames/${hostname}`, {
      method: 'POST',
      body: JSON.stringify(body),
    });

  /** An active domain with: 2 sessions + 1 main session, 3 unconsumed + 1 used + 1 main magic link, 3 invite links. */
  async function activeDomain() {
    const hostname = `s${++n}.example.org`;
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    const res = await call('POST', '/admin/domains', { deckId: deck.id, hostname });
    const { id } = (await res.json()) as { id: string };
    await control(hostname, { status: 'active', sslStatus: 'active' });
    await call('POST', `/admin/domains/${id}/check`);
    // activation was "two hours ago": an older invite link predates it
    await q(
      `update deck_domains set status_changed_at = now() - interval '2 hours' where id = $1`,
      [id],
    );

    const user = await createAccountUser(ctx.t.db);
    const db = ctx.t.db;
    const scoped = [
      await openSession(db, user, { kind: 'cookie', domainId: id }),
      await openSession(db, user, { kind: 'bearer', domainId: id }),
    ];
    const main = await openSession(db, user, { kind: 'cookie' });
    for (const domainId of [id, null]) {
      await db.insert(rememberedDevices).values({
        tokenHash: hashToken(generateToken()),
        userId: user.id,
        domainId: domainId,
        passedAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
      });
    }

    const link = (
      purpose: 'sign_in' | 'invite' | 'handoff',
      domainId: string | null,
      used = false,
    ) =>
      db
        .insert(magicLinks)
        .values({
          email: user.email,
          tokenHash: `h-${++n}-${Math.random()}`,
          purpose,
          domainId,
          expiresAt: new Date(Date.now() + HOUR),
          usedAt: used ? new Date() : null,
        })
        .returning()
        .then((r) => r[0]!);
    const mls = [await link('sign_in', id), await link('invite', id), await link('handoff', id)];
    const used = await link('sign_in', id, true);
    const mainLink = await link('sign_in', null);

    const invite = async (createdAt: Date) =>
      (
        await db
          .insert(deckInviteLinks)
          .values({
            deckId: deck.id,
            token: `t-${++n}-${Math.random()}`,
            name: 'x',
            role: 'reader',
            createdBy: ctx.world.owner.id,
            expiresAt: new Date(Date.now() + 24 * HOUR),
            createdAt,
          })
          .returning()
      )[0]!;
    const older = await invite(new Date(Date.now() - 5 * HOUR));
    const since = [await invite(new Date(Date.now() - HOUR)), await invite(new Date())];

    return { id, hostname, deck, scoped, main, mls, used, mainLink, older, since };
  }

  const liveSessions = async (ids: string[]) =>
    (await q(`select id from sessions where id = any($1) and revoked_at is null`, [ids])).length;
  const expired = async (id: string) =>
    (await q(`select expires_at <= now() as e from magic_links where id = $1`, [id]))[0].e;
  const inviteState = async (id: string) =>
    (await ctx.t.db.select().from(deckInviteLinks).where(eq(deckInviteLinks.id, id)))[0]!;

  it('failure ends sessions, magic links and exposed invite links, with counts and a decision', async () => {
    const d = await activeDomain();
    await control(d.hostname, { status: 'moved', sslStatus: 'active' });
    await call('POST', `/admin/domains/${d.id}/check`);

    expect(await liveSessions(d.scoped.map((s) => s.session.id))).toBe(0);
    expect(await liveSessions([d.main.session.id])).toBe(1);
    for (const m of d.mls) expect(await expired(m.id)).toBe(true);
    expect(await expired(d.mainLink.id)).toBe(false);
    for (const l of d.since) {
      const row = await inviteState(l.id);
      expect(row.revokedAt).not.toBeNull();
      expect(row.revokedBy).toBeNull();
    }
    expect((await inviteState(d.older.id)).revokedAt).toBeNull();

    const [audit] = await q(
      `select sessions_ended, links_expired, invite_links_revoked from deck_domain_changes where domain_id = $1 and reason = 'failed'`,
      [d.id],
    );
    expect(audit).toEqual({ sessions_ended: 2, links_expired: 3, invite_links_revoked: 2 });
    await capture.flush();
    const line = expectDecision(capture.lines, 'domain.sessions_ended', {
      outcome: 'ended',
      reason: 'failed',
    });
    expect(line).toMatchObject({
      domainId: d.id,
      sessionsEnded: 2,
      devicesForgotten: 1,
      linksExpired: 3,
      inviteLinksRevoked: 2,
    });
  });

  it('a restore brings none of it back', async () => {
    const d = await activeDomain();
    await control(d.hostname, { status: 'moved', sslStatus: 'active' });
    await call('POST', `/admin/domains/${d.id}/check`);
    await control(d.hostname, { status: 'active', sslStatus: 'active' });
    expect((await call('POST', `/admin/domains/${d.id}/restore`)).status).toBe(200);

    expect(await liveSessions(d.scoped.map((s) => s.session.id))).toBe(0);
    for (const m of d.mls) expect(await expired(m.id)).toBe(true);
    for (const l of d.since) expect((await inviteState(l.id)).revokedAt).not.toBeNull();
  });

  it('removal ends the same, cascades the rows and leaves the older invite link', async () => {
    const d = await activeDomain();
    expect((await call('DELETE', `/admin/domains/${d.id}`)).status).toBe(204);

    expect(await q(`select id from sessions where domain_id = $1`, [d.id])).toEqual([]);
    expect(await q(`select id from magic_links where domain_id = $1`, [d.id])).toEqual([]);
    expect(await liveSessions([d.main.session.id])).toBe(1);
    for (const l of d.since) expect((await inviteState(l.id)).revokedAt).not.toBeNull();
    expect((await inviteState(d.older.id)).revokedAt).toBeNull();

    const [audit] = await q(
      `select sessions_ended, links_expired, invite_links_revoked from deck_domain_changes where domain_id = $1 and reason = 'removed'`,
      [d.id],
    );
    expect(audit).toEqual({ sessions_ended: 2, links_expired: 3, invite_links_revoked: 2 });
    await capture.flush();
    expectDecision(capture.lines, 'domain.sessions_ended', { outcome: 'ended', reason: 'removed' });
  });
});
