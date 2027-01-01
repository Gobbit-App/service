import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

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

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

// Only the table rows of metrics.md count as "listed".
const listed = new Set(
  read('../../docs/design/metrics.md')
    .split('\n')
    .filter((l) => l.startsWith('|'))
    .join('\n')
    .match(/gobbit_[a-z0-9_]+/g),
);

/** Metric names in a PromQL expression that neither metrics.md nor the allowed set covers. */
function unlistedMetrics(expr: string): string[] {
  const names = expr
    .replace(/"(?:[^"\\]|\\.)*"/g, '""')
    .replace(/\{[^}]*\}|\[[^\]]*\]/g, '')
    .replace(/\b(by|on|without|ignoring)\s*\([^)]*\)/g, '')
    .match(/\b[a-zA-Z_:][\w:]*\b(?!\s*\()/g);
  return (names ?? []).filter(
    (n) =>
      !/^(and|or|unless|offset|up|probe_success|node_\w+)$/.test(n) &&
      !listed.has(n.replace(/_(bucket|sum|count)$/, '')),
  );
}

// Line-based: a rule starts at `- alert:`; a folded value is the lines indented under it.
const rules = read('./alerts.yml')
  .split(/^ {6}- alert: /m)
  .slice(1)
  .map((block) => ({
    name: block.split('\n')[0]!,
    severity: /^ {8}labels: \{ severity: (\w+) \}$/m.exec(block)?.[1],
    summary: /^ {10}summary: (.+)$/m.exec(block)?.[1]?.replace(/^'(.*)'$/, '$1') ?? '',
    expr: (/^ {8}expr: (?:>-\n((?: {10}.*\n)+)|(.+))/m.exec(block)?.slice(1) ?? []).join(''),
  }));

describe('alert rules (data-model.md alert_rule)', () => {
  it('has these names, each once', () => {
    expect(rules.map((r) => r.name)).toEqual([
      'SiteDown',
      'ServerErrors',
      'RefusalsHigh',
      'SecondStepUnreadable',
      'SecondStepReset',
      'MailRefused',
      'LimitNear',
      'LimitAlmostReached',
      'DiskFilling',
      'DiskAlmostFull',
      'MemoryHigh',
      'JobsWaiting',
      'RemindersStuck',
      'JobOverdue',
      'JobFailing',
      'UsageReadingStale',
      'UsageReadingLost',
      'MetricsMissing',
    ]);
  });

  it('gives every rule a row in the runbook (FR-017)', () => {
    const section = /^### Production monitoring.*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(
      read('../README.md'),
    )?.[1];
    expect(rules.filter((r) => !section?.includes(`\n| \`${r.name}\` |`))).toEqual([]);
  });

  it('reports a metric that is not listed', () => {
    expect(unlistedMetrics('sum (foo_total{a="b"}) or up offset 5m')).toEqual(['foo_total']);
  });

  it.each(rules)('$name', ({ severity, summary, expr }) => {
    expect(['page', 'warn']).toContain(severity);
    const plain = summary.replace(/\{\{ \$labels\.(resource|queue|event) \}\}/g, 'x');
    expect(plain).not.toMatch(/\{\{|\}\}|\$/);
    expect(plain).toMatch(/^[^.!?]*(\.\d[^.!?]*)*\.$/);
    expect(expr).not.toBe('');
    expect(unlistedMetrics(expr)).toEqual([]);
  });
});

describe('dashboard.json (FR-013)', () => {
  // The reviver sees every value at any depth, so nested panels and targets are covered.
  const exprs: string[] = [];
  const sources: unknown[] = [];
  const page = JSON.parse(read('./dashboard.json'), (key, value) => {
    if (key === 'expr') exprs.push(value);
    if (key === 'datasource') sources.push(value?.uid);
    return value;
  });

  it('has the fixed id', () => {
    expect(page).toMatchObject({ id: null, uid: 'gobbit-production' });
  });

  it('reads only the two Grafana Cloud data sources', () => {
    expect(new Set(sources)).toEqual(new Set(['grafanacloud-prom', 'grafanacloud-logs']));
  });

  it('shows only listed metrics', () => {
    expect(exprs).not.toEqual([]);
    expect(exprs.flatMap(unlistedMetrics)).toEqual([]);
  });
});

