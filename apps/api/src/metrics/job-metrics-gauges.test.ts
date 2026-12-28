import { Registry } from 'prom-client';
import { describe, expect, it, vi } from 'vitest';
import { QUEUES } from '../jobs/queues.js';
import { registerJobStatusGauges, registerQueueGauges, trackHeartbeat } from './job-metrics.js';

describe('registerQueueGauges', () => {
  it('exposes depth and oldest age, 0 for empty queues, and keeps values when stats fail', async () => {
    const registry = new Registry();
    const queueStats = vi
      .fn()
      .mockResolvedValueOnce({
        depth: [{ queue: QUEUES.ingest, state: 'created', count: 3 }],
        oldestAgeSeconds: [{ queue: QUEUES.ingest, seconds: 12.5 }],
      })
      .mockRejectedValueOnce(new Error('db down'));
    registerQueueGauges(registry, { queueStats });

    const out = await registry.metrics();
    expect(out).toContain(`gobbit_queue_depth{queue="${QUEUES.ingest}",state="created"} 3`);
    expect(out).toContain(`gobbit_queue_oldest_age_seconds{queue="${QUEUES.ingest}"} 12.5`);
    expect(out).toContain(`gobbit_queue_oldest_age_seconds{queue="${QUEUES.embedSweep}"} 0`);
    expect(queueStats).toHaveBeenCalledTimes(1);

    expect(await registry.metrics()).toContain(
      `gobbit_queue_depth{queue="${QUEUES.ingest}",state="created"} 3`,
    );
  });
});

describe('registerJobStatusGauges', () => {
  const ran = {
    queue: QUEUES.reminderSweep,
    lastSuccess: 1000,
    lastResult: 0 as const,
    failed: 4,
    failedLastHour: 2,
    scheduledSince: 500,
  };
  const never = {
    queue: QUEUES.mediaSweep,
    lastSuccess: null,
    lastResult: null,
    failed: 0,
    failedLastHour: 0,
    scheduledSince: null,
  };
  const series = (metric: string, queue: string) => `gobbit_job_${metric}{queue="${queue}"}`;

  it('exposes the six gauges, with absent and zero rules, from one load per scrape', async () => {
    const registry = new Registry();
    const jobStatus = vi.fn().mockResolvedValue([ran, never]);
    registerJobStatusGauges(registry, { jobStatus });

    const out = await registry.metrics();
    const q = QUEUES.reminderSweep;
    expect(out).toContain(`${series('last_success_timestamp_seconds', q)} 1000`);
    expect(out).toContain(`${series('last_result', q)} 0`);
    expect(out).toContain(`${series('failed', q)} 4`);
    expect(out).toContain(`${series('failed_last_hour', q)} 2`);
    expect(out).toContain(`${series('scheduled_since_timestamp_seconds', q)} 500`);
    expect(out).toContain(`${series('overdue_after_seconds', q)} 900`);

    const off = QUEUES.mediaSweep;
    expect(out).not.toContain(series('last_success_timestamp_seconds', off));
    expect(out).not.toContain(series('last_result', off));
    expect(out).not.toContain(series('scheduled_since_timestamp_seconds', off));
    expect(out).toContain(`${series('failed', off)} 0`);
    expect(out).toContain(`${series('failed_last_hour', off)} 0`);
    expect(out).toContain(`${series('overdue_after_seconds', off)} 93600`);
    expect(out).not.toContain(series('overdue_after_seconds', QUEUES.ingest));
    expect(jobStatus).toHaveBeenCalledTimes(1);
  });

  it('drops a series that became null and keeps values when the load fails', async () => {
    const registry = new Registry();
    const jobStatus = vi
      .fn()
      .mockResolvedValueOnce([ran])
      .mockResolvedValueOnce([{ ...ran, lastSuccess: null, failed: 0 }])
      .mockRejectedValueOnce(new Error('db down'));
    registerJobStatusGauges(registry, { jobStatus });
    const q = QUEUES.reminderSweep;

    await registry.metrics();
    for (let scrape = 0; scrape < 2; scrape++) {
      const out = await registry.metrics();
      expect(out).not.toContain(series('last_success_timestamp_seconds', q));
      expect(out).toContain(`${series('failed', q)} 0`);
      expect(out).toContain(`${series('failed_last_hour', q)} 2`);
    }
    expect(jobStatus).toHaveBeenCalledTimes(3);
  });
});

describe('trackHeartbeat', () => {
  const NAME = 'gobbit_heartbeat_last_success_timestamp_seconds';

  it('is absent until the first good tick and keeps its time through a bad one', async () => {
    vi.useFakeTimers({ now: 5_000_000 });
    try {
      const registry = new Registry();
      const tick = vi.fn().mockResolvedValue(false);
      const beat = trackHeartbeat(registry, tick);

      await beat();
      expect(await registry.metrics()).not.toContain(NAME);

      tick.mockResolvedValueOnce(true);
      await beat();
      expect(await registry.metrics()).toContain(`${NAME} 5000`);

      vi.setSystemTime(6_000_000);
      await beat();
      expect(await registry.metrics()).toContain(`${NAME} 5000`);

      tick.mockResolvedValueOnce(true);
      await beat();
      expect(await registry.metrics()).toContain(`${NAME} 6000`);
    } finally {
      vi.useRealTimers();
    }
  });
});
