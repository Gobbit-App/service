// Publishes spec documents to a PR's Artifacts tab (`pnpm pr:artifacts`); needs the gh pr-artifact extension.
import { execFile } from 'node:child_process';
import { access, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

export interface Deps {
  run: (cmd: string, args: string[], opts?: { cwd?: string }) => Promise<{ stdout: string }>;
  out: (line: string) => void;
  cwd: string;
}

export interface PrInfo {
  number: number;
  title: string;
  url: string;
  headRefName: string;
  state?: string;
}

export interface RelatedPr extends PrInfo {
  state: string;
}

/** Markdown files of a folder by name; a missing file is absent from the map. */
export type SpecFiles = Partial<Record<string, string>>;

const USAGE = 'usage: pr-artifacts [--feature specs/NNN-name] [--pr <number>] [--dry-run]';
const MEDIA_RE = /\.(png|jpe?g|webp|gif|mp4|mov)$/i;
const VIDEO_RE = /\.(mp4|mov)$/i;
// `gh pr-artifact publish` takes at most this many `--attach` per command.
const MAX_ATTACH = 50;
// GitHub swaps a bare attachment link for a signed one that expires in 5 minutes; a query prevents that.
const ATTACHED_IMAGE_RE =
  /(!\[[^\]]*\]\(https:\/\/github\.com\/user-attachments\/assets\/[\w-]+)\)/g;
const TASK_RE = /^- \[([ xX])\] T\d+/;
/** READY.md headings the overview opens with; the readiness prompt in workflow.yml asks for them. */
export const DECISIONS_HEADING = 'Decisions to check';
export const DEVIATIONS_HEADING = 'Deviations';
const SPEC_LINKS = [
  'spec.md',
  'plan.md',
  'tasks.md',
  'research.md',
  'data-model.md',
  'quickstart.md',
  'READY.md',
  'implementation-notes.md',
];

interface Heading {
  level: number;
  text: string;
  line: number;
}

