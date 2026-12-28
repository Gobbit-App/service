import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../..', import.meta.url));
const configPath = fileURLToPath(new URL('./config.alloy', import.meta.url));

interface Compose {
  services: Record<string, { image: string; logging?: unknown }>;
}
let compose: Compose;
let image: string;

beforeAll(() => {
  const out = execFileSync(
    'docker',
    [
      ...['compose', '--env-file', '/dev/null', '--profile', 'monitoring'],
      ...['-f', 'infra/docker-compose.yml', '-f', 'infra/docker-compose.production.yml'],
      ...['config', '--format', 'json'],
    ],
    {
      cwd: root,
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        POSTGRES_PASSWORD: 'x',
        API_IMAGE_TAG: 'x',
        WEB_IMAGE_TAG: 'x',
      },
    },
  );
  compose = JSON.parse(out) as Compose;
  image = compose.services.alloy!.image;
  // Pulled here so that a cold cache does not eat a test's timeout.
  if (spawnSync('docker', ['image', 'inspect', image]).status !== 0) {
    execFileSync('docker', ['pull', '--quiet', image]);
  }
}, 600_000);

describe('production monitoring', () => {
  it('the collector accepts config.alloy', () => {
    const res = spawnSync(
      'docker',
      [
        ...['run', '--rm', '-v', `${configPath}:/etc/alloy/config.alloy:ro`],
        ...[image, 'validate', '/etc/alloy/config.alloy'],
      ],
      { encoding: 'utf8', timeout: 60_000 },
    );
    expect(res.status, res.stderr).toBe(0);
  }, 90_000);

  it('the collector scrapes the api and the worker under the job names the alerts use', () => {
    const targets = readFileSync(configPath, 'utf8').matchAll(
      /"__address__" = "([^"]+)", "job" = "([^"]+)"/g,
    );
    expect(Array.from(targets, (m) => [m[1], m[2]])).toEqual([
      ['api:9464', 'gobbit-api'],
      ['worker:9464', 'gobbit-worker'],
    ]);
  });

  it.each(['api', 'worker'])('%s logs to the journal, with no options', (service) => {
    expect(compose.services[service]!.logging).toEqual({ driver: 'journald' });
  });
});

// contracts/log-filter.md
const apiLines = String.raw`{"level":"error","component":"http","requestId":"r1","err":{"type":"DrizzleQueryError","message":"Failed query: LEAK params: LEAK","code":"23505","stack":"LEAK"},"msg":"unhandled error"}
{"level":"warn","component":"http","requestId":"r2","path":"/d/LEAK","status":404,"msg":"request"}
{"level":"error","component":"http","requestId":"r3","path":"/d/LEAK","status":503,"msg":"request"}
{"level":"warn","component":"mail","event":"mail.send","outcome":"quota","reason":"cap","requestId":"r4","msg":"mail.send","kind":"LEAK"}
{"level":"info","component":"mail","msg":"LEAK sign-in link"}
{"level":"warn","component":"search","msg":"embed failed: LEAK"}
{"level":"error","component":"x","msg":"to LEAK@example.test"}
{"level":"error","component":"x","msg":"first\nLEAK"}
Error: LEAK plain text crash
DETAIL:  Key (email)=(LEAK) exists
{"level":"error","component":"http","requestId":"?t=LEAK@x.test/<b>zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz","status":500,"msg":"request"}
`;
const dbLines = `{"level":"error","msg":"LEAK other"}\n`;

