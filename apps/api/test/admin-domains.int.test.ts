import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { UserRow } from '@gobbit/db';
import { createAccountUser, createDeck } from '@gobbit/db/test';
import { captureLogger, expectDecision } from './capture-logger';
import { json, setupApiTest } from './helpers';
// @ts-expect-error plain .mjs without types
import { createServer } from '../../../e2e/fake-cloudflare/server.mjs';

const ADMIN_EMAIL = 'domains-admin@example.test';
const MISSING_ID = '00000000-0000-4000-8000-00000000dead';

const server = createServer();
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const root = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const cfEnv = { CLOUDFLARE_API_TOKEN: 't', CLOUDFLARE_ZONE_ID: 'z', CLOUDFLARE_API_URL: root };

/** 062: admin custom-domain routes (FR-001, FR-002, D612, D616). */
describe('admin domains (062)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({
    env: { PLATFORM_ADMINS: ADMIN_EMAIL, ...cfEnv },
    logger: capture.logger,
  });
  let admin: UserRow;

  beforeAll(async () => {
    admin = await createAccountUser(ctx.t.db, { email: ADMIN_EMAIL });
    await ctx.sessionFor(admin);
  });
  afterAll(() => server.close());
  beforeEach(() => {
    capture.lines.length = 0;
  });

  const call = (method: string, path: string, body?: unknown, headers = ctx.as(ADMIN_EMAIL)) =>
    ctx.app.request(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const q = async (sql: string, args: unknown[] = []) => (await ctx.t.pool.query(sql, args)).rows;
  const control = (hostname: string, body: unknown) =>
    fetch(`${root}/__control/custom_hostnames/${hostname}`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  const cfHas = async (hostname: string) =>
    ((await (await fetch(`${root}/zones/z/custom_hostnames?hostname=${hostname}`)).json()) as any)
      .result.length > 0;

  async function assign(hostname: string) {
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    const res = await call('POST', '/admin/domains', { deckId: deck.id, hostname });
    return { deck, res };
  }

  it('is a 404 for non-admins on every route', async () => {
    const as = ctx.as();
    for (const [m, p] of [
      ['GET', '/admin/domains'],
      ['POST', '/admin/domains'],
      ['POST', `/admin/domains/${MISSING_ID}/check`],
      ['POST', `/admin/domains/${MISSING_ID}/restore`],
      ['DELETE', `/admin/domains/${MISSING_ID}`],
    ]) {
      expect((await call(m!, p!, m === 'POST' ? {} : undefined, as)).status).toBe(404);
    }
  });

  it('assigns pending with the fallback origin as cname target, listed and audited', async () => {
    const { deck, res } = await assign('cards.example.org');
    expect(res.status).toBe(201);
    const body = await json(res);
    expect(body).toMatchObject({
      hostname: 'cards.example.org',
      status: 'pending',
      deck: { id: deck.id },
    });
    expectDecision(capture.lines, 'domain.assign', { outcome: 'assigned' });
    const rows = await q('select * from deck_domain_changes where domain_id = $1', [body.id]);
    expect(rows).toHaveLength(1);
    expect(rows[0].provider_id).toBeTruthy();
    expect(rows[0].reason).toBe('assigned');

    const list = await json(await call('GET', '/admin/domains'));
    expect(list.configured).toBe(true);
    expect(list.cnameTarget).toBe('fallback.gobbit.test');
    expect(list.domains.map((d: { id: string }) => d.id)).toContain(body.id);
  });

  it('refuses with each reason and logs it', async () => {
    const owned = await createDeck(ctx.t.db, ctx.world.owner);
    const personal = await q(`select id from decks where kind = 'personal' limit 1`);
    await call('POST', '/admin/domains', { deckId: owned.id, hostname: 'taken.example.org' });
    const other = await createDeck(ctx.t.db, ctx.world.owner);
    const cases: [string, string, string][] = [
      [personal[0].id, 'x.example.org', 'personal_deck'],
      [other.id, 'example.org', 'apex'],
      [other.id, 'not a host', 'invalid_hostname'],
      [other.id, 'cards.api.test', 'main_domain'],
      [other.id, 'taken.example.org', 'hostname_taken'],
      [owned.id, 'again.example.org', 'deck_has_domain'],
      [MISSING_ID, 'ghost.example.org', 'deck_not_found'],
    ];
    for (const [deckId, hostname, reason] of cases) {
      capture.lines.length = 0;
      const res = await call('POST', '/admin/domains', { deckId, hostname });
      expect([reason, res.status]).toEqual([reason, 422]);
      expect((await json(res)).reason).toBe(reason);
      expectDecision(capture.lines, 'domain.assign', { outcome: 'refused', reason });
    }
  });

  it('refuses with provider_error when Cloudflare answers 5xx', async () => {
    const other = await createDeck(ctx.t.db, ctx.world.owner);
    const prior = server.listeners('request')[0];
    server.removeAllListeners('request');
    server.on('request', (_req: unknown, res: any) => {
      res.writeHead(503, { 'content-type': 'application/json' });
      res.end('{}');
    });
    try {
      const res = await call('POST', '/admin/domains', {
        deckId: other.id,
        hostname: 'down.example.org',
      });
      expect(res.status).toBe(422);
      expect((await json(res)).reason).toBe('provider_error');
    } finally {
      server.removeAllListeners('request');
      server.on('request', prior);
    }
    expectDecision(capture.lines, 'domain.assign', {
      outcome: 'refused',
      reason: 'provider_error',
    });
  });

  it('check moves the status, and stays 200 and unchanged on a 5xx', async () => {
    const { res } = await assign('check.example.org');
    const { id } = await json(res);
    const checked = await call('POST', `/admin/domains/${id}/check`);
    expect(checked.status).toBe(200);
    expect((await json(checked)).status).toBe('active');
    expect(
      (await q('select count(*)::int n from deck_domain_changes where domain_id = $1', [id]))[0].n,
    ).toBe(2);

    await control('check.example.org', { status: 'active', sslStatus: 'active', fail: 503 });
    const again = await call('POST', `/admin/domains/${id}/check`);
    expect(again.status).toBe(200);
    expect((await json(again)).status).toBe('active');
    expectDecision(capture.lines, 'domain.check', { outcome: 'error', reason: 'provider_error' });
    expect((await call('POST', `/admin/domains/${MISSING_ID}/check`)).status).toBe(404);
  });

  describe('restore (D615)', () => {
    async function failedDomain(hostname: string) {
      const { res } = await assign(hostname);
      const { id } = await json(res);
      await control(hostname, { status: 'active', sslStatus: 'active' });
      await call('POST', `/admin/domains/${id}/check`);
      await control(hostname, { status: 'moved', sslStatus: 'active' });
      await call('POST', `/admin/domains/${id}/check`);
      expect((await q('select status from deck_domains where id = $1', [id]))[0].status).toBe(
        'failed',
      );
      capture.lines.length = 0;
      return id as string;
    }
    const status = async (id: string) =>
      (await q('select status from deck_domains where id = $1', [id]))[0].status;

    it('activates on the active pair and audits the admin', async () => {
      const id = await failedDomain('r1.example.org');
      await control('r1.example.org', { status: 'active', sslStatus: 'active' });
      const res = await call('POST', `/admin/domains/${id}/restore`);
      expect(res.status).toBe(200);
      expect((await json(res)).status).toBe('active');
      const rows = await q(
        `select * from deck_domain_changes where domain_id = $1 and reason = 'restored'`,
        [id],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].actor_id).toBe(admin.id);
      expectDecision(capture.lines, 'domain.restore', { outcome: 'accepted' });
    });

    it('answers 409 not_ready while validation is pending, staying failed', async () => {
      const id = await failedDomain('r2.example.org');
      await control('r2.example.org', { status: 'pending', sslStatus: 'pending_validation' });
      const res = await call('POST', `/admin/domains/${id}/restore`);
      expect(res.status).toBe(409);
      expect((await json(res)).reason).toBe('not_ready');
      expect(await status(id)).toBe('failed');
      expectDecision(capture.lines, 'domain.restore', { outcome: 'refused', reason: 'not_ready' });
    });

    it('answers 409 not_failed for a domain that is not failed', async () => {
      const { res } = await assign('r3.example.org');
      const { id } = await json(res);
      const out = await call('POST', `/admin/domains/${id}/restore`);
      expect(out.status).toBe(409);
      expect((await json(out)).reason).toBe('not_failed');
      expectDecision(capture.lines, 'domain.restore', { outcome: 'refused', reason: 'not_failed' });
    });

    it('answers 409 provider_error when Cloudflare answers 5xx', async () => {
      const id = await failedDomain('r4.example.org');
      await control('r4.example.org', { fail: 503 });
      const res = await call('POST', `/admin/domains/${id}/restore`);
      expect(res.status).toBe(409);
      expect((await json(res)).reason).toBe('provider_error');
      expect(await status(id)).toBe('failed');
      expectDecision(capture.lines, 'domain.restore', {
        outcome: 'refused',
        reason: 'provider_error',
      });
    });

    it('re-creates a hostname Cloudflare deleted and records the new provider id', async () => {
      const id = await failedDomain('r5.example.org');
      const [{ provider_id: old }] = await q('select provider_id from deck_domains where id = $1', [
        id,
      ]);
      await fetch(`${root}/zones/z/custom_hostnames/${old}`, { method: 'DELETE' });
      const res = await call('POST', `/admin/domains/${id}/restore`);
      expect(res.status).toBe(200);
      const [{ provider_id }] = await q('select provider_id from deck_domains where id = $1', [id]);
      expect(provider_id).not.toBe(old);
      const rows = await q(
        `select provider_id from deck_domain_changes where domain_id = $1 and reason = 'restored'`,
        [id],
      );
      expect(rows[0].provider_id).toBe(provider_id);
    });
  });

  it('delete removes the row, audits with the actor and deletes the hostname at the fake', async () => {
    const { res } = await assign('gone.example.org');
    const { id } = await json(res);
    expect(await cfHas('gone.example.org')).toBe(true);
    expect((await call('DELETE', `/admin/domains/${id}`)).status).toBe(204);
    expect(await cfHas('gone.example.org')).toBe(false);
    const rows = await q(
      `select * from deck_domain_changes where hostname = 'gone.example.org' and reason = 'removed'`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].actor_id).toBe(admin.id);
    expect(rows[0].provider_id).toBeTruthy();
    expect((await call('DELETE', `/admin/domains/${id}`)).status).toBe(404);
  });
});

describe('admin domains without Cloudflare (062, D612)', () => {
  const ctx = setupApiTest({ env: { PLATFORM_ADMINS: ADMIN_EMAIL } });
  beforeAll(async () => {
    await ctx.sessionFor(await createAccountUser(ctx.t.db, { email: ADMIN_EMAIL }));
  });

  it('lists configured: false and refuses assigns with not_configured', async () => {
    const list = await json(
      await ctx.app.request('/admin/domains', { headers: ctx.as(ADMIN_EMAIL) }),
    );
    expect(list).toMatchObject({ configured: false, cnameTarget: null, domains: [] });
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    const res = await ctx.app.request('/admin/domains', {
      method: 'POST',
      headers: ctx.as(ADMIN_EMAIL),
      body: JSON.stringify({ deckId: deck.id, hostname: 'x.example.org' }),
    });
    expect(res.status).toBe(422);
    expect((await json(res)).reason).toBe('not_configured');
  });
});
