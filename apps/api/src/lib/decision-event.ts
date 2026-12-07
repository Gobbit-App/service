import { Counter, type Registry } from 'prom-client';
import { countOverflow, getMetrics } from '../metrics/registry';
import { childLogger, logger as rootLogger, type Logger } from './logger';

export type DecisionLevel = 'info' | 'warn' | 'error';

/** Per-event outcome/reason sets: `{ 'waitlist.join': { outcome: 'created' | …; reason: … } }`. */
export type DecisionCatalog = Record<string, { outcome: string; reason?: string }>;

/** Exactly one correlation id: the request's, the pg-boss job's, or the process start's. */
type Correlation =
  | { requestId: string; jobId?: never; bootId?: never }
  | { jobId: string; requestId?: never; bootId?: never }
  | { bootId: string; requestId?: never; jobId?: never };

/** Subjects are ids or keyed hashes (`emailHash`, `ipHash`); never the raw value. */
type Subjects = Record<string, string | number | boolean | readonly string[] | null | undefined> & {
  email?: never;
  ip?: never;
};

export type DecisionFields<C extends DecisionCatalog, E extends keyof C> = {
  outcome: C[E]['outcome'];
  reason?: C[E]['reason'];
} & Correlation &
  Subjects;

const MAX_EVENT_NAMES = 200;
const seenEvents = new WeakMap<Registry, Set<string>>();

function countDecision(event: string, outcome: string): void {
  const registry = getMetrics()?.registry;
  if (!registry) return;
  const counter =
    (registry.getSingleMetric('gobbit_decisions_total') as
      Counter<'event' | 'outcome'> | undefined) ??
    new Counter({
      name: 'gobbit_decisions_total',
      help: 'Decision events by event name and outcome',
      labelNames: ['event', 'outcome'],
      registers: [registry],
    });
  let seen = seenEvents.get(registry);
  if (!seen) seenEvents.set(registry, (seen = new Set()));
  let label = event;
  if (!seen.has(event)) {
    if (seen.size < MAX_EVENT_NAMES) seen.add(event);
    else {
      label = 'other';
      countOverflow('gobbit_decisions_total');
    }
  }
  counter.inc({ event: label, outcome });
}

/** Keys that would put personal data in a log line (constitution IV, D239). */
const FORBIDDEN_KEYS = new Set(['email', 'ip', 'emailAddress', 'ipAddress', 'to']);

/**
 * D239 / ADR-060: one JSON line per decision about a person, their content or experience.
 * `levels` maps `event`, `event:outcome` or `event:outcome:reason` to a level (default `info`); a missing correlation id
 * or a raw `email`/`ip` field is a programming error and throws.
 */
export function decisionLogger<C extends DecisionCatalog>(
  component: string,
  opts: { levels?: Partial<Record<string, DecisionLevel>>; parent?: Logger } = {},
) {
  const log = childLogger(component, opts.parent ?? rootLogger);
  const levels = opts.levels ?? {};

  return {
    record<E extends keyof C & string>(event: E, fields: DecisionFields<C, E>): void {
      for (const key of Object.keys(fields)) {
        if (FORBIDDEN_KEYS.has(key)) {
          throw new Error(`decision event ${event}: field "${key}" must be a keyed hash`);
        }
      }
      const correlated = fields as { requestId?: string; jobId?: string; bootId?: string };
      if (!correlated.requestId && !correlated.jobId && !correlated.bootId) {
        throw new Error(`decision event ${event}: requestId, jobId or bootId is required`);
      }
      const outcome = `${event}:${String(fields.outcome)}`;
      const level =
        (fields.reason ? levels[`${outcome}:${String(fields.reason)}`] : undefined) ??
        levels[outcome] ??
        levels[event] ??
        'info';
      log[level]({ event, ...fields }, event);
      try {
        countDecision(event, String(fields.outcome));
      } catch {
        // metrics must never break a decision
      }
    },
  };
}

export type DecisionLogger<C extends DecisionCatalog> = ReturnType<typeof decisionLogger<C>>;
