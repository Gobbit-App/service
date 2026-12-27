import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('./production-deploy.sh', import.meta.url));

describe('production-deploy.sh', () => {
  // The argument is whatever the deploy key's holder sent; nothing may run before it is checked.
  it.each(['', 'main', 'a'.repeat(39), `${'a'.repeat(40)}; id`, `${'a'.repeat(40)}\nid`, '--help'])(
    'refuses %j',
    (arg) => {
      const res = spawnSync('bash', [script, arg], { env: { PATH: process.env.PATH } });
      expect(res.status).toBe(2);
      expect(res.stderr.toString()).toMatch(/^usage:/);
    },
  );
});

describe('production-deploy.sh monitoring step', () => {
  const log = 'echo "${0##*/} $*" >>"$CALLS"';
  const fakes = {
    git: log,
    flock: log,
    // Drops the duration and runs the rest; a hang is what the real one reports as 124.
    timeout: `${log}
[[ $COLLECTOR == hang ]] && exit 124
shift
exec "$@"`,
    docker: `${log}
[[ $* == *" alloy" && $COLLECTOR == fail ]] && exit 1
[[ $* == *"--wait-timeout"* && $APP == fail ]] && exit 1
exit 0`,
  };
  let home: string;
  afterEach(() => rmSync(home, { recursive: true, force: true }));

  function deploy({ token = 'glc_x', collector = 'ok', app = 'ok' } = {}) {
    home = mkdtempSync(join(tmpdir(), 'gobbit-deploy-'));
    mkdirSync(join(home, 'repo'));
    mkdirSync(join(home, 'bin'));
    writeFileSync(join(home, '.env'), `GRAFANA_CLOUD_TOKEN=${token}\n`);
    for (const [name, body] of Object.entries(fakes)) {
      writeFileSync(join(home, 'bin', name), `#!/usr/bin/env bash\n${body}\n`, { mode: 0o755 });
    }
    const calls = join(home, 'calls');
    const res = spawnSync('bash', [script, 'a'.repeat(40)], {
      input: 'ghcr-token',
      encoding: 'utf8',
      env: {
        PATH: `${join(home, 'bin')}:${process.env.PATH}`,
        GOBBIT_HOME: home,
        CALLS: calls,
        COLLECTOR: collector,
        APP: app,
      },
    });
    const lines = readFileSync(calls, 'utf8').trim().split('\n');
    return {
      ...res,
      lines,
      app: lines.findIndex((l) => l.includes('--wait-timeout')),
      collector: lines.findIndex((l) => l.endsWith(' alloy')),
    };
  }

  it.each(['', '""'])('does not start the collector with the token %j', (token) => {
    const res = deploy({ token });
    expect(res.status).toBe(0);
    expect(res.app).toBeGreaterThan(-1);
    expect(res.collector).toBe(-1);
  });

  it('starts the collector after the app, under a time limit', () => {
    const res = deploy();
    expect(res.status).toBe(0);
    expect(res.stderr).not.toContain('warning:');
    expect(res.app).toBeGreaterThan(-1);
    expect(res.collector).toBeGreaterThan(res.app);
    expect(res.lines[res.collector]).toMatch(
      /^timeout 120 docker compose .* --no-deps --force-recreate alloy$/,
    );
  });

  it.each(['fail', 'hang'])('only warns when the collector ends in %s', (collector) => {
    const res = deploy({ collector });
    expect(res.status).toBe(0);
    expect(res.collector).toBeGreaterThan(res.app);
    expect(res.stderr).toContain('warning: monitoring did not start');
    expect(res.stdout).toContain('deployed');
  });

  it('fails without calling the collector when the app fails', () => {
    const res = deploy({ app: 'fail' });
    expect(res.status).toBe(1);
    expect(res.app).toBeGreaterThan(-1);
    expect(res.collector).toBe(-1);
  });
});
