import { mkdir, mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  DECISIONS_HEADING,
  DEVIATIONS_HEADING,
  type Deps,
  type PrInfo,
  type SpecFiles,
  buildFeatureStatus,
  buildSpecOverview,
  buildUiWalkthrough,
  main,
  readMarkdown,
  relatedPrs,
  section,
} from './pr-artifacts';

const BLOB = 'https://github.com/o/r/blob/branch/specs/x';
const pr: PrInfo = { number: 255, title: 'Feature', url: 'https://x/pr/255', headRefName: 'b' };

function overviewOf(specDir: string, files: SpecFiles): string {
  return buildSpecOverview({
    specDir,
    files,
    pr,
    related: [{ ...pr, state: 'OPEN' }],
    blobBase: BLOB,
  });
}

describe('section', () => {
  it('returns the heading through the next heading of the same or higher level', () => {
    const md = '# A\n\n## B\nx\n### C\ny\n## D\nz';
    expect(section(md, /^B$/)).toBe('## B\nx\n### C\ny');
  });

  it('is undefined when no heading matches', () => {
    expect(section('## B\nx', /^Nope$/)).toBeUndefined();
  });

  it('ignores headings inside fenced code', () => {
    const md = '## B\n```\n## not a heading\n```\nx\n## D';
    expect(section(md, /^B$/)).toBe('## B\n```\n## not a heading\n```\nx');
  });
});

const SPEC = [
  '# Feature Specification: Demo',
  '## User Scenarios & Testing *(mandatory)*',
  '### User Story 1 - A reader suggests (Priority: P1)',
  'A reader opens a card.',
  '**Why this priority**: core.',
  '## Success Criteria *(mandatory)*',
  '### Measurable Outcomes',
  '- **SC-001**: works',
].join('\n');
const PLAN_SPLIT =
  '# Plan\n## Summary\nShort.\n**E2E tier**: full.\n## PR split (small PRs)\n1. **One**';
const TASKS_SLICING = '# Tasks\n## PR slicing\n| PR | Tasks |\n## Phase 1: Setup\n- [ ] T001 a';

