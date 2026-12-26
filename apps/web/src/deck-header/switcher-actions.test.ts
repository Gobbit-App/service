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
    const actions = deckSwitchActions(decks, 'me');
    expect(actions.map((a) => [a.label, a.href, a.checked])).toEqual([
      ['Family', '/d/family', false],
      ['Niran', '/d/me', true],
      ['All decks', '/?all=true', undefined],
    ]);
  });

  it('still offers All decks before the deck list loads', () => {
    expect(deckSwitchActions([], 'me').map((a) => a.key)).toEqual(['all-decks']);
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
    const post = vi.spyOn(api, 'POST').mockResolvedValue({
      data: { url: 'https://cards.example.org/auth/x' },
      response: { ok: true },
    } as never);
    const assign = vi.fn();
    vi.stubGlobal('location', { assign });
    const family = deckSwitchActions(decks, 'me')[0]!;
    expect(family.href).toBeUndefined();
    family.onSelect!();
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('https://cards.example.org/auth/x'));
    expect(post.mock.calls[0]![0]).toBe('/decks/{id}/handoff');
    vi.unstubAllGlobals();
  });

  it('lists only this deck on a deck host', () => {
    setDeckHost({
      deckId: 'd1',
      slug: 'family',
      name: 'Family',
      language: 'en',
      mainUrl: 'https://gobbit.app',
    });
    expect(deckSwitchActions(decks, 'family').map((a) => [a.label, a.href])).toEqual([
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
    const actions = categorySwitchActions('family', categories, null, {
      showArchived: false,
      showLinks: false,
      showToCheck: false,
    });
    expect(actions.some((a) => a.checked)).toBe(false);
  });
});
