import { Counter, Gauge, Registry } from 'prom-client';

export type Metrics = { registry: Registry; labelOverflow: Counter<'metric'> };

let current: Metrics | undefined;

export function initMetrics(opts: { process: 'api' | 'worker'; commit?: string }): Registry {
  const registry = new Registry();
  const labelOverflow = new Counter({
    name: 'gobbit_label_overflow_total',
    help: 'Label values dropped because a label set was exceeded',
    labelNames: ['metric'],
    registers: [registry],
  });
  new Gauge({
    name: 'gobbit_build_info',
    help: 'Build commit and process, always 1',
    labelNames: ['commit', 'process'],
    registers: [registry],
  }).set({ commit: opts.commit || 'unknown', process: opts.process }, 1);
  current = { registry, labelOverflow };
  return registry;
}

export const getMetrics = (): Metrics | undefined => current;

export const countOverflow = (metric: string): void => {
  current?.labelOverflow.inc({ metric });
};
