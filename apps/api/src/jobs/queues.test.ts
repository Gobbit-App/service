import {
  ACCOUNT_ERASE_CRON,
  DELETED_ITEM_PRUNE_CRON,
  DOMAIN_CHECK_ACTIVE_CRON,
  DOMAIN_CHECK_PENDING_CRON,
  DOMAIN_SWEEP_CRON,
  EMBED_SWEEP_CRON,
  INGEST_PRUNE_CRON,
  INGEST_SWEEP_CRON,
  LINK_CHECK_CRON,
  MEDIA_SWEEP_CRON,
  REMINDER_SWEEP_CRON,
  SEARCH_QUERY_PRUNE_CRON,
  SIGN_IN_PRUNE_CRON,
  WAITLIST_PRUNE_CRON,
} from '@gobbit/shared';
import { EVENT_ROLL_SWEEP_CRON } from '@gobbit/shared/event-constants';
import { describe, expect, it } from 'vitest';
import { QUEUE_OVERDUE_AFTER_SECONDS, QUEUES } from './queues';
import { USAGE_POLL_CRON } from './usage-poll';

const CRONS = {
  [QUEUES.embedSweep]: EMBED_SWEEP_CRON,
  [QUEUES.pruneSearchQueries]: SEARCH_QUERY_PRUNE_CRON,
  [QUEUES.ingestSweep]: INGEST_SWEEP_CRON,
  [QUEUES.pruneIngestJobs]: INGEST_PRUNE_CRON,
  [QUEUES.pruneDeletedItems]: DELETED_ITEM_PRUNE_CRON,
  [QUEUES.mediaSweep]: MEDIA_SWEEP_CRON,
  [QUEUES.linkCheckSweep]: LINK_CHECK_CRON,
  [QUEUES.pruneWaitlist]: WAITLIST_PRUNE_CRON,
  [QUEUES.reminderSweep]: REMINDER_SWEEP_CRON,
  [QUEUES.eventRollSweep]: EVENT_ROLL_SWEEP_CRON,
  [QUEUES.usagePoll]: USAGE_POLL_CRON,
  [QUEUES.eraseAccounts]: ACCOUNT_ERASE_CRON,
  [QUEUES.pruneSignIns]: SIGN_IN_PRUNE_CRON,
  [QUEUES.domainCheckPending]: DOMAIN_CHECK_PENDING_CRON,
  [QUEUES.domainCheckActive]: DOMAIN_CHECK_ACTIVE_CRON,
  [QUEUES.domainSweep]: DOMAIN_SWEEP_CRON,
};

const ON_DEMAND: string[] = [QUEUES.embedItem, QUEUES.ingest, QUEUES.linkSnapshot];

/** Longest gap between runs, for the cron shapes used here only; anything else throws. */
function periodSeconds(cron: string): number {
  const [minute, hour, day, month, weekday] = cron.split(' ');
  if (day === '*' && month === '*') {
    if (weekday !== '*' && /^\d$/.test(weekday!)) return 7 * 86_400;
    if (weekday === '*' && /^\d+$/.test(hour!)) return 86_400;
    if (weekday === '*' && hour === '*') {
      if (/^\d+$/.test(minute!)) return 3600;
      const step = /^\*(?:\/(\d+))?$/.exec(minute!);
      if (step) return Number(step[1] ?? 1) * 60;
    }
  }
  throw new Error(`unsupported cron: ${cron}`);
}

describe('QUEUE_OVERDUE_AFTER_SECONDS (D701)', () => {
  it('covers every queue except the on-demand ones', () => {
    const scheduled = Object.values(QUEUES).filter((queue) => !ON_DEMAND.includes(queue));
    expect(Object.keys(QUEUE_OVERDUE_AFTER_SECONDS).sort()).toEqual([...scheduled].sort());
    expect(Object.keys(CRONS).sort()).toEqual([...scheduled].sort());
  });

  it.each(Object.entries(CRONS))('%s is allowed longer than its cron period', (queue, cron) => {
    const allowed = QUEUE_OVERDUE_AFTER_SECONDS[queue as keyof typeof CRONS];
    expect(Number.isInteger(allowed)).toBe(true);
    expect(allowed).toBeGreaterThan(periodSeconds(cron));
  });
});
