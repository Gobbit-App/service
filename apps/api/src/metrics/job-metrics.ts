import { Counter, Gauge, Histogram, type Registry } from 'prom-client';
import { childLogger } from '../lib/logger.js';
import type { UsageRepo } from '../repositories/usage.repo.js';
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

export function registerQueueGauges(registry: Registry, usageRepo: Pick<UsageRepo, 'queueStats'>) {
  const stats = async () => {
    try {
      return await usageRepo.queueStats();
    } catch (err) {
      log.warn({ err }, 'queue stats failed; keeping previous gauge values');
      return null;
    }
  };
  // both gauges collect together per scrape; share one load
  let loaded: ReturnType<typeof stats> | undefined;
  const load = () => (loaded ??= stats().finally(() => (loaded = undefined)));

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
