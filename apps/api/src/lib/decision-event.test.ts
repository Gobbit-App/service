import { describe, it, expect } from 'vitest';
import { captureLogger, expectDecision } from '../../test/capture-logger';
import { decisionLogger, type DecisionCatalog } from './decision-event';
import { initMetrics } from '../metrics/registry';

type Catalog = {
  'demo.join': { outcome: 'created' | 'refused'; reason: 'per_email' };
  'demo.mail': { outcome: 'sent' | 'failed' };
};

function setup() {
  const capture = captureLogger();
  const decisions = decisionLogger<Catalog>('demo', {
    parent: capture.logger,
    levels: { 'demo.join:refused': 'warn', 'demo.mail:failed': 'error' },
  });
  return { ...capture, decisions };
}

describe('decisionLogger (D239)', () => {
  it('writes event, outcome, reason, correlation id and subjects', async () => {
    const { decisions, lines, flush } = setup();
    decisions.record('demo.join', {
      outcome: 'refused',
      reason: 'per_email',
      requestId: 'req-1',
      emailHash: 'abc123',
    });
    await flush();
    const line = expectDecision(lines, 'demo.join', { outcome: 'refused', reason: 'per_email' });
    expect(line).toMatchObject({
      component: 'demo',
      msg: 'demo.join',
      requestId: 'req-1',
      emailHash: 'abc123',
      level: 'warn',
    });
  });

  it('defaults to info and uses the per-outcome level map', async () => {
    const { decisions, lines, flush } = setup();
    decisions.record('demo.join', { outcome: 'created', requestId: 'r' });
    decisions.record('demo.mail', { outcome: 'failed', jobId: 'job-1' });
    await flush();
    expect(expectDecision(lines, 'demo.join', { outcome: 'created' }).level).toBe('info');
    expect(expectDecision(lines, 'demo.mail', { outcome: 'failed' })).toMatchObject({
      level: 'error',
      jobId: 'job-1',
    });
  });

  it('prefers a per-reason level over the per-outcome one (044)', async () => {
    const capture = captureLogger();
    const decisions = decisionLogger<Catalog>('demo', {
      parent: capture.logger,
      levels: { 'demo.join:refused:per_email': 'error', 'demo.join:refused': 'warn' },
    });
    decisions.record('demo.join', { outcome: 'refused', reason: 'per_email', requestId: 'r' });
    decisions.record('demo.join', { outcome: 'refused', requestId: 'r2' });
    await capture.flush();
    const levels = capture.lines.filter((l) => l['event'] === 'demo.join').map((l) => l['level']);
    expect(levels).toEqual(['error', 'warn']);
  });

  it.each(['email', 'ip', 'to'])('refuses a raw %s field', (key) => {
    const { decisions } = setup();
    const fields = { outcome: 'created', requestId: 'r', [key]: 'parent@example.test' } as never;
    expect(() => decisions.record('demo.join', fields)).toThrow(/keyed hash/);
  });

  it('requires a requestId or jobId', () => {
    const { decisions } = setup();
    expect(() => decisions.record('demo.join', { outcome: 'created' } as never)).toThrow(
      /requestId, jobId or bootId/,
    );
  });

  it('expectDecision lists what it saw when nothing matches', async () => {
    const { decisions, lines, flush } = setup();
    decisions.record('demo.join', { outcome: 'created', requestId: 'r' });
    await flush();
    expect(() => expectDecision(lines, 'demo.join', { outcome: 'refused' })).toThrow(
      /saw \[demo.join:created:\]/,
    );
  });
});

describe('decisionLogger metrics (D563)', () => {
  const loose = () => decisionLogger<DecisionCatalog>('demo', { parent: captureLogger().logger });
  const overflow = (r: ReturnType<typeof initMetrics>) =>
    r.getSingleMetricAsString('gobbit_label_overflow_total');

  it('counts event and outcome only; reason, requestId and subjects are not labels', async () => {
    const registry = initMetrics({ process: 'api' });
    const decisions = loose();
    decisions.record('demo.join', {
      outcome: 'refused',
      reason: 'per_email',
      requestId: 'req-1',
      emailHash: 'hash-1',
    });
    decisions.record('demo.join', { outcome: 'refused', reason: 'other', requestId: 'req-2' });
    const text = await registry.getSingleMetricAsString('gobbit_decisions_total');
    expect(text).toContain('gobbit_decisions_total{event="demo.join",outcome="refused"} 2');
    expect(text).not.toMatch(/reason|requestId|emailHash|req-1|hash-1/);
  });

  it('counts the 201st distinct event name as other and raises the overflow counter', async () => {
    const registry = initMetrics({ process: 'api' });
    const decisions = loose();
    for (let i = 0; i < 200; i++) decisions.record(`demo.e${i}`, { outcome: 'ok', requestId: 'r' });
    expect(await overflow(registry)).not.toContain('metric="gobbit_decisions_total"');
    decisions.record('demo.e200', { outcome: 'ok', requestId: 'r' });
    decisions.record('demo.e0', { outcome: 'ok', requestId: 'r' });
    const text = await registry.getSingleMetricAsString('gobbit_decisions_total');
    expect(text).toContain('gobbit_decisions_total{event="other",outcome="ok"} 1');
    expect(text).toContain('gobbit_decisions_total{event="demo.e0",outcome="ok"} 2');
    expect(text).not.toContain('demo.e200');
    expect(await overflow(registry)).toContain(
      'gobbit_label_overflow_total{metric="gobbit_decisions_total"} 1',
    );
  });

  it('a fresh registry starts a fresh event-name cap', async () => {
    initMetrics({ process: 'api' });
    const decisions = loose();
    for (let i = 0; i < 201; i++) decisions.record(`demo.e${i}`, { outcome: 'ok', requestId: 'r' });
    const registry = initMetrics({ process: 'api' });
    decisions.record('demo.new', { outcome: 'ok', requestId: 'r' });
    expect(await registry.getSingleMetricAsString('gobbit_decisions_total')).toContain(
      'event="demo.new"',
    );
  });
});
