import { Registry } from 'prom-client';
import { describe, expect, it } from 'vitest';
import { QUEUES } from '../jobs/queues.js';
import { withJobMetrics } from './job-metrics.js';
import { initMetrics } from './registry.js';

describe('withJobMetrics', () => {
  it('counts an ok run, passes args and result through, observes duration', async () => {
    const registry = new Registry();
    const run = withJobMetrics(registry, QUEUES.ingest, async (a: number, b: number) => a + b);
    expect(await run(1, 2)).toBe(3);
    const out = await registry.metrics();
    expect(out).toContain(`gobbit_job_runs_total{queue="${QUEUES.ingest}",result="ok"} 1`);
    expect(out).toContain(`gobbit_job_duration_seconds_count{queue="${QUEUES.ingest}"} 1`);
    expect(out).toContain(`gobbit_job_duration_seconds_bucket{le="60",queue="${QUEUES.ingest}"} 1`);
  });

  it('counts an error run, observes duration and rethrows the same error', async () => {
    const registry = new Registry();
    const boom = new Error('boom');
    const run = withJobMetrics(registry, QUEUES.ingest, async () => {
      throw boom;
    });
    await expect(run()).rejects.toBe(boom);
    const out = await registry.metrics();
    expect(out).toContain(`gobbit_job_runs_total{queue="${QUEUES.ingest}",result="error"} 1`);
    expect(out).toContain(`gobbit_job_runs_total{queue="${QUEUES.ingest}",result="ok"} 0`);
    expect(out).toContain(`gobbit_job_duration_seconds_count{queue="${QUEUES.ingest}"} 1`);
  });

  it('exports both results at 0 as soon as the handler is wrapped', async () => {
    const registry = new Registry();
    withJobMetrics(registry, QUEUES.ingest, async () => 1);
    const out = await registry.metrics();
    expect(out).toContain(`gobbit_job_runs_total{queue="${QUEUES.ingest}",result="ok"} 0`);
    expect(out).toContain(`gobbit_job_runs_total{queue="${QUEUES.ingest}",result="error"} 0`);
  });

  it('wraps two queues on one registry without a duplicate registration', async () => {
    const registry = new Registry();
    const a = withJobMetrics(registry, QUEUES.ingest, async () => 1);
    const b = withJobMetrics(registry, QUEUES.embedSweep, async () => 2);
    await a();
    await b();
    const out = await registry.metrics();
    expect(out).toContain(`queue="${QUEUES.ingest}",result="ok"} 1`);
    expect(out).toContain(`queue="${QUEUES.embedSweep}",result="ok"} 1`);
  });

  it('labels an unknown queue other and counts the overflow', async () => {
    const registry = new Registry();
    const worker = initMetrics({ process: 'worker' });
    await withJobMetrics(registry, 'not-a-queue', async () => 1)();
    expect(await registry.metrics()).toContain(
      'gobbit_job_runs_total{queue="other",result="ok"} 1',
    );
    expect(await worker.getSingleMetricAsString('gobbit_label_overflow_total')).toContain(
      'metric="queue"',
    );
  });
});