const expected = [
  {
    level: 'error',
    line: {
      component: 'http',
      msg: 'unhandled error',
      requestId: 'r1',
      errType: 'DrizzleQueryError',
      errCode: '23505',
    },
  },
  { level: 'error', line: { component: 'http', msg: 'request', requestId: 'r3', status: '503' } },
  {
    level: 'warn',
    line: {
      component: 'mail',
      msg: 'mail.send',
      event: 'mail.send',
      outcome: 'quota',
      reason: 'cap',
      requestId: 'r4',
    },
  },
  { level: 'warn', line: { component: 'search', msg: 'embed failed' } },
  { level: 'error', line: { component: 'x', msg: '[removed]' } },
  { level: 'error', line: { component: 'x', msg: 'first' } },
  {
    level: 'error',
    line: {
      component: 'http',
      msg: 'request',
      requestId: expect.stringMatching(/^[A-Za-z0-9-]{64}$/),
      status: '500',
    },
  },
];

/** The shipped `safe` stage, writing to loki.echo instead of the service. */
function testConfig(): string {
  const block = /^loki\.process "safe" \{[\s\S]*?^\}/m.exec(readFileSync(configPath, 'utf8'))?.[0];
  const target = 'forward_to = [loki.write.grafana.receiver]';
  expect(block).toContain(target);
  return `
logging {
  format = "json"
}
loki.source.file "in" {
  targets = [
    {"__path__" = "/in/api.log", "service" = "api"},
    {"__path__" = "/in/db.log", "service" = "db"},
  ]
  forward_to = [loki.process.safe.receiver]
}
loki.echo "out" { }
${block!.replace(target, 'forward_to = [loki.echo.out.receiver]')}
`;
}

