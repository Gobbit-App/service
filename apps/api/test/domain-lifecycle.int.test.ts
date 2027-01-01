import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { decks, type DeckRow, type UserRow } from '@gobbit/db';
import { addMember, createAccountUser, createDeck, openSession } from '@gobbit/db/test';
import { buildServices } from '../src/services';
import { captureLogger, expectDecision } from './capture-logger';
import { setupApiTest, PASSED } from './helpers';
// @ts-expect-error plain .mjs without types
import { createServer } from '../../../e2e/fake-cloudflare/server.mjs';

const ADMIN_EMAIL = 'lifecycle-admin@example.test';

const server = createServer();
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const root = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const cfEnv = { CLOUDFLARE_API_TOKEN: 't', CLOUDFLARE_ZONE_ID: 'z', CLOUDFLARE_API_URL: root };

/** 062: the domain follows its deck's life (D604, FR-022). */
describe('domain lifecycle (062, D604)', () => {
  const capture = captureLogger();
  const ctx = setupApiTest({
    env: { PLATFORM_ADMINS: ADMIN_EMAIL, ...cfEnv },
    logger: capture.logger,
  });
  let owner: UserRow;
  let n = 0;

  beforeAll(async () => {
    owner = ctx.world.owner;
    await ctx.sessionFor(await createAccountUser(ctx.t.db, { email: ADMIN_EMAIL }));
  });
  afterAll(() => server.close());
  beforeEach(() => {
    capture.lines.length = 0;
  });

  const q = async (sql: string, args: unknown[] = []) => (await ctx.t.pool.query(sql, args)).rows;
  const cfHas = async (hostname: string) =>
    ((await (await fetch(`${root}/zones/z/custom_hostnames?hostname=${hostname}`)).json()) as any)
      .result.length > 0;

  async function activeDomain() {
    const hostname = `l${++n}.example.org`;
    const deck = await createDeck(ctx.t.db, owner);
    const res = await ctx.app.request('/admin/domains', {
      method: 'POST',
      headers: ctx.as(ADMIN_EMAIL),
      body: JSON.stringify({ deckId: deck.id, hostname }),
    });
    const { id } = (await res.json()) as { id: string };
    await fetch(`${root}/__control/custom_hostnames/${hostname}`, {
      method: 'POST',
      body: JSON.stringify({ status: 'active', sslStatus: 'active' }),
    });
    await ctx.app.request(`/admin/domains/${id}/check`, {
      method: 'POST',
      headers: ctx.as(ADMIN_EMAIL),
    });
    const session = await openSession(ctx.t.db, owner, { kind: 'cookie', domainId: id });
    return { id, hostname, deck, session };
  }
  const rowOf = async (deck: DeckRow) =>
    q('select * from deck_domains where deck_id = $1', [deck.id]);
  const onHost = (hostname: string) =>
    (async () => (await ctx.app.request('/config', { headers: { host: hostname } })).status)();

  it('deleting the deck removes the domain in the same transaction', async () => {
    const d = await activeDomain();
    const res = await ctx.app.request(`/decks/${d.deck.id}`, {
      method: 'DELETE',
      headers: {
        host: d.hostname,
        Cookie: `__Host-gobbit_session=${d.session.token}`,
        Origin: `http://${d.hostname}`,
      },
    });
    expect([res.status, await res.text()]).toEqual([204, '']);

    expect(await rowOf(d.deck)).toEqual([]);
    expect(await q('select id from sessions where domain_id = $1', [d.id])).toEqual([]);
    const [audit] = await q(
      `select reason, to_status, sessions_ended, actor_id from deck_domain_changes where domain_id = $1 and reason = 'deck_deleted'`,
      [d.id],
    );
    expect(audit).toMatchObject({
      reason: 'deck_deleted',
      to_status: null,
      sessions_ended: 1,
      actor_id: owner.id,
    });
    expect(await cfHas(d.hostname)).toBe(false);
    await capture.flush();
    expectDecision(capture.lines, 'domain.sessions_ended', {
      outcome: 'ended',
      reason: 'deck_deleted',
    });
  });

  it('a delete that fails to reach Cloudflare is caught by the sweep', async () => {
    const d = await activeDomain();
    // simulates a missed delete: the row is gone (as after commit) but the hostname lingers
    await q('delete from deck_domains where id = $1', [d.id]);
    expect(await cfHas(d.hostname)).toBe(true);
    const services = buildServices({
      db: ctx.t.db,
      env: ctx.env,
      mailer: ctx.mailer,
      now: ctx.clock.now,
      search: { embedQueue: { enqueueIfStale: async () => undefined }, embedder: null },
    });
    await services.domains.sweep({ jobId: 'sweep-1' });
    expect(await cfHas(d.hostname)).toBe(false);
  });

  it('erase cascades the row and the sweep deletes the hostname', async () => {
    const d = await activeDomain();
    await ctx.t.db.delete(decks).where(eq(decks.id, d.deck.id));
    expect(await q('select id from deck_domains where id = $1', [d.id])).toEqual([]);
    expect(await cfHas(d.hostname)).toBe(true);
    const services = buildServices({
      db: ctx.t.db,
      env: ctx.env,
      mailer: ctx.mailer,
      now: ctx.clock.now,
      search: { embedQueue: { enqueueIfStale: async () => undefined }, embedder: null },
    });
    await services.domains.sweep({ jobId: 'sweep-2' });
    expect(await cfHas(d.hostname)).toBe(false);
  });

  it('an offline deck answers 503 on its host and the row stays as it was', async () => {
    const d = await activeDomain();
    const before = await rowOf(d.deck);
    await ctx.t.db.update(decks).set({ deletedAt: new Date() }).where(eq(decks.id, d.deck.id));
    expect(await onHost(d.hostname)).toBe(503);
    expect(await rowOf(d.deck)).toEqual(before);
    await ctx.t.db.update(decks).set({ deletedAt: null }).where(eq(decks.id, d.deck.id));
    expect(await onHost(d.hostname)).toBe(200);
  });

  it('hand-over and waiting for an owner leave the domain as it is', async () => {
    const d = await activeDomain();
    const before = await rowOf(d.deck);
    const heir = await createAccountUser(ctx.t.db);
    await addMember(ctx.t.db, d.deck, heir, 'editor');
    const services = buildServices({
      db: ctx.t.db,
      env: ctx.env,
      mailer: ctx.mailer,
      now: ctx.clock.now,
      search: { embedQueue: { enqueueIfStale: async () => undefined }, embedder: null },
    });
    await ctx.t.db.transaction((tx) =>
      services.decks.handOver(tx, {
        deckId: d.deck.id,
        toUserId: heir.id,
        actor: {
          user: {
            id: owner.id,
            accountId: owner.accountId,
            email: owner.email,
            displayName: 'o',
            ...PASSED,
          },
          via: 'session',
          requestId: 'r',
        },
        reason: 'owner',
        keepFormerOwner: true,
      }),
    );
    expect(await rowOf(d.deck)).toEqual(before);
    await ctx.t.db
      .update(decks)
      .set({ ownerAccountId: null, ownerWaitingSince: new Date() })
      .where(eq(decks.id, d.deck.id));
    expect(await rowOf(d.deck)).toEqual(before);
    expect(await onHost(d.hostname)).toBe(200);
    expect(
      await q('select id from sessions where id = $1 and revoked_at is null', [
        d.session.session.id,
      ]),
    ).toHaveLength(1);
  });
});
