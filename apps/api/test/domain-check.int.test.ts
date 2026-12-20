import type { AddressInfo } from 'node:net';
import { Registry } from 'prom-client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { deckDomains } from '@gobbit/db';
import { createDeck } from '@gobbit/db/test';
import { createCloudflareClient } from '../src/domains/cloudflare';
import { registerDomainGauges } from '../src/jobs/domain-check';
import type { DecisionLogger } from '../src/lib/decision-event';
import * as changes from '../src/repositories/deck-domain-changes.repo';
import { createDeckDomainsRepo } from '../src/repositories/deck-domains.repo';
import { createDecksRepo } from '../src/repositories/decks.repo';
import type { DomainDecisions } from '../src/services/domains.events';
import { createDomainsService } from '../src/services/domains.service';
import { setupApiTest } from './helpers';
// @ts-expect-error plain .mjs without types
import { createServer } from '../../../e2e/fake-cloudflare/server.mjs';

describe('domain status checks and sweep (062, D603, D616)', () => {
  const ctx = setupApiTest();
  const server = createServer();
  let root = '';
  const record = vi.fn();

  beforeAll(async () => {
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    root = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());

  const client = () =>
    createCloudflareClient({
      env: { CLOUDFLARE_API_TOKEN: 't', CLOUDFLARE_ZONE_ID: 'z', CLOUDFLARE_API_URL: root },
    })!;
  const control = (hostname: string, body: unknown) =>
    fetch(`${root}/__control/custom_hostnames/${hostname}`, {
      method: 'POST',
      body: JSON.stringify(body),
    });

  function build(cf = client()) {
    const db = ctx.t.db;
    return createDomainsService({
      cloudflare: cf,
      domains: createDeckDomainsRepo(db),
      decks: createDecksRepo(db),
      recordedProviderIds: () => changes.recordedProviderIds(db),
      transaction: (fn) =>
        db.transaction((tx) =>
          fn({
            domains: createDeckDomainsRepo(tx),
            recordChange: (row) => changes.insert(tx, row),
          }),
        ),
      mainHost: 'app.test',
      decisions: { record } as unknown as DecisionLogger<DomainDecisions>,
    });
  }

  /** A hostname at the fake plus its row (and, as the app does, its audit row). */
  async function seed(hostname: string, status: 'pending' | 'active' | 'failed') {
    const cf = client();
    const created = await cf.create(hostname);
    if (!created.ok) throw new Error('fake refused');
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    const [row] = await ctx.t.db
      .insert(deckDomains)
      .values({ deckId: deck.id, hostname, status, providerId: created.value.id })
      .returning();
    await changes.insert(ctx.t.db, {
      deckId: deck.id,
      domainId: row!.id,
      hostname,
      fromStatus: null,
      toStatus: 'pending',
      providerId: created.value.id,
      reason: 'assigned',
      actorId: null,
    });
    return row!;
  }
  const statusOf = async (id: string) =>
    (await createDeckDomainsRepo(ctx.t.db).findById(id))!.status;

  it('the pending run activates a hostname Cloudflare reports active', async () => {
    const row = await seed('up.example.test', 'pending');
    await build().checkDue('pending', { jobId: 'j1' });
    expect(await statusOf(row.id)).toBe('active');
  });

  it('the active run fails a moved hostname and leaves a 5xx one', async () => {
    const moved = await seed('moved.example.test', 'active');
    const flaky = await seed('flaky.example.test', 'active');
    await control('moved.example.test', { status: 'moved', sslStatus: 'active' });
    await control('flaky.example.test', { status: 'active', fail: 503 });
    await build().checkDue('active', { jobId: 'j2' });
    expect(await statusOf(moved.id)).toBe('failed');
    expect(await statusOf(flaky.id)).toBe('active');
  });

  it('never polls a failed domain', async () => {
    const row = await seed('dead.example.test', 'failed');
    const cf = client();
    const get = vi.spyOn(cf, 'get');
    const svc = build(cf);
    await svc.checkDue('pending', { jobId: 'j3' });
    await svc.checkDue('active', { jobId: 'j3' });
    expect(get).not.toHaveBeenCalledWith(row.providerId);
    expect(await statusOf(row.id)).toBe('failed');
  });

  it('the sweep deletes a recorded orphan and leaves an unknown hostname', async () => {
    const cf = client();
    const orphan = await cf.create('orphan.example.test');
    const unknown = await cf.create('unknown.example.test');
    if (!orphan.ok || !unknown.ok) throw new Error('fake refused');
    const deck = await createDeck(ctx.t.db, ctx.world.owner);
    await changes.insert(ctx.t.db, {
      deckId: deck.id,
      domainId: null,
      hostname: 'orphan.example.test',
      fromStatus: null,
      toStatus: 'pending',
      providerId: orphan.value.id,
      reason: 'assigned',
      actorId: null,
    });
    record.mockClear();

    await build(cf).sweep({ jobId: 'j4' });

    const left = await cf.list();
    const ids = left.ok ? left.value.map((h) => h.id) : [];
    expect(ids).not.toContain(orphan.value.id);
    expect(ids).toContain(unknown.value.id);
    expect(record).toHaveBeenCalledWith(
      'domain.sweep',
      expect.objectContaining({
        outcome: 'skipped',
        reason: 'unknown_provider_id',
        providerId: unknown.value.id,
      }),
    );
    expect(record).toHaveBeenCalledWith(
      'domain.sweep',
      expect.objectContaining({ outcome: 'deleted', providerId: orphan.value.id }),
    );
  });

  it('sets the status and oldest-age gauges', async () => {
    const registry = new Registry();
    registerDomainGauges(registry, createDeckDomainsRepo(ctx.t.db));
    const out = await registry.metrics();
    expect(out).toMatch(/gobbit_deck_domains\{status="active"\} [1-9]/);
    expect(out).toMatch(/gobbit_deck_domains\{status="failed"\} [1-9]/);
    expect(out).toContain('gobbit_deck_domains{status="pending"} 0');
    expect(out).toMatch(/gobbit_deck_domain_oldest_seconds\{status="failed"\} [0-9.]+/);
    expect(out).toContain('gobbit_deck_domain_oldest_seconds{status="pending"} 0');
  });
});
