import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const overlay = readFileSync(new URL('../docker-compose.production.yml', import.meta.url), 'utf8');

// Line-based: a service is a 2-space key under `services:`, its own keys sit at 4 spaces.
const alloy = /^ {2}alloy:\n((?: {4}.*\n|\n)+)/m.exec(overlay)?.[1] ?? '';

/** The lines nested under one of the service's keys, trimmed, comments dropped. */
const entries = (key: string) =>
  (new RegExp(`^ {4}${key}:\\n((?: {6}.*\\n)+)`, 'm').exec(alloy)?.[1] ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));

describe('alloy service (contracts/deploy.md)', () => {
  it('has only these keys, so no ports, expose, privileged or env_file', () => {
    expect(alloy.match(/^ {4}[a-z_]+(?=:)/gm)?.map((k) => k.trim())).toEqual([
      'profiles',
      'image',
      'command',
      'environment',
      'read_only',
      'cap_drop',
      'security_opt',
      'mem_limit',
      'volumes',
      'logging',
      'restart',
    ]);
  });

  it('is behind the profile, pinned by digest and locked down', () => {
    for (const line of [
      'profiles: [monitoring]',
      'image: grafana/alloy:v1.23.0@sha256:b209f37fad4426ba7ce4bc9911a5b4db3d369502543558845c7d3699fd48fb74',
      'read_only: true',
      'cap_drop: [ALL]',
      'security_opt: [no-new-privileges:true]',
      'mem_limit: 256m',
    ]) {
      expect(alloy).toContain(`    ${line}\n`);
    }
  });

  it('mounts only the configuration, the journal and its data volume', () => {
    expect(entries('volumes')).toEqual([
      '- ./monitoring/config.alloy:/etc/alloy/config.alloy:ro',
      '- /var/log/journal:/var/log/journal:ro',
      '- alloy:/data',
    ]);
    expect(alloy).not.toContain('docker.sock');
  });

  it('gets only the five settings (D685)', () => {
    const names = [
      'GRAFANA_METRICS_URL',
      'GRAFANA_METRICS_USER',
      'GRAFANA_LOGS_URL',
      'GRAFANA_LOGS_USER',
      'GRAFANA_CLOUD_TOKEN',
    ];
    expect(entries('environment')).toEqual(names.map((n) => `${n}: \${${n}:-}`));
  });
});
