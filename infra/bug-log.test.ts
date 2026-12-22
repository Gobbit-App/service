import { existsSync, globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** docs/bugs/README.md: the limits that keep past bugs from filling every session's context. */
const root = `${import.meta.dirname}/..`;
const read = (file: string) => readFileSync(`${root}/${file}`, 'utf8');
const frontmatter = (file: string) => /^---\n([\s\S]*?)\n---\n/.exec(read(file))?.[1] ?? '';
const field = (file: string, name: string) =>
  new RegExp(`^${name}: ([^#\\n]+)`, 'm').exec(frontmatter(file))?.[1]?.trim() ?? '';

const entries = globSync('docs/bugs/log/*.md', { cwd: root });
const rules = globSync('.claude/rules/lessons-*.md', { cwd: root });
const tiers = ['unit', 'int', 'e2e:smoke', 'e2e:full', 'screenshot', 'review'];

describe('bug log', () => {
  it.each(entries)('%s is complete and short', (file) => {
    expect(field(file, 'date')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(['ui', 'ux', 'logic']).toContain(field(file, 'kind'));
    expect(field(file, 'class')).toMatch(/^[a-z0-9-]+$/);
    expect(field(file, 'areas')).not.toBe('');
    expect(tiers).toContain(field(file, 'caught_by'));
    const guard = field(file, 'guard');
    expect(guard).not.toBe('');
    if (!guard.startsWith('none: '))
      for (const path of guard.split(', ')) expect(existsSync(`${root}/${path}`), path).toBe(true);
    expect(read(file).trimEnd().split('\n').length).toBeLessThanOrEqual(40);
  });

  it.each(rules)('%s is scoped and small', (file) => {
    const globs = [...frontmatter(file).matchAll(/^ {2}- "(.+)"$/gm)].map((m) => m[1]!);
    expect(globs).not.toEqual([]);
    for (const glob of globs)
      expect(globSync(glob, { cwd: root, exclude: ['**/node_modules/**'] }), glob).not.toEqual([]);
    expect(read(file).length).toBeLessThanOrEqual(2000);
    expect(read(file).match(/^- /gm)?.length ?? 0).toBeLessThanOrEqual(8);
  });

  it('every repeated class has a lesson', () => {
    const classes = entries.map((file) => field(file, 'class'));
    const lessons = rules.map(read).join('\n');
    const missing = classes.filter(
      (name, i) => classes.indexOf(name) !== i && !lessons.includes(`[${name}]`),
    );
    expect(missing).toEqual([]);
  });
});
