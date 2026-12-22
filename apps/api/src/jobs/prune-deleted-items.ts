import { ITEM_UNDELETE_DAYS } from '@gobbit/shared';
import { REPORT_RETENTION_DAYS } from '@gobbit/shared/reports';
import type { ItemsRepo } from '../repositories/items.repo';
import type { ProfileRepo } from '../repositories/profile.repo';
import type { ReportsRepo } from '../repositories/reports.repo';
import { lineSink } from '../lib/logger';

const DAY_MS = 86_400_000;

/**
 * D132: hard-deletes cards soft-deleted more than the undo window ago (weekly, singleton).
 * Item FKs cascade (categories, favorites, embeddings) or set null (ingest_jobs.result_item_id).
 * Also deletes expired `username_holds` (046; system action, count only, no personal data).
 * Deletes reports closed more than REPORT_RETENTION_DAYS ago (064, D640).
 * Returns the number of cards removed and logs each count.
 */
export function createPruneDeletedItems(deps: {
  items: Pick<ItemsRepo, 'purgeDeletedBefore'>;
  profile: Pick<ProfileRepo, 'pruneExpiredHolds'>;
  reports: Pick<ReportsRepo, 'pruneClosedBefore'>;
  now?: () => Date;
  undeleteDays?: number;
  log?: (msg: string) => void;
}) {
  const {
    items,
    profile,
    reports,
    now = () => new Date(),
    undeleteDays = ITEM_UNDELETE_DAYS,
    log = lineSink('worker', 'info'),
  } = deps;

  return async function pruneDeletedItems(): Promise<number> {
    const cutoff = new Date(now().getTime() - undeleteDays * DAY_MS);
    const purged = await items.purgeDeletedBefore(cutoff);
    log(`[worker] purged ${purged} deleted items (deleted before ${cutoff.toISOString()})`);
    const holds = await profile.pruneExpiredHolds(now());
    log(`[worker] profile.holds_pruned ${JSON.stringify({ count: holds })}`);
    const reportsPruned = await reports.pruneClosedBefore(
      new Date(now().getTime() - REPORT_RETENTION_DAYS * DAY_MS),
    );
    log(`[worker] report.pruned ${JSON.stringify({ reportsPruned })}`);
    return purged;
  };
}
