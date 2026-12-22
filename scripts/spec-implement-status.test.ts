import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const script = path.join(import.meta.dirname, 'spec-implement-status.sh');

describe('spec-implement-status.sh', () => {
  it('tells the running spec from a halted one and counts tasks', async () => {
    const tmp = await mkdtemp(path.join(tmpdir(), 'impl-status-'));
    const state = path.join(tmp, 'gobbit-spec-implement');
    const put = async (file: string, text: string) => {
      const full = path.join(state, file);
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, text);
    };
    await put('logs/001-old-20260101-000000.log', 'HALTED: needs an env var\n');
    await put('worktrees/001-old/keep', '');
    // Written last, so it is the newest log: the active run.
    await new Promise((resolve) => setTimeout(resolve, 20));
    await put('logs/002-new-20260102-000000.log', 'working\n');
    await put('worktrees/002-new/specs/002-new/tasks.md', '- [X] T001\n- [ ] T002 next one\n');
    await put('lock/pid', String(process.pid));

    const out = execFileSync('bash', [script, '--offline'], {
      env: { ...process.env, XDG_STATE_HOME: tmp, CLAUDE_CONFIG_DIR: tmp },
      encoding: 'utf8',
    });
    await rm(tmp, { recursive: true, force: true });

    expect(out).toContain('== 001-old: STOPPED (worktree kept)\nHALTED: needs an env var');
    expect(out).toContain('== 002-new: RUNNING\ntasks: 1 done, 1 left\nnext: - [ ] T002 next one');
  });
});