describe('dashboard.json Jobs row (071)', () => {
  interface Panel {
    type: string;
    title: string;
    targets?: { expr: string; instant?: boolean; format?: string }[];
    transformations?: { id: string; options: { renameByName?: Record<string, string> } }[];
  }
  const { panels } = JSON.parse(read('./dashboard.json')) as { panels: Panel[] };
  const start = panels.findIndex((p) => p.type === 'row' && p.title === 'Jobs');
  const end = panels.findIndex((p, i) => i > start && p.type === 'row');
  const jobs = start < 0 ? [] : panels.slice(start + 1, end < 0 ? undefined : end);

  it('has a status table with the columns of FR-001, merged by queue', () => {
    const table = jobs.find((p) => p.type === 'table');
    const names = table?.transformations?.find((t) => t.id === 'organize')?.options.renameByName;
    expect(Object.values(names ?? {})).toEqual([
      'Queue',
      'Last success',
      'Last result',
      'Waiting',
      'Failed',
      'Scheduled',
      'Overdue',
    ]);
    expect(table?.transformations?.[0]?.id).toBe('merge');
    expect(table?.targets?.every((t) => t.instant && t.format === 'table')).toBe(true);
    // D700: the queue deletes finished jobs after 7 days.
    expect(table?.targets?.[0]?.expr).toContain(
      'max_over_time(gobbit_job_last_success_timestamp_seconds[14d])',
    );
  });

  it.each([
    'sum by (queue, result) (increase(gobbit_job_runs_total[$__rate_interval]))',
    'histogram_quantile(0.95, sum by (queue, le) (rate(gobbit_job_duration_seconds_bucket[$__rate_interval])))',
    'sum by (queue, state) (gobbit_queue_depth)',
  ])('shows over the chosen time range: %s (FR-004)', (expr) => {
    const panel = jobs.find((p) => p.targets?.some((t) => t.expr === expr));
    expect(panel?.type).toBe('timeseries');
    expect(panel?.targets?.every((t) => !t.instant)).toBe(true);
  });

  it('has a heartbeat panel that keeps rising per process (FR-005)', () => {
    const expr = jobs.flatMap((p) => p.targets ?? []).map((t) => t.expr);
    expect(expr).toContain(
      'time() - max by (job) (max_over_time(gobbit_heartbeat_last_success_timestamp_seconds[14d]))',
    );
  });
});

