import type { Job } from 'pg-boss';
import { QUEUES, SCHEDULED_WORK_OPTIONS } from './queues';

export const USAGE_POLL_CRON = '0 * * * *';

/** The pg-boss surface the schedule needs. */
export interface UsagePollScheduler {
  schedule(name: string, cron: string): Promise<void>;
  work(
    name: string,
    options: { pollingIntervalSeconds: number },
    handler: (jobs: Job[]) => Promise<void>,
  ): Promise<unknown>;
}

/**
 * D566: the hourly `usage-poll` (singleton queue, so a restart never runs it twice at once).
 * The service is built once per process by the caller; a failed run waits for the next hour.
 */
export async function scheduleUsagePoll(
  boss: UsagePollScheduler,
  poll: { run(jobId: string): Promise<unknown> },
): Promise<void> {
  await boss.schedule(QUEUES.usagePoll, USAGE_POLL_CRON);
  await boss.work(QUEUES.usagePoll, SCHEDULED_WORK_OPTIONS, async ([job]: Job[]) => {
    await poll.run(job?.id ?? 'unknown');
  });
}