describe('buildSpecOverview', () => {
  it('copies the PR split, summary, stories and success criteria from plan.md and spec.md', () => {
    const md = overviewOf('specs/001-demo', { 'spec.md': SPEC, 'plan.md': PLAN_SPLIT });
    expect(md).toMatch(/^# Demo\n/);
    expect(md).toContain('## PR split\n\n1. **One**');
    expect(md).toContain('## How it works\n\nShort.');
    expect(md).toContain('**E2E tier**: full.');
    expect(md).toContain('### A reader suggests (P1)\n\nA reader opens a card.');
    expect(md).not.toContain('Why this priority');
    expect(md).toContain('## How we know it works\n\n### Measurable Outcomes');
    expect(md).toContain(`[plan.md](${BLOB}/plan.md)`);
  });

  const CLARIFIED = `${SPEC}\n## Background\nBecause.\n## Clarifications\n- Q: a? → A: b`;
  const READY = '# R\n## Decisions to check\n1. Members only\n## Deviations\nNone.';

  it('opens with decisions and deviations, then why, what and how, and ends with delivery', () => {
    const md = overviewOf('specs/001-demo', {
      'spec.md': CLARIFIED,
      'plan.md': PLAN_SPLIT,
      'READY.md': READY,
      'research.md': '## D1: One table\n- **Decision**: x\n## D2 — No limit',
    });
    expect(md.match(/^## .+/gm)).toEqual([
      '## Decisions',
      '## Deviations',
      '## Why',
      '## What it includes',
      '## How we know it works',
      '## How it works',
      '## PR split',
      '## This PR',
      '## Read the full spec',
    ]);
    expect(md).toContain('## Decisions\n\n1. Members only\n\n<details>');
    expect(md).toContain('## Deviations\n\nNone.');
    expect(md).toContain('- D1: One table\n- D2: No limit');
  });

  it('shows the clarifications as the decisions, and no deviations, when READY.md lacks both', () => {
    const md = overviewOf('specs/001-demo', { 'spec.md': CLARIFIED, 'READY.md': 'STATUS: READY' });
    expect(md).toContain('## Decisions\n\n- Q: a? → A: b');
    expect(md).not.toContain('## Deviations');
  });

  it('adds the deviations made during implementation', () => {
    const md = overviewOf('specs/001-demo', {
      'spec.md': SPEC,
      'implementation-notes.md': '# Notes\n## Deviations\n- T001: x',
    });
    expect(md).toMatch(/## Deviations\n\n<details>.*Made during implementation.*\n\n- T001: x/);
  });

  it('uses the headings the readiness prompt asks for', async () => {
    const workflow = await readFile(
      new URL('../.specify/workflows/spec-to-implement/workflow.yml', import.meta.url),
      'utf8',
    );
    expect(workflow).toContain(`"## ${DECISIONS_HEADING}"`);
    expect(workflow).toContain(`"## ${DEVIATIONS_HEADING}"`);
  });

  it('takes the PR split from the tasks.md slicing section', () => {
    const md = overviewOf('specs/001-demo', { 'spec.md': SPEC, 'tasks.md': TASKS_SLICING });
    expect(md).toContain('## PR split\n\n| PR | Tasks |');
  });

  it('omits the PR split when no source has one', () => {
    expect(overviewOf('specs/001-demo', { 'spec.md': SPEC })).not.toContain('## PR split');
  });
});

describe('buildFeatureStatus', () => {
  it('is null with no checked tasks and no implementation notes', () => {
    expect(buildFeatureStatus({ 'spec.md': SPEC, 'tasks.md': TASKS_SLICING })).toBeNull();
  });

  it('is published once implementation notes exist', () => {
    const md = buildFeatureStatus({ 'implementation-notes.md': '# Notes\n## Deviations\n- x' });
    expect(md).toContain('## Implementation notes\n\n### Deviations');
  });

  it('counts tasks per phase and lists the open ones', () => {
    const md = buildFeatureStatus({
      'tasks.md': '## Phase 1: A\n\n- [X] T001 one\n- [ ] T002 two\n',
    });
    expect(md).toContain('Tasks 1/2 done.');
    expect(md).toContain('| Phase 1: A | 1/2 |');
    expect(md).toContain('Open tasks (1)');
  });
});

describe('buildUiWalkthrough', () => {
  it('groups screenshots by screen and is null without media', () => {
    const md = buildUiWalkthrough(['a--phone.png', 'a--desktop.png', 'b.png', 'a.md'], {});
    expect(md).toContain('## a');
    expect(md).toContain('## b');
    expect(md?.match(/^## /gm)).toHaveLength(2);
    expect(md).toContain('![a phone](./screenshots/a--phone.png)');
    expect(buildUiWalkthrough([], {})).toBeNull();
  });

  it('copies the screen note from the matching markdown file', () => {
    const md = buildUiWalkthrough(['a--phone.png'], { 'a.md': 'Matches the sibling.' });
    expect(md).toContain('Matches the sibling.');
  });
});

describe('relatedPrs', () => {
  it('keeps PRs whose title or branch carries the spec number, plus the current PR, oldest first', () => {
    const all = [
      { ...pr, number: 9, title: 'Fix 062 thing', headRefName: 'x', state: 'MERGED' },
      { ...pr, number: 3, title: 'Unrelated', headRefName: '062-old', state: 'CLOSED' },
      { ...pr, number: 5, title: 'Other 0620', headRefName: 'y', state: 'OPEN' },
    ];
    expect(relatedPrs(all, '062', pr).map((p) => p.number)).toEqual([3, 9, 255]);
  });

  it('keeps the current PR state when the search misses it', () => {
    expect(relatedPrs([], '062', { ...pr, state: 'OPEN' })).toEqual([{ ...pr, state: 'OPEN' }]);
  });
});

const ASSET = 'https://github.com/user-attachments/assets/35362993-3975-4391-ae1a-e1904b3e8724';

describe('main', () => {
  const roots: string[] = [];
  afterAll(async () => {
    await Promise.all(roots.map((r) => rm(r, { recursive: true, force: true })));
  });

  async function fixture(): Promise<string> {
    const root = await mkdtemp(path.join(tmpdir(), 'pr-artifacts-'));
    roots.push(root);
    const dir = path.join(root, 'specs', '063-demo');
    await mkdir(dir, { recursive: true });
    await writeFile(
      path.join(dir, 'spec.md'),
      '# Feature Specification: Demo\n\n## Background\n\nBg.\n',
    );
    return root;
  }

  function fakeDeps(root: string, helpFails = false) {
    const calls: { cmd: string; args: string[]; cwd?: string }[] = [];
    const out: string[] = [];
    const current = {
      number: 255,
      title: 'Demo',
      url: 'https://x/pr/255',
      headRefName: '063-demo',
    };
    const deps: Deps = {
      cwd: root,
      out: (line) => out.push(line),
      run: async (cmd, args, opts) => {
        calls.push({ cmd, args, cwd: opts?.cwd });
        if (cmd === 'git') return { stdout: '063-demo\n' };
        if (args[0] === 'pr' && args[1] === 'view') return { stdout: JSON.stringify(current) };
        if (args[0] === 'pr' && args[1] === 'list') {
          return { stdout: JSON.stringify([{ ...current, state: 'OPEN' }]) };
        }
        if (args[0] === 'repo') return { stdout: JSON.stringify({ nameWithOwner: 'o/r' }) };
        if (args[0] === 'pr-artifact' && args[1] === '--help' && helpFails) {
          throw new Error('unknown command');
        }
        if (args[0] === 'pr-artifact' && args[1] === 'publish') {
          return { stdout: `created\t7\t${args[args.indexOf('--name') + 1]}\tx.md\n` };
        }
        if (args[0] === 'pr-artifact' && args[1] === 'view') {
          return { stdout: `![a phone](${ASSET})\n\n[b.mp4](${ASSET})\n` };
        }
        return { stdout: '' };
      },
    };
    return { deps, calls, out };
  }

  const publishes = (calls: { args: string[]; cwd?: string }[]) =>
    calls.filter((c) => c.args[0] === 'pr-artifact' && c.args[1] === 'publish');

  it('publishes the spec overview from the artifacts folder', async () => {
    const root = await fixture();
    const { deps, calls } = fakeDeps(root);
    expect(await main([], deps)).toBe(0);
    const [publish] = publishes(calls);
    expect(publish.args).toEqual(
      expect.arrayContaining(['--body-file', 'spec-overview.md', '--name', 'Spec overview']),
    );
    expect(publish.args[publish.args.indexOf('--commit') + 1]).toBe('');
    expect(publish.cwd?.endsWith(path.join('specs', '063-demo', '.artifacts'))).toBe(true);
  });

  it('splits screenshots over several walkthroughs, 50 attachments at most', async () => {
    const root = await fixture();
    const shotsDir = path.join(root, 'specs', '063-demo', '.artifacts', 'screenshots');
    await mkdir(shotsDir, { recursive: true });
    const shots = Array.from({ length: 20 }, (_, screen) =>
      ['a', 'b', 'c', 'd'].map((v) => `screen${String(screen).padStart(2, '0')}--${v}.png`),
    ).flat();
    await Promise.all(shots.map((f) => writeFile(path.join(shotsDir, f), '')));
    const { deps, calls } = fakeDeps(root);
    expect(await main([], deps)).toBe(0);

    const parts = publishes(calls).filter((c) => c.args.includes('--attach'));
    expect(parts.map((c) => c.args[c.args.indexOf('--name') + 1])).toEqual([
      'UI walkthrough',
      'UI walkthrough 2',
    ]);
    const all: string[] = [];
    for (const { args, cwd } of parts) {
      const attached = args.filter((_, i) => args[i - 1] === '--attach');
      expect(attached.length).toBeLessThanOrEqual(50);
      const text = await readFile(path.join(cwd!, args[args.indexOf('--body-file') + 1]), 'utf8');
      expect(text.match(/\.\/screenshots\/[^)]+/g)).toEqual(attached);
      all.push(...attached);
    }
    expect(all).toEqual(shots.map((f) => `./screenshots/${f}`));
  });

  it('gives published images a link GitHub does not turn into one that expires', async () => {
    const root = await fixture();
    const shotsDir = path.join(root, 'specs', '063-demo', '.artifacts', 'screenshots');
    await mkdir(shotsDir, { recursive: true });
    await writeFile(path.join(shotsDir, 'a--phone.png'), '');
    const { deps, calls } = fakeDeps(root);
    expect(await main([], deps)).toBe(0);

    const edits = calls.filter((c) => c.args[1] === 'edit').map((c) => c.args);
    expect(edits).toHaveLength(1);
    expect(edits[0].slice(2, 4)).toEqual(['255', '7']);
    const body = await readFile(edits[0][edits[0].indexOf('--body-file') + 1], 'utf8');
    expect(body.trim()).toBe(`![a phone](${ASSET}?v=1)\n\n[b.mp4](${ASSET})`);
  });

  it('returns 2 for an unknown feature folder', async () => {
    const { deps } = fakeDeps(await fixture());
    expect(await main(['--feature', 'specs/999-nope'], deps)).toBe(2);
  });

  it('returns 1 and publishes nothing when gh pr-artifact is missing', async () => {
    const { deps, calls, out } = fakeDeps(await fixture(), true);
    expect(await main([], deps)).toBe(1);
    expect(publishes(calls)).toHaveLength(0);
    expect(out.join('\n')).toContain('gh pr-artifact is missing');
  });

  it('writes the documents but never publishes on --dry-run', async () => {
    const root = await fixture();
    const { deps, calls } = fakeDeps(root);
    expect(await main(['--dry-run'], deps)).toBe(0);
    expect(publishes(calls)).toHaveLength(0);
    await expect(
      readMarkdown(path.join(root, 'specs', '063-demo', '.artifacts')),
    ).resolves.toHaveProperty('spec-overview.md');
  });
});
