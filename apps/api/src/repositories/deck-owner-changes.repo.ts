import { deckOwnerChanges, type DbExecutor } from '@gobbit/db';

export type DeckOwnerChangeInput = typeof deckOwnerChanges.$inferInsert;

/** Appends one owner-change audit row on the caller's transaction, so it exists exactly when the change commits. */
export async function insert(tx: DbExecutor, row: DeckOwnerChangeInput): Promise<void> {
  await tx.insert(deckOwnerChanges).values(row);
}
