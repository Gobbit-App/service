import { afterEach, describe, expect, it, vi } from 'vitest';
import { setDeckHost } from '../app/host';
import { makeCategory, makeDeck } from '../test/fixtures';
import { api } from '../api/client';
import { categorySwitchActions, deckSwitchActions } from './switcher-actions';

describe('deckSwitchActions', () => {
  const decks = [
    makeDeck({ id: 'd1', slug: 'family', name: 'Family' }),
    makeDeck({ id: 'd2', slug: 'me', name: 'Niran' }),
  ];

  it('lists every deck, checks the current one, and ends with All decks', () => {
    const actions = deckSwitchActions(decks, 'me', 'en');
    expect(actions.map((a) => [a.label, a.href, a.checked])).toEqual([
      ['Family', '/d/family', false],
      ['Niran', '/d/me', true],
      ['All decks', '/?all=true', undefined],
    ]);
  });

  it('still offers All decks before the deck list loads', () => {
    expect(deckSwitchActions([], 'me', 'en').map((a) => a.key)).toEqual(['all-decks']);
  });
});

describe('deckSwitchActions with custom domains (062)', () => {
  const domain = {
    hostname: 'cards.example.org',
    status: 'active',
    url: 'https://cards.example.org',
  };
  const decks = [
    makeDeck({ id: 'd1', slug: 'family', name: 'Family', domain } as never),
    makeDeck({ id: 'd2', slug: 'me', name: 'Niran' }),
  ];
  afterEach(() => {
    setDeckHost(null);
    vi.restoreAllMocks();
  });

  it('opens a deck with a domain through the hand-off', async () => {
    // jsdom only follows hash navigations, and `location.assign` cannot be replaced.
    const url = new URL('#handed-off', window.location.href).href;
    const post = vi.spyOn(api, 'POST').mockResolvedValue({
      data: { url },
      response: { ok: true },
    } as never);
    const family = deckSwitchActions(decks, 'me', 'en')[0]!;
    expect(family.href).toBeUndefined();
    family.onSelect!();
    await vi.waitFor(() => expect(window.location.href).toBe(url));
    expect(post.mock.calls[0]![0]).toBe('/decks/{id}/handoff');
    window.location.hash = '';
  });

  it('lists only this deck on a deck host', () => {
    setDeckHost({
      deckId: 'd1',
      slug: 'family',
      name: 'Family',
      language: 'en',
      mainUrl: 'https://gobbit.app',
    });
    expect(deckSwitchActions(decks, 'family', 'en').map((a) => [a.label, a.href])).toEqual([
      ['Family', '/d/family'],
    ]);
  });
});

describe('categorySwitchActions', () => {
  const categories = [
    makeCategory({ name: 'General', slug: 'general', position: 0, isDefault: true }),
    makeCategory({ name: 'Links', slug: 'links-cat', position: 1, isDefault: false }),
  ];

  it('links each view and checks the active one', () => {
    const actions = categorySwitchActions(
      'family',
      categories,
      { kind: 'category', slug: 'links-cat' },
      { showArchived: true, showLinks: false, showToCheck: false },
      'en',
    );
    expect(actions.map((a) => [a.label, a.href, a.checked])).toEqual([
      ['All', '/d/family', false],
      ['Favorites', '/d/family/favorites', false],
      ['General', '/d/family/c/general', false],
      ['Links', '/d/family/c/links-cat', true],
      ['Archived', '/d/family/archived', false],
    ]);
  });

  it('checks nothing on search results', () => {
    const actions = categorySwitchActions(
      'family',
      categories,
      null,
      { showArchived: false, showLinks: false, showToCheck: false },
      'en',
    );
    expect(actions.some((a) => a.checked)).toBe(false);
  });
});
