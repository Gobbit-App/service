import { deckDomainChanges, type DbExecutor } from '@gobbit/db';

export type DeckDomainChangeInput = typeof deckDomainChanges.$inferInsert;

/** Appends one audit row on the caller's transaction, so it exists exactly when the change commits. */
export async function insert(tx: DbExecutor, row: DeckDomainChangeInput): Promise<void> {
  await tx.insert(deckDomainChanges).values(row);
}

/** Every provider id we ever created; the sweep deletes only ids in this set (D616). */
export async function recordedProviderIds(db: DbExecutor): Promise<Set<string>> {
  const rows = await db
    .selectDistinct({ providerId: deckDomainChanges.providerId })
    .from(deckDomainChanges);
  return new Set(rows.map((r) => r.providerId));
}