function headings(lines: string[]): Heading[] {
  const found: Heading[] = [];
  let inFence = false;
  lines.forEach((text, line) => {
    if (/^\s*(```|~~~)/.test(text)) inFence = !inFence;
    const m = inFence ? null : /^(#{1,6})\s+(.*\S)\s*$/.exec(text);
    if (m) found.push({ level: m[1].length, text: m[2], line });
  });
  return found;
}

/** Headings at level 1-2 move down one level so copied text sits under our own `##`. */
export function demote(md: string): string {
  let inFence = false;
  return md
    .split('\n')
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
      return !inFence && /^#{1,2}\s/.test(line) ? `#${line}` : line;
    })
    .join('\n');
}

/** The heading line through the next heading of the same or higher level. */
export function section(md: string, match: RegExp): string | undefined {
  const lines = md.split('\n');
  const hs = headings(lines);
  const i = hs.findIndex((h) => match.test(h.text));
  if (i < 0) return undefined;
  const start = hs[i];
  const end = hs.slice(i + 1).find((h) => h.level <= start.level);
  return lines
    .slice(start.line, end?.line ?? lines.length)
    .join('\n')
    .trim();
}

/** The section's text without its heading line, ready to paste under a new heading. */
export function body(md: string, match: RegExp): string | undefined {
  const text = section(md, match);
  if (text === undefined) return undefined;
  return demote(text.split('\n').slice(1).join('\n').trim());
}

function sec(heading: string, text: string | undefined): string | undefined {
  return text ? `## ${heading}\n\n${text}` : undefined;
}

function cell(text: string): string {
  return text.replace(/\|/g, '\\|');
}

function taskLines(tasks: string): string[] {
  return tasks.split('\n').filter((line) => TASK_RE.test(line));
}

function isDone(line: string): boolean {
  return !/^- \[ \]/.test(line);
}

/** Each user story's title and opening paragraphs, without its priority reason, tests and scenarios. */
function stories(spec: string): string | undefined {
  const lines = spec.split('\n');
  const found = headings(lines).flatMap((h, i, all) => {
    const m = /^User Story \d+\s+[-—]\s+(.+?)\s*\(Priority:\s*(P\d+)\)/.exec(h.text);
    if (!m) return [];
    const text = lines.slice(h.line + 1, all[i + 1]?.line).join('\n');
    const intro = text.split(/^(?:\*\*(?:Why this priority|Independent Test|Acceptance)|---)/m)[0];
    return [`### ${m[1]} (${m[2]})\n\n${intro.trim()}`.trim()];
  });
  return found.join('\n\n') || undefined;
}

function decisionTitles(research: string): string | undefined {
  const found = [...research.matchAll(/^## (D\d+)\s*[:—–-]\s*(.+)$/gm)];
  return found.map((m) => `- ${m[1]}: ${m[2]}`).join('\n') || undefined;
}

function fold(summary: string, text: string | undefined): string | undefined {
  return text ? `<details><summary>${summary}</summary>\n\n${text}\n\n</details>` : undefined;
}

function join(...parts: (string | undefined)[]): string | undefined {
  return parts.filter(Boolean).join('\n\n') || undefined;
}

function prLink(pr: PrInfo): string {
  return pr.url ? `[#${pr.number} ${pr.title}](${pr.url})` : `#${pr.number} ${pr.title}`;
}

function prTable(related: RelatedPr[], current: PrInfo): string {
  const rows = related.map((p) => {
    const num = p.url ? `[#${p.number}](${p.url})` : `#${p.number}`;
    const mark = p.number === current.number ? ' **this PR**' : '';
    return `| ${num}${mark} | ${cell(p.title)} | ${p.state} |`;
  });
  return ['| PR | Title | State |', '|----|-------|-------|', ...rows].join('\n');
}

/** Every PR whose title or branch carries the spec number, plus the current one, oldest first. */
export function relatedPrs(all: RelatedPr[], nnn: string, current: PrInfo): RelatedPr[] {
  const title = new RegExp(`\\b${nnn}\\b`);
  const branch = new RegExp(`(^|/)${nnn}-`);
  const kept = all.filter(
    (p) => p.number === current.number || title.test(p.title) || branch.test(p.headRefName),
  );
  if (!kept.some((p) => p.number === current.number))
    kept.push({ ...current, state: current.state ?? '—' });
  return kept.sort((a, b) => a.number - b.number);
}

export interface OverviewInput {
  specDir: string;
  files: SpecFiles;
  pr: PrInfo;
  related: RelatedPr[];
  blobBase: string;
}

/** Written for a product manager: decisions and deviations, then why, what and how, delivery last. */
export function buildSpecOverview({
  specDir,
  files,
  pr,
  related,
  blobBase,
}: OverviewInput): string {
  const spec = files['spec.md'] ?? '';
  const plan = files['plan.md'] ?? '';
  const tasks = files['tasks.md'] ?? '';
  const ready = files['READY.md'] ?? '';
  const notes = files['implementation-notes.md'] ?? '';
  const title = /^#\s+(?:Feature Specification:\s*)?(.+)$/m.exec(spec)?.[1].trim() ?? specDir;
  const name = path.basename(specDir);

  const lines = taskLines(tasks);
  const done = lines.filter(isDone).length;
  const facts = [
    `\`specs/${name}\``,
    files['READY.md']?.split('\n')[0].trim(),
    lines.length ? `Tasks ${done}/${lines.length} done` : undefined,
  ];
  const e2e = /^\*\*E2E tier\*\*:\s*(.*)$/m.exec(plan)?.[1].trim();
  const links = SPEC_LINKS.filter((f) => files[f] !== undefined).map(
    (f) => `- [${f}](${blobBase}/${f})`,
  );

  const toCheck = body(ready, new RegExp(`^${DECISIONS_HEADING}$`));
  const clarified = body(spec, /^Clarifications$/);
  const deviations = new RegExp(`^${DEVIATIONS_HEADING}$`);
  const technical = decisionTitles(files['research.md'] ?? '');

  const parts = [
    `# ${title}`,
    facts.filter((f) => f).join(' · '),
    sec(
      'Decisions',
      toCheck ? join(toCheck, fold('All product decisions, with reasons', clarified)) : clarified,
    ),
    // Older specs recorded no deviations section, which does not mean there were none.
    sec(
      'Deviations',
      join(body(ready, deviations), fold('Made during implementation', body(notes, deviations))),
    ),
    sec('Open questions', body(spec, /^Open Questions/)),
    sec('Why', body(spec, /^Background$/)),
    sec('What it includes', join(stories(spec), fold('Edge cases', body(spec, /^Edge Cases/)))),
    sec('How we know it works', body(spec, /^Success Criteria/)),
    sec(
      'How it works',
      join(
        body(plan, /^Summary$/),
        technical &&
          `**Technical decisions** ([reasons](${blobBase}/research.md)):\n\n${technical}`,
        fold('Assumptions', body(spec, /^Assumptions/)),
      ),
    ),
    sec('Left out of the plan', body(plan, /^Pruned/)),
    sec('PR split', body(plan, /^PR split/) ?? body(tasks, /^PR slicing/)),
    related.length > 1
      ? sec('All PRs for this spec', prTable(related, pr))
      : sec('This PR', prLink(pr)),
    e2e ? `**E2E tier**: ${e2e}` : undefined,
    sec('Read the full spec', links.join('\n')),
  ];
  return parts.filter((p): p is string => Boolean(p)).join('\n\n');
}

export function buildFeatureStatus(files: SpecFiles): string | null {
  const tasks = files['tasks.md'] ?? '';
  const notes = files['implementation-notes.md'];
  const lines = taskLines(tasks);
  const done = lines.filter(isDone).length;
  if (done === 0 && notes === undefined) return null;

  const phases: { name: string; done: number; total: number }[] = [];
  for (const line of tasks.split('\n')) {
    const heading = /^## (Phase .+)$/.exec(line);
    const current = phases.at(-1);
    if (heading) phases.push({ name: heading[1], done: 0, total: 0 });
    else if (TASK_RE.test(line) && current) {
      current.total += 1;
      if (isDone(line)) current.done += 1;
    }
  }

  const parts = ['# Feature status'];
  if (lines.length) parts.push(`Tasks ${done}/${lines.length} done.`);
  if (phases.length) {
    const rows = phases.map((p) => `| ${cell(p.name)} | ${p.done}/${p.total} |`);
    parts.push(['| Phase | Done |', '|-------|------|', ...rows].join('\n'));
  }
  const open = lines
    .filter((l) => !isDone(l))
    .map((l) => (l.length > 160 ? `${l.slice(0, 160)}…` : l));
  if (open.length) {
    parts.push(
      `<details><summary>Open tasks (${open.length})</summary>\n\n${open.join('\n')}\n\n</details>`,
    );
  }
  if (notes !== undefined) {
    const text = demote(notes.replace(/^#\s[^\n]*\n?/, '').trim());
    parts.push(`## Implementation notes\n\n${text}`);
  }
  return parts.join('\n\n');
}

function splitName(file: string): { screen: string; variant: string } {
  const stem = file.replace(/\.[^.]+$/, '');
  const cut = stem.indexOf('--');
  return cut < 0
    ? { screen: stem, variant: '' }
    : { screen: stem.slice(0, cut), variant: stem.slice(cut + 2) };
}

/** Screenshot names in groups one publish can attach, a screen's variants kept together. */
export function splitMedia(files: string[]): string[][] {
  const screens = new Map<string, string[]>();
  for (const file of files.filter((f) => MEDIA_RE.test(f)).sort()) {
    const { screen } = splitName(file);
    screens.set(screen, [...(screens.get(screen) ?? []), file]);
  }
  const parts: string[][] = [];
  for (const group of screens.values()) {
    for (let i = 0; i < group.length; i += MAX_ATTACH) {
      const slice = group.slice(i, i + MAX_ATTACH);
      const last = parts.at(-1);
      if (last && last.length + slice.length <= MAX_ATTACH) last.push(...slice);
      else parts.push(slice);
    }
  }
  return parts;
}

/** `files` are the screenshot folder's names; `notes` maps `<screen>.md` to its text. */
export function buildUiWalkthrough(files: string[], notes: SpecFiles): string | null {
  const media = files.filter((f) => MEDIA_RE.test(f)).sort();
  if (media.length === 0) return null;

  const screens = new Map<string, string[]>();
  for (const file of media) {
    const { screen } = splitName(file);
    screens.set(screen, [...(screens.get(screen) ?? []), file]);
  }

  const parts = ['# UI walkthrough', 'Screens are from a throwaway local stack with test data.'];
  for (const screen of [...screens.keys()].sort()) {
    parts.push(`## ${screen}`);
    const note = notes[`${screen}.md`];
    if (note) parts.push(demote(note.trim()));
    for (const file of screens.get(screen) ?? []) {
      const { variant } = splitName(file);
      const alt = variant ? `${screen} ${variant}` : screen;
      const shown = VIDEO_RE.test(file)
        ? `[${file}](./screenshots/${file})`
        : `![${alt}](./screenshots/${file})`;
      parts.push(variant ? `**${variant}**\n\n${shown}` : shown);
    }
  }
  return parts.join('\n\n');
}

export function parseArgs(
  argv: string[],
): { feature?: string; pr?: string; dryRun: boolean } | null {
  const args: { feature?: string; pr?: string; dryRun: boolean } = { dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--dry-run') args.dryRun = true;
    else if (flag === '--feature' || flag === '--pr') {
      const value = argv[++i];
      if (!value || value.startsWith('--')) return null;
      if (flag === '--feature') args.feature = value;
      else args.pr = value;
    } else return null;
  }
  if (args.pr !== undefined && !/^\d+$/.test(args.pr)) return null;
  return args;
}

async function exists(file: string): Promise<boolean> {
  return access(file).then(
    () => true,
    () => false,
  );
}

/** Markdown files of a folder, by name. */
export async function readMarkdown(dir: string): Promise<SpecFiles> {
  const names = (await readdir(dir).catch(() => [] as string[])).filter((n) => n.endsWith('.md'));
  return Object.fromEntries(
    await Promise.all(names.map(async (n) => [n, await readFile(path.join(dir, n), 'utf8')])),
  );
}

async function resolveFeatureDir(
  feature: string | undefined,
  branch: string,
  deps: Deps,
): Promise<string | undefined> {
  if (feature) return path.resolve(deps.cwd, feature);
  const nnn = /(?:^|\/)(\d{3})-/.exec(branch)?.[1];
  if (nnn) {
    const dirs = await readdir(path.join(deps.cwd, 'specs')).catch(() => [] as string[]);
    const match = dirs.find((d) => d.startsWith(`${nnn}-`));
    if (match) return path.join(deps.cwd, 'specs', match);
  }
  const json = await readFile(path.join(deps.cwd, '.specify/feature.json'), 'utf8').catch(
    () => undefined,
  );
  const dir = json && (JSON.parse(json) as { feature_directory?: string }).feature_directory;
  return dir ? path.resolve(deps.cwd, dir) : undefined;
}

async function currentPr(number: string | undefined, deps: Deps): Promise<PrInfo | undefined> {
  const args = [
    'pr',
    'view',
    ...(number ? [number] : []),
    '--json',
    'number,title,url,headRefName,state',
  ];
  try {
    return JSON.parse((await deps.run('gh', args, { cwd: deps.cwd })).stdout) as PrInfo;
  } catch {
    return undefined;
  }
}

interface Doc {
  file: string;
  name: string;
  text: string;
  attach: string[];
}

export async function main(argv: string[], deps: Deps): Promise<number> {
  const args = parseArgs(argv);
  if (!args) {
    deps.out(USAGE);
    return 2;
  }
  try {
    const branch = (
      await deps.run('git', ['branch', '--show-current'], { cwd: deps.cwd })
    ).stdout.trim();
    const featureDir = await resolveFeatureDir(args.feature, branch, deps);
    if (
      !featureDir ||
      !/^\d{3}-/.test(path.basename(featureDir)) ||
      !(await exists(path.join(featureDir, 'spec.md')))
    ) {
      deps.out(`feature folder not found${featureDir ? `: ${featureDir}` : ''}\n${USAGE}`);
      return 2;
    }

    const pr =
      (await currentPr(args.pr, deps)) ??
      (args.dryRun ? { number: 0, title: '(no PR)', url: '', headRefName: branch } : undefined);
    if (!pr) {
      deps.out('no pull request found for this branch; open one first');
      return 1;
    }

    const repo = JSON.parse(
      (await deps.run('gh', ['repo', 'view', '--json', 'nameWithOwner'], { cwd: deps.cwd })).stdout,
    ) as { nameWithOwner: string };
    const listed = JSON.parse(
      (
        await deps.run(
          'gh',
          [
            'pr',
            'list',
            '--state',
            'all',
            '--search',
            nnnOf(featureDir),
            '--limit',
            '50',
            '--json',
            'number,title,state,url,headRefName',
          ],
          { cwd: deps.cwd },
        )
      ).stdout,
    ) as RelatedPr[];

    const specDir = path.relative(deps.cwd, featureDir).split(path.sep).join('/');
    const files = await readMarkdown(featureDir);
    const docs: Doc[] = [
      {
        file: 'spec-overview.md',
        name: 'Spec overview',
        attach: [],
        text: buildSpecOverview({
          specDir,
          files,
          pr,
          related: relatedPrs(listed, nnnOf(featureDir), pr),
          blobBase: `https://github.com/${repo.nameWithOwner}/blob/${pr.headRefName}/${specDir}`,
        }),
      },
    ];
    const status = buildFeatureStatus(files);
    if (status)
      docs.push({ file: 'feature-status.md', name: 'Feature status', text: status, attach: [] });

    const artifactsDir = path.join(featureDir, '.artifacts');
    const shotsDir = path.join(artifactsDir, 'screenshots');
    const shots = await readdir(shotsDir).catch(() => [] as string[]);
    const notes = await readMarkdown(shotsDir);
    // shortcut: a republish with fewer parts leaves the old last part; delete it by hand if that happens.
    splitMedia(shots).forEach((media, i) => {
      docs.push({
        file: i ? `ui-walkthrough-${i + 1}.md` : 'ui-walkthrough.md',
        name: i ? `UI walkthrough ${i + 1}` : 'UI walkthrough',
        text: buildUiWalkthrough(media, notes) as string,
        attach: media,
      });
    });

    await mkdir(artifactsDir, { recursive: true });
    for (const doc of docs) {
      await writeFile(path.join(artifactsDir, doc.file), `${doc.text}\n`);
      deps.out(`wrote ${path.relative(deps.cwd, path.join(artifactsDir, doc.file))}`);
    }
    if (args.dryRun) return 0;

    try {
      await deps.run('gh', ['pr-artifact', '--help']);
    } catch {
      deps.out('gh pr-artifact is missing: gh extension install github/gh-pr-artifact');
      return 1;
    }
    for (const doc of docs) {
      const attach = doc.attach.flatMap((f) => ['--attach', `./screenshots/${f}`]);
      const { stdout } = await deps.run(
        'gh',
        [
          'pr-artifact',
          'publish',
          String(pr.number),
          '--body-file',
          doc.file,
          '--name',
          doc.name,
          // Unassociated: a version tied to the head commit is hidden by the next push.
          '--commit',
          '',
          ...attach,
        ],
        { cwd: artifactsDir },
      );
      if (attach.length > 0) {
        // Prints `created|updated <number> <name> <file>`, tab separated.
        const number = stdout.split('\t')[1];
        const ref = [String(pr.number), number];
        const view = ['pr-artifact', 'view', ...ref, '--json', 'body', '--jq', '.body'];
        const { stdout: body } = await deps.run('gh', view, { cwd: deps.cwd });
        const published = path.join(artifactsDir, `published-${doc.file}`);
        await writeFile(published, body.replace(ATTACHED_IMAGE_RE, '$1?v=1)'));
        await deps.run('gh', ['pr-artifact', 'edit', ...ref, '--body-file', published], {
          cwd: deps.cwd,
        });
      }
      deps.out(`published ${doc.name} to #${pr.number}`);
    }
    return 0;
  } catch (e) {
    deps.out(`pr-artifacts failed: ${(e as Error).message}`);
    return 1;
  }
}

function nnnOf(featureDir: string): string {
  return path.basename(featureDir).slice(0, 3);
}

const execFileAsync = promisify(execFile);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2), {
    run: async (cmd, args, opts) => {
      const { stdout } = await execFileAsync(cmd, args, {
        cwd: opts?.cwd,
        maxBuffer: 10 * 1024 * 1024,
      });
      return { stdout };
    },
    out: (line) => console.log(line),
    cwd: process.cwd(),
  });
}