describe('push.sh (contracts/deploy.md)', () => {
  const token = 'glsa_secret"\\x';
  const dashboard = { uid: 'gobbit-production', title: 'stand-in' };
  let dir: string;

  // Records each call's arguments, standard input and body file, then answers $STATUS.
  const fakeCurl = `#!/usr/bin/env bash
call="$CALLS/$(ls "$CALLS" | wc -l)"
mkdir "$call"
printf '%s\\0' "$@" >"$call/args"
cat >"$call/stdin"
for a in "$@"; do [[ $a == @* ]] && cp "\${a#@}" "$call/body"; done
printf 'some body\\n%s' "$STATUS"
`;

  beforeEach(() => {
    // A copy, because the script reads its files from its own directory.
    dir = mkdtempSync(join(tmpdir(), 'push-'));
    for (const file of ['push.sh', 'alerts.yml']) {
      copyFileSync(fileURLToPath(new URL(file, import.meta.url)), join(dir, file));
    }
    writeFileSync(join(dir, 'dashboard.json'), JSON.stringify(dashboard));
    mkdirSync(join(dir, 'calls'));
    writeFileSync(join(dir, 'curl'), fakeCurl);
    chmodSync(join(dir, 'curl'), 0o755);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function push(url: string, status = 200, ci = '') {
    const run = spawnSync('bash', [join(dir, 'push.sh'), url], {
      input: `${token}\n`,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${dir}:${process.env.PATH}`,
        CALLS: join(dir, 'calls'),
        STATUS: String(status),
        // GitHub Actions sets CI, so every case says which it means.
        CI: ci,
      },
    });
    const calls = readdirSync(join(dir, 'calls'))
      .sort()
      .map((n) => {
        const file = (name: string) => join(dir, 'calls', n, name);
        return {
          args: readFileSync(file('args'), 'utf8').split('\0').slice(0, -1),
          stdin: readFileSync(file('stdin'), 'utf8'),
          body: existsSync(file('body')) ? readFileSync(file('body'), 'utf8') : '',
        };
      });
    const visible = [run.stdout, run.stderr, ...calls.flatMap((c) => c.args)].join('\n');
    expect(visible).not.toContain('glsa_secret');
    for (const { args, stdin } of calls) {
      expect(stdin).toBe('header = "Authorization: Bearer glsa_secret\\"\\\\x"\n');
      expect(args.filter((a) => /^-[a-zA-Z]*L|^--location/.test(a))).toEqual([]);
    }
    return { status: run.status, stderr: run.stderr, calls };
  }

  it('sends the rules, then the page', () => {
    const { status, calls } = push('https://grafana.example.test/');
    expect(status).toBe(0);
    expect(calls).toHaveLength(2);
    const [rulesCall, pageCall] = calls;
    const headers = (args: string[]) => args.filter((_, i) => args[i - 1] === '-H');

    expect(rulesCall!.args.at(-1)).toBe(
      'https://grafana.example.test/api/convert/prometheus/config/v1/rules',
    );
    expect(headers(rulesCall!.args)).toEqual([
      'Content-Type: application/yaml',
      'X-Grafana-Alerting-Datasource-UID: grafanacloud-prom',
      'X-Grafana-Alerting-Exec-Err-State: Error',
    ]);
    expect(rulesCall!.body).toBe(read('./alerts.yml').replace(/^groups:/m, 'Gobbit production:'));

    expect(pageCall!.args.at(-1)).toBe('https://grafana.example.test/api/dashboards/db');
    expect(headers(pageCall!.args)).toEqual(['Content-Type: application/json']);
    expect(JSON.parse(pageCall!.body)).toEqual({ dashboard, overwrite: true });
  });

  it.each([302, 500])('exits 1 on %i and sends nothing more', (answer) => {
    const { status, stderr, calls } = push('https://grafana.example.test', answer);
    expect(status).toBe(1);
    expect(stderr).toContain(`answered ${answer}\nsome body`);
    expect(calls).toHaveLength(1);
  });

  it('prints no body for a refused push in CI (071 FR-011)', () => {
    const { status, stderr, calls } = push('https://grafana.example.test', 403, 'true');
    expect(status).toBe(1);
    expect(stderr).toBe('/api/convert/prometheus/config/v1/rules answered 403\n');
    expect(calls).toHaveLength(1);
  });

  it('refuses http:// without calling', () => {
    const { status, calls } = push('http://grafana.example.test');
    expect(status).toBe(2);
    expect(calls).toEqual([]);
  });
});

describe('monitoring-push job (071 contracts/ci-push.md)', () => {
  const workflow = read('../../.github/workflows/deploy-production.yml');
  const jobBlock = (name: string) =>
    new RegExp(`^  ${name}:\\n((?: {4}.*\\n|\\n)+)`, 'm').exec(workflow)?.[1] ?? '';
  const job = jobBlock('monitoring-push');
  const script = (/^ {8}run: \|\n((?: {10}.*\n|\n)+)/m.exec(job)?.[1] ?? '').replace(
    /^ {10}/gm,
    '',
  );

  it('runs after the deploy, on the deployed commit', () => {
    expect(jobBlock('deploy')).toContain(
      '    outputs:\n      sha: ${{ steps.pick.outputs.sha }}\n',
    );
    for (const lines of [
      '    needs: deploy\n',
      '    environment:\n      name: Production\n      deployment: false\n',
      '    permissions:\n      contents: read\n    steps:\n',
      '          ref: ${{ needs.deploy.outputs.sha }}\n          persist-credentials: false\n',
    ]) {
      expect(job).toContain(lines);
    }
    expect(job).toMatch(/^ {4}timeout-minutes: \d+$/m);
    expect(job).not.toMatch(/^ {4}(if|env):/m);
    expect(job.match(/uses: .+/g)).toEqual(['uses: actions/checkout@v7']);
    expect(script).not.toContain('${{');
  });

  it('is the only thing that pushes: ci.yml never runs push.sh', () => {
    expect(read('../../.github/workflows/ci.yml')).not.toContain('push.sh');
  });

  // The step's own script, with a stand-in push.sh that records what it was given.
  function step(url: string, token: string, exit = 0) {
    const dir = mkdtempSync(join(tmpdir(), 'job-'));
    try {
      mkdirSync(join(dir, 'infra/monitoring'), { recursive: true });
      writeFileSync(
        join(dir, 'infra/monitoring/push.sh'),
        `echo "$1" >args\ncat >stdin\nexit ${exit}\n`,
      );
      const run = spawnSync('bash', ['-e', '-c', script], {
        cwd: dir,
        encoding: 'utf8',
        env: { ...process.env, GRAFANA_URL: url, GRAFANA_PUSH_TOKEN: token },
      });
      const file = (name: string) =>
        existsSync(join(dir, name)) ? readFileSync(join(dir, name), 'utf8') : null;
      return {
        status: run.status,
        output: run.stdout + run.stderr,
        args: file('args'),
        stdin: file('stdin'),
      };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  const url = 'https://grafana.example.test:443/base';

  it('skips with a notice when neither setting is present', () => {
    const { status, output, args } = step('', '');
    expect(status).toBe(0);
    expect(output).toMatch(/^::notice::/);
    expect(args).toBeNull();
  });

  it.each([
    [url, ''],
    ['', 'glsa_secret'],
  ])('fails when only one is present (%j, %j)', (u, token) => {
    const { status, output, args } = step(u, token);
    expect(status).toBe(1);
    expect(output).not.toMatch(/grafana\.example|glsa_secret/);
    expect(args).toBeNull();
  });

  it('masks the host, then pushes with the token on stdin', () => {
    const { status, output, args, stdin } = step(url, 'glsa_secret');
    expect(status).toBe(0);
    expect(output).toBe('::add-mask::grafana.example.test\n');
    expect(args).toBe(`${url}\n`);
    expect(stdin).toBe('glsa_secret\n');
  });

  it('fails when the push fails', () => {
    expect(step(url, 'glsa_secret', 1).status).toBe(1);
  });
});
