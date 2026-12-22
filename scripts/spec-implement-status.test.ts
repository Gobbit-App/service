import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const script = path.join(import.meta.dirname, 'spec-implement-status.sh');

describe('spec-implement-status.sh', () => {
  it('shows a spec as running only when its log is newer than the lock', async () => {
    const tmp = await mkdtemp(path.join(tmpdir(), 'impl-status-'));
    const state = path.join(tmp, 'gobbit-spec-implement');
    const put = async (file: string, text: string, minute: number) => {
      const full = path.join(state, file);
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, text);
      await utimes(full, minute * 60, minute * 60);
    };
    const run = () =>
      execFileSync('bash', [script, '--offline'], {
        env: { ...process.env, XDG_STATE_HOME: tmp, CLAUDE_CONFIG_DIR: tmp },
        encoding: 'utf8',
      });
    await put('logs/001-old-20260101-000000.log', 'HALTED: needs an env var\n', 1);
    await put('worktrees/001-old/keep', '', 1);
    await put('lock/pid', String(process.pid), 2);

    // A timer tick with nothing to do holds the lock too.
    const idleTick = run();
    await put('logs/002-new-20260102-000000.log', 'working\n', 3);
    await put('worktrees/002-new/specs/002-new/tasks.md', '- [X] T001\n- [ ] T002 next one\n', 3);
    const running = run();
    await rm(tmp, { recursive: true, force: true });

    expect(idleTick).toContain('== 001-old: STOPPED (worktree kept)\nHALTED: needs an env var');
    expect(running).toContain('== 001-old: STOPPED');
    expect(running).toContain(
      '== 002-new: RUNNING\ntasks: 1 done, 1 left\nnext: - [ ] T002 next one',
    );
  });
});
