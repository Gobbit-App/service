import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (file: string) =>
  readFileSync(new URL(`../../../../infra/${file}`, import.meta.url), 'utf8');
const compose = read('docker-compose.yml');

// Line-based: a service is a 2-space key under `services:`, its own keys sit at 4 spaces.
function serviceBlock(name: string): string {
  const lines = compose.split('\n');
  const start = lines.findIndex((l) => l === `  ${name}:`);
  if (start < 0) throw new Error(`service ${name} not found`);
  const end = lines.findIndex((l, i) => i > start && /^\S|^ {2}\S/.test(l));
  return lines.slice(start, end < 0 ? undefined : end).join('\n');
}

describe('compose guard (D569)', () => {
  it.each(['api', 'worker'])('%s publishes no ports', (name) => {
    expect(serviceBlock(name)).not.toMatch(/^ {4}ports:/m);
  });

  it('the production overlay publishes no ports at all (ADR-099)', () => {
    expect(read('docker-compose.production.yml')).not.toMatch(/^\s*ports:/m);
  });
});
