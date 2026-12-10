import type { DecisionLogger } from '../lib/decision-event';
import type { DeckDecisions } from '../services/decks.events';
import type { AccountDecisions } from '../services/account.events';

const DAY_MS = 86_400_000;

/**
 * D571: daily, erases every closed account past its undo window. A failure records
 * `account.erase · failed` and the next run retries; a row a day past `erase_after` records
 * `overdue` (alert). Always resolves, so one bad row never stops the others.
 */
export function createEraseAccounts(deps: {
  deletions: { listDue(at: Date): Promise<string[]> };
  account: {
    erase(
      deletionId: string,
      jobId: string,
    ): Promise<false | { decksRemoved: number; decksWaiting: number }>;
  };
  decisions: DecisionLogger<AccountDecisions>;
  waiting: {
    decks: { listWaitingWithMembers(): Promise<{ deckId: string; waitingSince: Date }[]> };
    decisions: DecisionLogger<DeckDecisions>;
  };
  now?: () => Date;
}) {
  const { deletions, account, decisions, waiting, now = () => new Date() } = deps;

  return async function eraseAccounts(jobId: string): Promise<{ erased: number; failed: number }> {
    let erased = 0;
    let failed = 0;
    for (const deletionId of await deletions.listDue(now())) {
      try {
        const done = await account.erase(deletionId, jobId);
        if (done) {
          erased += 1;
          decisions.record('account.erase', { outcome: 'erased', deletionId, jobId, ...done });
        }
      } catch (err) {
        failed += 1;
        decisions.record('account.erase', {
          outcome: 'failed',
          reason: err instanceof Error ? err.name : 'error',
          deletionId,
          jobId,
        });
      }
    }
    for (const deletionId of await deletions.listDue(new Date(now().getTime() - DAY_MS))) {
      decisions.record('account.erase', { outcome: 'overdue', deletionId, jobId });
    }
    for (const deck of await waiting.decks.listWaitingWithMembers()) {
      waiting.decisions.record('deck.owner_waiting', {
        outcome: 'still',
        deckId: deck.deckId,
        waitingDays: Math.floor((now().getTime() - deck.waitingSince.getTime()) / DAY_MS),
        jobId,
      });
    }
    return { erased, failed };
  };
}
