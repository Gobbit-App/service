import { describe, expect, it } from 'vitest';
import { makeCategory } from '../test/fixtures';
import { deckViews, viewLabel } from './deck-views';

const categories = [
  makeCategory({ name: 'Science', slug: 'science', position: 2, isDefault: false }),
  makeCategory({ name: 'General', slug: 'general', position: 0, isDefault: true }),
  makeCategory({ name: 'History', slug: 'history', position: 1, isDefault: false }),
];

describe('deckViews', () => {
  it('lists All, Favorites, then the categories in chip order', () => {
    expect(
      deckViews(categories, { showArchived: false, showLinks: false, showToCheck: false }),
    ).toEqual([
      { kind: 'all' },
      { kind: 'favorites' },
      { kind: 'category', slug: 'general' },
      { kind: 'category', slug: 'history' },
      { kind: 'category', slug: 'science' },
    ]);
  });

  it('adds Archived and Links to check last, only when allowed', () => {
    const views = deckViews([], { showArchived: true, showLinks: true, showToCheck: false });
    expect(views.map((v) => v.kind)).toEqual(['all', 'favorites', 'archived', 'links']);
    expect(
      deckViews([], { showArchived: false, showLinks: true, showToCheck: false }).map(
        (v) => v.kind,
      ),
    ).toEqual(['all', 'favorites', 'links']);
  });
});

describe('Cards to check (069)', () => {
  const options = { showArchived: false, showLinks: true };

  it('follows Links to check, only when allowed', () => {
    const kinds = (showToCheck: boolean) =>
      deckViews([], { ...options, showToCheck }).map((v) => v.kind);
    expect(kinds(true)).toEqual(['all', 'favorites', 'links', 'to-check']);
    expect(kinds(false)).toEqual(['all', 'favorites', 'links']);
  });

  it('has a plain label with no number', () => {
    expect(viewLabel({ kind: 'to-check' }, [])).toBe('Cards to check');
  });
});

describe('viewLabel', () => {
  it('names the fixed views', () => {
    expect(viewLabel({ kind: 'all' }, [])).toBe('All');
    expect(viewLabel({ kind: 'favorites' }, [])).toBe('Favorites');
    expect(viewLabel({ kind: 'archived' }, [])).toBe('Archived');
    expect(viewLabel({ kind: 'links' }, [])).toBe('Links to check');
  });

  it('uses the category name, or its slug while categories load', () => {
    expect(viewLabel({ kind: 'category', slug: 'history' }, categories)).toBe('History');
    expect(viewLabel({ kind: 'category', slug: 'recipes' }, [])).toBe('recipes');
  });
});
