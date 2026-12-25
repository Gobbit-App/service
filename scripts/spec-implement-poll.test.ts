import { execFile } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { describe, it, type onTestFinished } from 'vitest';

const exec = promisify(execFile);

const script = path.join(import.meta.dirname, 'spec-implement-poll.sh');

// Stands in for both headless runs: the first implements while main moves, the second syncs.
const fakeClaude = `#!/usr/bin/env bash
set -e
echo "$*" >>"$FAKE_CALLS"
case "$*" in
*/sync-main*)
  git merge -q origin/main >/dev/null 2>&1 || true
  if [ "$FAKE_SYNC" = dies ]; then
    echo '{}' >specs/001-x/token-usage.json
    exit 1
  fi
  printf 'main\\nbranch\\n' >log.md
  git add log.md
  git commit -q -m 'chore: merge main'
  ;;
*)
  if [ "$FAKE_SYNC" != unneeded ]; then echo main >"$FAKE_MAIN/log.md"; fi
  git -C "$FAKE_MAIN" commit -q -a --allow-empty -m 'main moves'
  git -C "$FAKE_MAIN" push -q origin main
  echo branch >log.md
  git commit -q -a -m work
  git push -q origin HEAD
  ;;
esac
`;

async function pollOnce(sync: 'resolves' | 'dies' | 'unneeded', onCleanup: typeof onTestFinished) {
  const tmp = await mkdtemp(path.join(tmpdir(), 'impl-poll-'));
  onCleanup(() => rm(tmp, { recursive: true, force: true }));
  const at = (...parts: string[]) => path.join(tmp, ...parts);
  const env = {
    // A git hook's GIT_DIR would point these commands at the real repository.
    ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))),
    PATH: `${at('bin')}:${process.env.PATH}`,
    XDG_STATE_HOME: at('state'),
    GIT_CONFIG_GLOBAL: at('gitconfig'),
    FAKE_CALLS: at('calls'),
    FAKE_MAIN: at('main'),
    FAKE_SYNC: sync,
  };
  const git = async (dir: string, ...args: string[]) =>
    (await exec('git', ['-C', at(dir), ...args], { env })).stdout;

  for (const dir of ['bin', 'origin.git', 'main/scripts', 'main/specs/001-x', 'main/.specify']) {
    await mkdir(at(dir), { recursive: true });
  }
  await writeFile(at('gitconfig'), '[user]\nname = t\nemail = t@example.com\n');
  await writeFile(at('bin/claude'), fakeClaude, { mode: 0o755 });
  await writeFile(at('bin/pnpm'), '#!/bin/sh\n', { mode: 0o755 });
  await writeFile(at('bin/gh'), '#!/bin/sh\necho https://example.com/pr/1\n', { mode: 0o755 });
  await copyFile(script, at('main/scripts/spec-implement-poll.sh'));
  await writeFile(at('main/specs/001-x/READY.md'), 'STATUS: READY\n');
  await writeFile(at('main/.specify/keep'), '');
  await writeFile(at('main/log.md'), 'start\n');
  await git('origin.git', 'init', '-q', '--bare', '-b', 'main');
  await git('main', 'init', '-q', '-b', 'main');
  await git('main', 'remote', 'add', 'origin', at('origin.git'));
  await git('main', 'add', '-A');
  await git('main', 'commit', '-q', '-m', 'init');
  await git('main', 'push', '-q', 'origin', 'main');
  await exec('git', ['clone', '-q', at('origin.git'), at('clone')], { env });

  const { stdout, stderr } = await exec('bash', [at('clone/scripts/spec-implement-poll.sh')], {
    env,
  });
  return {
    out: stdout + stderr,
    calls: await readFile(at('calls'), 'utf8'),
    pushedLog: await git('origin.git', 'show', '001-x-impl:log.md'),
    behindMain: (await git('origin.git', 'rev-list', '--count', '001-x-impl..main')).trim(),
  };
}

describe.concurrent('spec-implement-poll.sh', { timeout: 30_000 }, () => {
  it('resolves and pushes when main moved into a conflict', async ({ expect, onTestFinished }) => {
    const run = await pollOnce('resolves', onTestFinished);
    expect(run.out).toContain('conflicts with main resolved');
    expect(run.pushedLog).toBe('main\nbranch\n');
    expect(run.behindMain).toBe('0');
  });

  it('keeps the PR as it was when the sync session dies mid-merge', async ({
    expect,
    onTestFinished,
  }) => {
    const run = await pollOnce('dies', onTestFinished);
    expect(run.out).toContain('PR: https://example.com/pr/1');
    expect(run.out).toContain('conflicts with main not resolved');
    expect(run.pushedLog).toBe('branch\n');
  });

  it('starts no second run when the branch merges cleanly', async ({ expect, onTestFinished }) => {
    const run = await pollOnce('unneeded', onTestFinished);
    expect(run.behindMain).not.toBe('0');
    expect(run.calls).not.toContain('/sync-main');
  });
});
