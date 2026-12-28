import { Counter, Gauge, Histogram, type Registry } from 'prom-client';
import { QUEUE_OVERDUE_AFTER_SECONDS } from '../jobs/queues.js';
import { childLogger } from '../lib/logger.js';
import type { JobStatus, UsageRepo } from '../repositories/usage.repo.js';
import { QUEUE_NAMES, labelOr } from './catalogue.js';

const BUCKETS = [0.1, 0.5, 2, 10, 60];
const log = childLogger('metrics');

export function withJobMetrics<A extends unknown[], R>(
  registry: Registry,
  queue: string,
  handler: (...args: A) => Promise<R>,
): (...args: A) => Promise<R> {
  const runs =
    (registry.getSingleMetric('gobbit_job_runs_total') as Counter<string> | undefined) ??
    new Counter({
      name: 'gobbit_job_runs_total',
      help: 'Job runs by queue and result',
      labelNames: ['queue', 'result'],
      registers: [registry],
    });
  const duration =
    (registry.getSingleMetric('gobbit_job_duration_seconds') as Histogram<string> | undefined) ??
    new Histogram({
      name: 'gobbit_job_duration_seconds',
      help: 'Job run duration by queue',
      labelNames: ['queue'],
      buckets: BUCKETS,
      registers: [registry],
    });
  const label = labelOr('queue', QUEUE_NAMES, queue);

  // both results exist from the start, so increase() counts the first run after a restart
  for (const result of ['ok', 'error']) runs.inc({ queue: label, result }, 0);

  return async (...args) => {
    const start = performance.now();
    let result = 'error';
    try {
      const out = await handler(...args);
      result = 'ok';
      return out;
    } finally {
      runs.inc({ queue: label, result });
      duration.observe({ queue: label }, (performance.now() - start) / 1000);
    }
  };
}

/** Gauges of one source collect together per scrape and share one load; null when it failed. */
function scrapeLoad<T>(read: () => Promise<T>, failure: string): () => Promise<T | null> {
  const safe = async () => {
    try {
      return await read();
    } catch (err) {
      log.warn({ err }, failure);
      return null;
    }
  };
  let loaded: Promise<T | null> | undefined;
  return () => (loaded ??= safe().finally(() => (loaded = undefined)));
}

export function registerQueueGauges(registry: Registry, usageRepo: Pick<UsageRepo, 'queueStats'>) {
  const load = scrapeLoad(
    () => usageRepo.queueStats(),
    'queue stats failed; keeping previous gauge values',
  );

  new Gauge({
    name: 'gobbit_queue_depth',
    help: 'Jobs waiting, retrying or active per queue',
    labelNames: ['queue', 'state'],
    registers: [registry],
    async collect() {
      const s = await load();
      if (!s) return;
      this.reset();
      for (const d of s.depth) {
        this.set({ queue: labelOr('queue', QUEUE_NAMES, d.queue), state: d.state }, d.count);
      }
    },
  });
  new Gauge({
    name: 'gobbit_queue_oldest_age_seconds',
    help: 'Age of the oldest created job per queue, 0 when none',
    labelNames: ['queue'],
    registers: [registry],
    async collect() {
      const s = await load();
      if (!s) return;
      this.reset();
      for (const q of QUEUE_NAMES) this.set({ queue: q }, 0);
      for (const o of s.oldestAgeSeconds) {
        this.set({ queue: labelOr('queue', QUEUE_NAMES, o.queue) }, o.seconds);
      }
    },
  });
}

export function registerJobStatusGauges(
  registry: Registry,
  usageRepo: Pick<UsageRepo, 'jobStatus'>,
) {
  const load = scrapeLoad(
    () => usageRepo.jobStatus(),
    'job status failed; keeping previous gauge values',
  );
  const gauge = (name: string, help: string, value: (s: JobStatus) => number | null) =>
    new Gauge({
      name,
      help,
      labelNames: ['queue'],
      registers: [registry],
      async collect() {
        const statuses = await load();
        if (!statuses) return;
        this.reset();
        for (const s of statuses) {
          const v = value(s);
          if (v !== null) this.set({ queue: labelOr('queue', QUEUE_NAMES, s.queue) }, v);
        }
      },
    });

  gauge(
    'gobbit_job_last_success_timestamp_seconds',
    'When the newest completed job finished',
    (s) => s.lastSuccess,
  );
  gauge(
    'gobbit_job_last_result',
    'Newest finished job: 1 completed, 0 failed',
    (s) => s.lastResult,
  );
  gauge('gobbit_job_failed', 'Failed jobs still kept', (s) => s.failed);
  gauge('gobbit_job_failed_last_hour', 'Jobs failed in the last hour', (s) => s.failedLastHour);
  gauge(
    'gobbit_job_scheduled_since_timestamp_seconds',
    'When the schedule was created',
    (s) => s.scheduledSince,
  );

  const overdue = new Gauge({
    name: 'gobbit_job_overdue_after_seconds',
    help: 'Allowed seconds without a success',
    labelNames: ['queue'],
    registers: [registry],
  });
  for (const [queue, seconds] of Object.entries(QUEUE_OVERDUE_AFTER_SECONDS)) {
    overdue.set({ queue }, seconds);
  }
}

/** Runs the heartbeat tick and records when it was last good. */
export function trackHeartbeat(registry: Registry, tick: () => Promise<boolean>) {
  const name = 'gobbit_heartbeat_last_success_timestamp_seconds';
  return async () => {
    if (!(await tick())) return;
    // created on the first good tick: an unlabelled gauge would export 0 before it
    const gauge =
      (registry.getSingleMetric(name) as Gauge | undefined) ??
      new Gauge({ name, help: 'Last good heartbeat tick', registers: [registry] });
    gauge.setToCurrentTime();
  };
}
