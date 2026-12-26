import type { Job } from 'pg-boss';
import { Gauge, type Registry } from 'prom-client';
import {
  DOMAIN_CHECK_ACTIVE_CRON,
  DOMAIN_CHECK_PENDING_CRON,
  DOMAIN_SWEEP_CRON,
} from '@gobbit/shared/limits';
import { DOMAIN_STATUSES } from '../metrics/catalogue.js';
import type { DeckDomainsRepo } from '../repositories/deck-domains.repo';
import type { DomainsService } from '../services/domains.service';
import { QUEUES, SCHEDULED_WORK_OPTIONS } from './queues';

export interface DomainCheckScheduler {
  schedule(name: string, cron: string): Promise<void>;
  work(
    name: string,
    options: { pollingIntervalSeconds: number },
    handler: (jobs: Job[]) => Promise<void>,
  ): Promise<unknown>;
}

/** D603: pending every 10 minutes, active hourly, orphan sweep daily; a failed run waits for the next tick. */
export async function scheduleDomainChecks(
  boss: DomainCheckScheduler,
  domains: Pick<DomainsService, 'checkDue' | 'sweep'>,
): Promise<void> {
  const id = (jobs: Job[]) => ({ jobId: jobs[0]?.id ?? 'unknown' });
  await boss.schedule(QUEUES.domainCheckPending, DOMAIN_CHECK_PENDING_CRON);
  await boss.work(QUEUES.domainCheckPending, SCHEDULED_WORK_OPTIONS, async (jobs: Job[]) => {
    await domains.checkDue('pending', id(jobs));
  });
  await boss.schedule(QUEUES.domainCheckActive, DOMAIN_CHECK_ACTIVE_CRON);
  await boss.work(QUEUES.domainCheckActive, SCHEDULED_WORK_OPTIONS, async (jobs: Job[]) => {
    await domains.checkDue('active', id(jobs));
  });
  await boss.schedule(QUEUES.domainSweep, DOMAIN_SWEEP_CRON);
  await boss.work(QUEUES.domainSweep, SCHEDULED_WORK_OPTIONS, async (jobs: Job[]) => {
    await domains.sweep(id(jobs));
  });
}

/** Set at scrape time from the table (a handful of rows); oldest age counts from `status_changed_at`. */
export function registerDomainGauges(
  registry: Registry,
  repo: Pick<DeckDomainsRepo, 'listWithDeck'>,
  now: () => Date = () => new Date(),
): void {
  let rows: ReturnType<typeof repo.listWithDeck> | undefined;
  const load = () => (rows ??= repo.listWithDeck().finally(() => (rows = undefined)));

  new Gauge({
    name: 'gobbit_deck_domains',
    help: 'Custom deck domains by status',
    labelNames: ['status'],
    registers: [registry],
    async collect() {
      const all = await load();
      for (const status of DOMAIN_STATUSES) {
        this.set({ status }, all.filter((r) => r.status === status).length);
      }
    },
  });
  new Gauge({
    name: 'gobbit_deck_domain_oldest_seconds',
    help: 'Age of the oldest domain since its status changed, 0 when none',
    labelNames: ['status'],
    registers: [registry],
    async collect() {
      const all = await load();
      for (const status of ['pending', 'failed'] as const) {
        const since = Math.min(
          ...all.filter((r) => r.status === status).map((r) => r.statusChangedAt.getTime()),
        );
        this.set({ status }, Number.isFinite(since) ? (now().getTime() - since) / 1000 : 0);
      }
    },
  });
}
