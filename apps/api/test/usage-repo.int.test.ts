import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { decks, items, llmCalls, waitlistEntries } from '@gobbit/db';
import { withTestDb, createAccountUser, createDeck, createItem } from '@gobbit/db/test';
import { createUsageRepo } from '../src/repositories/usage.repo';

describe('usage repository (059)', () => {
  const t = withTestDb();

  it('counts live users, decks, cards and non-removed waitlist entries', async () => {
    const repo = createUsageRepo(t.db);
    const before = await repo.growthCounts();
    const user = await createAccountUser(t.db);
    const deck = await createDeck(t.db, user);
    const gone = await createDeck(t.db, user);
    const card = await createItem(t.db, deck);
    const removed = await createItem(t.db, deck);
    const now = new Date();
    await t.db.update(decks).set({ deletedAt: now }).where(eq(decks.id, gone.id));
    await t.db.update(items).set({ deletedAt: now }).where(eq(items.id, removed.id));
    await t.db.insert(waitlistEntries).values([
      {
        email: 'a@example.test',
        kind: 'family',
        source: 'landing',
        status: 'confirmed',
        confirmedAt: now,
      },
      {
        email: 'b@example.test',
        kind: 'family',
        source: 'landing',
        status: 'removed',
        removedAt: now,
      },
    ]);
    const after = await repo.growthCounts();
    expect(card.id).toBeTruthy();
    expect(after.users - before.users).toBe(1);
    expect(after.decks - before.decks).toBe(1);
    expect(after.cards - before.cards).toBe(1);
    expect(after.waitlist - before.waitlist).toBe(1);
    expect(typeof after.users).toBe('number');
  });

  it('sums model spend since the day start by feature', async () => {
    const call = (purpose: string, costUsd: string, createdAt: string) => ({
      purpose,
      provider: 'p',
      model: 'm',
      costUsd,
      latencyMs: 1,
      status: 'ok',
      createdAt: new Date(createdAt),
    });
    await t.db
      .insert(llmCalls)
      .values([
        call('embed_item', '0.010000', '2026-12-06T01:00:00Z'),
        call('embed_query', '0.020000', '2026-12-06T02:00:00Z'),
        call('embed_draft', '0.005000', '2026-12-06T03:00:00Z'),
        call('ask', '0.500000', '2026-12-06T04:00:00Z'),
        call('extract', '0.100000', '2026-12-06T05:00:00Z'),
        call('extract_escalated', '0.200000', '2026-12-06T06:00:00Z'),
        call('ask', '9.000000', '2026-12-05T23:59:59Z'),
      ]);
    const rows = await createUsageRepo(t.db).modelSpendToday(new Date('2026-12-06T00:00:00Z'));
    const by = Object.fromEntries(rows.map((r) => [r.feature, r.usd]));
    expect(by.embeddings).toBeCloseTo(0.035, 6);
    expect(by.ask).toBeCloseTo(0.5, 6);
    expect(by.extraction).toBeCloseTo(0.3, 6);
    expect(rows).toHaveLength(3);
  });
});
