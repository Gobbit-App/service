import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { matches } = vi.hoisted(() => ({ matches: [] as { routeId: string }[] }));
vi.mock('@tanstack/react-router', () => ({
  useRouterState: ({ select }: { select: (s: unknown) => unknown }) => select({ matches }),
}));
vi.mock('./reader-language', () => ({ useReaderLanguage: () => 'he' }));
const { READER_ROUTES, ENGLISH_ROUTES, useFrameLanguage } = await import('./reader-frame');

const READER = [
  '/',
  '/d/$slug',
  '/d/$slug/',
  '/d/$slug/browse',
  '/d/$slug/c/$category',
  '/d/$slug/favorites',
  '/d/$slug/upcoming',
  '/d/$slug/to-check',
  '/d/$slug/archived',
  '/d/$slug/search',
  '/i/$itemId',
  '/notifications',
  '/saved',
  '/settings',
  '/settings_/profile',
  '/settings_/delete',
  '/settings_/second-step',
];
const ENGLISH = [
  '/d/$slug/new',
  '/i/$itemId_/edit',
  '/share',
  '/d/$slug/shares',
  '/d/$slug/review',
  '/d/$slug/import',
  '/d/$slug/links',
  '/d/$slug/log',
  '/d/$slug/settings',
  '/admin/waitlist',
  '/admin/decks',
  '/admin/domains',
  '/admin/second-step',
  '/account/reopen',
  '/set-password',
  '/second-step',
  '/sign-in',
  '/auth/error',
  '/join',
];

const frameFor = (...ids: string[]) => {
  matches.splice(
    0,
    matches.length,
    { routeId: '__root__' },
    ...ids.map((routeId) => ({ routeId })),
  );
  return renderHook(() => useFrameLanguage()).result.current;
};

describe('reader frame route lists (D588)', () => {
  it('hold exactly the contract ids', () => {
    expect([...READER_ROUTES].sort()).toEqual([...READER].sort());
    expect([...ENGLISH_ROUTES].sort()).toEqual([...ENGLISH].sort());
  });

  it('classify every generated route id in exactly one list', () => {
    const tree = readFileSync(join(import.meta.dirname, '../routeTree.gen.ts'), 'utf8');
    const block = tree.split('export interface FileRoutesById')[1]!.split('\n}')[0]!;
    const ids = [...block.matchAll(/^\s*'([^']+)':/gm)].map((m) => m[1]!);
    expect(ids.length).toBeGreaterThan(20);
    const all = [...READER_ROUTES, ...ENGLISH_ROUTES];
    expect(new Set(all).size).toBe(all.length);
    expect(ids.filter((id) => !all.includes(id))).toEqual([]);
  });
});

describe('useFrameLanguage', () => {
  beforeEach(() => frameFor());

  it.each(['/d/$slug/', '/d/$slug/browse', '/i/$itemId', '/settings_/profile'])(
    'follows the reader language on %s',
    (id) => expect(frameFor('/d/$slug', id)).toBe('he'),
  );

  it.each(['/d/$slug/new', '/i/$itemId_/edit', '/d/$slug/review', '/sign-in'])(
    'is English on %s',
    (id) => expect(frameFor(id)).toBe('en'),
  );

  it('follows the reader language when nothing matches (not found)', () => {
    expect(frameFor()).toBe('he');
    expect(frameFor('/nope')).toBe('he');
  });
});
