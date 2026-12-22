import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import {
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

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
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

describe('buildSpecOverview', () => {
  it('builds the overview for a real folder with PR split and success criteria', async () => {
    const files = await readMarkdown(path.join(repoRoot, 'specs/062-custom-deck-domains'));
    const md = overviewOf('specs/062-custom-deck-domains', files);
    expect(md).toContain('## PR split');
    expect(md).toContain('## Success criteria');
    expect(md).toContain(`[plan.md](${BLOB}/plan.md)`);
  });

  it('takes the PR split from tasks.md for a real folder that has the slicing table there', async () => {
    const files = await readMarkdown(path.join(repoRoot, 'specs/063-communal-suggestions'));
    const md = overviewOf('specs/063-communal-suggestions', files);
    expect(md).toContain('## PR split');
    expect(md).toContain('| PR | Tasks | Ships |');
  });

  it('omits the PR split when no source has one', async () => {
    const files = await readMarkdown(path.join(repoRoot, 'specs/057-full-user-onboarding'));
    expect(overviewOf('specs/057-full-user-onboarding', files)).not.toContain('## PR split');
  });
});

describe('buildFeatureStatus', () => {
  it('is null for a folder with no checked tasks and no implementation notes', async () => {
    const files = await readMarkdown(path.join(repoRoot, 'specs/063-communal-suggestions'));
    expect(buildFeatureStatus(files)).toBeNull();
  });

  it('is published for a real folder with checked tasks', async () => {
    const files = await readMarkdown(path.join(repoRoot, 'specs/062-custom-deck-domains'));
    expect(buildFeatureStatus(files)).toContain('# Feature status');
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
    expect(publish.cwd?.endsWith(path.join('specs', '063-demo', '.artifacts'))).toBe(true);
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
