import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { cardReports } from '@gobbit/db';
import { createAccountUser, createDeck, createItem } from '@gobbit/db/test';
import { REPORT_RETENTION_DAYS } from '@gobbit/shared/reports';
import { createPruneDeletedItems } from '../src/jobs/prune-deleted-items';
import { createItemsRepo } from '../src/repositories/items.repo';
import { createProfileRepo } from '../src/repositories/profile.repo';
import { createReportsRepo } from '../src/repositories/reports.repo';
import { setupApiTest } from './helpers';

const DAY_MS = 86_400_000;

describe('report retention (064, FR-015)', () => {
  const ctx = setupApiTest();

  it('deletes reports closed past the retention period, and only those', async () => {
    const { db } = ctx.t;
    const owner = await createAccountUser(db);
    const deck = await createDeck(db, owner, { kind: 'shared' });
    const item = await createItem(db, deck);
    const ago = (days: number) => new Date(Date.now() - days * DAY_MS);
    const row = (note: string, closedAt: Date | null) => ({
      deckId: deck.id,
      itemId: item.id,
      reason: 'wrong' as const,
      note,
      state: closedAt ? ('fixed' as const) : ('open' as const),
      closedAt,
      createdAt: ago(REPORT_RETENTION_DAYS + 30),
    });
    await db
      .insert(cardReports)
      .values([
        row('old-closed', ago(REPORT_RETENTION_DAYS + 1)),
        row('recent-closed', ago(REPORT_RETENTION_DAYS - 1)),
        row('old-open', null),
      ]);
    const lines: string[] = [];

    await createPruneDeletedItems({
      items: createItemsRepo(db),
      profile: createProfileRepo(db),
      reports: createReportsRepo(db),
      log: (msg) => lines.push(msg),
    })();

    const left = await db.select().from(cardReports).where(eq(cardReports.itemId, item.id));
    expect(left.map((r) => r.note).sort()).toEqual(['old-open', 'recent-closed']);
    expect(lines.join('\n')).toContain('"reportsPruned":1');
  });
});