describe('log filter', () => {
  let dir: string;
  let container: string | undefined;

  afterAll(() => {
    if (container) spawnSync('docker', ['rm', '-f', container]);
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  function echoed() {
    const res = spawnSync('docker', ['logs', container!], { encoding: 'utf8' });
    const logs = res.stdout + res.stderr;
    const entries = logs
      .split('\n')
      .filter((l) => l.startsWith('{'))
      .map((l) => JSON.parse(l) as { component_id?: string; entry: string; labels: string })
      .filter((l) => l.component_id === 'loki.echo.out');
    return { logs, entries };
  }

  it('lets out exactly the lines and fields of the contract', async () => {
    dir = mkdtempSync(join(tmpdir(), 'gobbit-alloy-'));
    // mkdtemp is owner-only and the image may not run as this user.
    chmodSync(dir, 0o755);
    writeFileSync(join(dir, 'test.alloy'), testConfig());
    writeFileSync(join(dir, 'api.log'), apiLines);
    writeFileSync(join(dir, 'db.log'), dbLines);
    container = execFileSync(
      'docker',
      [
        ...['run', '-d', '-v', `${dir}:/in:ro`, image, 'run', '--disable-reporting'],
        ...['--storage.path=/tmp/data', '/in/test.alloy'],
      ],
      { encoding: 'utf8' },
    ).trim();

    const deadline = Date.now() + 60_000;
    while (echoed().entries.length < expected.length && Date.now() < deadline) await sleep(500);
    await sleep(3000); // there must be no eighth line
    const { logs, entries } = echoed();
    expect(entries.length, logs).toBe(expected.length);

    const lines = entries.map(
      (e) =>
        Object.fromEntries(
          Object.entries(JSON.parse(e.entry) as Record<string, unknown>)
            .filter(([, v]) => v !== null && v !== '')
            .map(([k, v]) => [k, k === 'status' ? String(v) : v]),
        ) as Record<string, unknown>,
    );
    const levels = entries.map((e) => /\blevel="([^"]*)"/.exec(e.labels)?.[1]);
    expect(lines.map((line, i) => ({ level: levels[i], line }))).toEqual(expected);
    for (const e of entries) expect(e.labels).toContain('service="api"');

    const cleaned = lines.at(-1)!.requestId as string;
    const sent = entries.map((e) => e.entry + e.labels).join('\n');
    expect(sent.replace(cleaned, '')).not.toContain('LEAK');
  }, 120_000);
});

describe('alert rules', () => {
  // The version in .github/workflows/ci.yml.
  const prometheus = 'prom/prometheus:v3.17.0';
  const dir = fileURLToPath(new URL('.', import.meta.url));

  beforeAll(() => {
    if (spawnSync('docker', ['image', 'inspect', prometheus]).status !== 0) {
      execFileSync('docker', ['pull', '--quiet', prometheus]);
    }
  }, 600_000);

  it.each([
    ['check', 'rules', 'alerts.yml'],
    ['test', 'rules', 'alerts.test.yml'],
  ])(
    'promtool %s %s %s passes',
    (...args) => {
      const res = spawnSync(
        'docker',
        [
          ...['run', '--rm', '-v', `${dir}:/rules:ro`, '-w', '/rules'],
          ...['--entrypoint', 'promtool', prometheus, ...args],
        ],
        { encoding: 'utf8', timeout: 60_000 },
      );
      expect(res.status, res.stdout + res.stderr).toBe(0);
    },
    90_000,
  );

  it('the job status table tells on demand, switched off, healthy and overdue apart (071)', () => {
    const { panels } = JSON.parse(readFileSync(join(dir, 'dashboard.json'), 'utf8')) as {
      panels: { title: string; targets?: { refId: string; expr: string }[] }[];
    };
    const targets = panels.find((p) => p.title === 'Job status')!.targets!;
    const expr = (refId: string) => targets.find((t) => t.refId === refId)!.expr;
    const series = (metric: string, queue: string, value: number) => ({
      series: `gobbit_job_${metric}{queue="${queue}"}`,
      values: `${value}+0x60`,
    });
    const scheduled = ['healthy', 'late', 'never'];
    const samples = (values: Record<string, number>) =>
      Object.entries(values).map(([queue, value]) => ({ labels: `{queue="${queue}"}`, value }));
    // Evaluated at 3600 s with 900 s allowed. JSON is valid YAML.
    const suite = {
      tests: [
        {
          interval: '1m',
          input_series: [
            ...[...scheduled, 'off', 'demand'].map((q) => series('failed', q, 0)),
            ...[...scheduled, 'off'].map((q) => series('overdue_after_seconds', q, 900)),
            ...scheduled.map((q) => series('scheduled_since_timestamp_seconds', q, 0)),
            series('last_success_timestamp_seconds', 'healthy', 3500),
            series('last_success_timestamp_seconds', 'late', 60),
          ],
          promql_expr_test: [
            {
              expr: expr('E'),
              eval_time: '1h',
              exp_samples: samples({ demand: 0, healthy: 2, late: 2, never: 2, off: 1 }),
            },
            {
              expr: expr('F'),
              eval_time: '1h',
              exp_samples: samples({ healthy: 0, late: 1, never: 1 }),
            },
          ],
        },
      ],
    };
    const tmp = mkdtempSync(join(tmpdir(), 'gobbit-promql-'));
    try {
      chmodSync(tmp, 0o755);
      writeFileSync(join(tmp, 'table.test.yml'), JSON.stringify(suite));
      const res = spawnSync(
        'docker',
        [
          ...['run', '--rm', '-v', `${tmp}:/t:ro`, '--entrypoint', 'promtool'],
          ...[prometheus, 'test', 'rules', '/t/table.test.yml'],
        ],
        { encoding: 'utf8', timeout: 60_000 },
      );
      expect(res.status, res.stdout + res.stderr).toBe(0);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }, 90_000);

  it('every rule is expected to fire in alerts.test.yml', () => {
    const read = (file: string) => readFileSync(join(dir, file), 'utf8');
    const rules = [...read('alerts.yml').matchAll(/^\s*- alert: (\S+)/gm)].map((m) => m[1]!);
    const tests = read('alerts.test.yml');
    expect(rules.length).toBeGreaterThan(0);
    // Only an expected sample counts: an `expr` may name an alert that must stay quiet.
    expect(rules.filter((name) => !tests.includes(`labels: '{alertname="${name}"`))).toEqual([]);
  });
});
