import { INGEST_JOB_RETRIES } from '@gobbit/shared';

/** Queue names shared by the API (sender) and the worker (D72, D80, D93, D132, D158, D163, D164). */
export const QUEUES = {
  embedItem: 'embed-item',
  embedSweep: 'embed-sweep',
  pruneSearchQueries: 'prune-search-queries',
  ingest: 'ingest',
  ingestSweep: 'ingest-sweep',
  pruneIngestJobs: 'prune-ingest-jobs',
  /** D132: weekly hard purge of cards deleted more than 30 days ago. */
  pruneDeletedItems: 'prune-deleted-items',
  /** D158: daily delete of unreferenced images past the grace period (Cloudinary only). */
  mediaSweep: 'media-sweep',
  /** D163: copy a link card's preview image into Cloudinary (Cloudinary only). */
  linkSnapshot: 'link-snapshot',
  /** D164: daily check of due link cards. */
  linkCheckSweep: 'link-check-sweep',
  /** D220: weekly delete of expired pending and old removed waitlist entries. */
  pruneWaitlist: 'prune-waitlist',
  /** D295: every minute, plan and send notifications for reminders past their deadline. */
  reminderSweep: 'reminder-sweep',
  /** D403: every 15 minutes, yearly event cards move to their next occurrence. */
  eventRollSweep: 'event-roll-sweep',
  /** D566: hourly poll of vendor usage and limits into gauges. */
  usagePoll: 'usage-poll',
  /** D571: daily erasure of closed accounts past their undo window. */
  eraseAccounts: 'erase-accounts',
  /** Daily delete of old sign-in links and ended sessions. */
  pruneSignIns: 'prune-sign-ins',
  /** D603: status checks of custom deck domains, pending and active, and the orphan sweep. */
  domainCheckPending: 'domain-check-pending',
  domainCheckActive: 'domain-check-active',
  domainSweep: 'domain-sweep',
} as const;

/** D701: seconds without a success before a scheduled queue is overdue; on-demand queues have none. */
export const QUEUE_OVERDUE_AFTER_SECONDS: Partial<
  Record<(typeof QUEUES)[keyof typeof QUEUES], number>
> = {
  [QUEUES.reminderSweep]: 900,
  [QUEUES.ingestSweep]: 1800,
  [QUEUES.embedSweep]: 1800,
  [QUEUES.domainCheckPending]: 1800,
  [QUEUES.eventRollSweep]: 2700,
  [QUEUES.usagePoll]: 10_800,
  [QUEUES.domainCheckActive]: 10_800,
  [QUEUES.eraseAccounts]: 93_600,
  [QUEUES.pruneSignIns]: 93_600,
  [QUEUES.domainSweep]: 93_600,
  [QUEUES.mediaSweep]: 93_600,
  [QUEUES.linkCheckSweep]: 93_600,
  [QUEUES.pruneSearchQueries]: 691_200,
  [QUEUES.pruneDeletedItems]: 691_200,
  [QUEUES.pruneWaitlist]: 691_200,
  [QUEUES.pruneIngestJobs]: 691_200,
};

/**
 * L3: `boss.work` options of every scheduled queue. A cron fires at most once a minute, so nobody
 * waits on these; `embed-item`, `ingest` and `link-snapshot` keep the pg-boss default of 2 s.
 */
export const SCHEDULED_WORK_OPTIONS = { pollingIntervalSeconds: 30 } as const;

export interface EmbedItemJob {
  itemId: string;
}

/**
 * `attempt` counts requeues after losing the race with an edit (D163). `candidates` are the image
 * URLs ingest already found (D349), so the job never repeats the share's fetch or lookup.
 */
export interface LinkSnapshotJob {
  itemId: string;
  attempt?: number;
  candidates?: string[];
}

export interface IngestJobData {
  jobId: string;
}

/** The slice of pg-boss the enqueuers need; a recording fake stands in for it in tests. */
export interface JobSender {
  send(
    name: string,
    data: object,
    options?: {
      singletonKey?: string;
      retryLimit?: number;
      retryBackoff?: boolean;
      /** Seconds from now before the job may run (D351 host spacing). */
      startAfter?: number;
    },
  ): Promise<string | null>;
}

/** D72: retries with exponential backoff for provider blips. */
export const EMBED_ITEM_SEND_OPTIONS = { retryLimit: 3, retryBackoff: true } as const;

/** D163: a snapshot copies a remote image; two retries cover a host blip. */
export const LINK_SNAPSHOT_SEND_OPTIONS = { retryLimit: 2, retryBackoff: true } as const;

/** D93: pg-boss retries provider blips; the row's `attempts` caps re-runs from the sweep. */
export const INGEST_SEND_OPTIONS = { retryLimit: INGEST_JOB_RETRIES, retryBackoff: true } as const;
