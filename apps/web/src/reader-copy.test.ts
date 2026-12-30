import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * D590 / FR-014: reader surfaces take their words from `*-copy.ts` modules keyed by language, so
 * English literals in them are debt. Baselines are today's counts: lower them as surfaces move to
 * copy, never raise; they end at 0.
 */
const root = `${import.meta.dirname}/`;
const BASELINE: Record<string, number> = {
  app: 0,
  ui: 2,
  lib: 1,
  api: 6,
  browse: 3,
  cards: 6,
  items: 1,
  'event-cards': 1,
  reminders: 0,
  surveys: 0,
  search: 0,
  notifications: 0,
  decks: 0,
  'deck-header': 0,
  settings: 68,
  profile: 21,
  saved: 0,
  // The routes whose id is in the Reader list of contracts/reader-frame.md.
  routes: 2,
};
const READER_ROUTES = new Set([
  'index',
  'd.$slug',
  'd.$slug.index',
  'd.$slug.browse',
  'd.$slug.c.$category',
  'd.$slug.favorites',
  'd.$slug.upcoming',
  'd.$slug.to-check',
  'd.$slug.archived',
  'd.$slug.search',
  'i.$itemId',
  'notifications',
  'saved',
  'settings',
  'settings_.profile',
]);

const stripComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');

function offenders(file: string): string[] {
  const text = stripComments(readFileSync(root + file, 'utf8'));
  const found: string[] = [];
  if (file.endsWith('.tsx')) {
    for (const m of text.matchAll(/>([^<>{}=;()]*[A-Za-z][^<>{}=;()]*)</g)) {
      if (m[1]!.trim()) found.push(m[1]!.trim());
    }
    for (const m of text.matchAll(
      /\b(?:aria-label|label|placeholder|title|alt)="([^"]*[A-Za-z][^"]*)"/g,
    )) {
      found.push(m[1]!);
    }
  } else {
    for (const m of text.matchAll(/(['"`])([^'"`\\\n]*)\1/g)) {
      if (/[A-Za-z]/.test(m[2]!) && m[2]!.includes(' ')) found.push(m[2]!);
    }
  }
  return found;
}

// icon-paths.ts is SVG path data, not words.
const isSource = (f: string) => !/(\.test\.tsx?|\.d\.ts|-copy\.ts|icon-paths\.ts)$/.test(f);

function count(folder: string): number {
  const files =
    folder === 'routes'
      ? globSync('routes/*.{ts,tsx}', { cwd: root }).filter((f) =>
          READER_ROUTES.has(f.slice('routes/'.length).replace(/\.tsx?$/, '')),
        )
      : globSync(`${folder}/**/*.{ts,tsx}`, { cwd: root });
  return files.filter(isSource).reduce((n, f) => n + offenders(f).length, 0);
}

describe('reader copy ratchet (D590)', () => {
  for (const [folder, baseline] of Object.entries(BASELINE)) {
    it(`${folder}: English literals do not rise`, () => {
      expect(count(folder)).toBeLessThanOrEqual(baseline);
    });
  }
});
