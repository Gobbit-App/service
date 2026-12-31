import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DeckDetail } from '@gobbit/shared';
import { backTarget } from '../app/back-target';
import { setDeckHost } from '../app/host';
import { makeDeck } from '../test/fixtures';
import { renderWithClient } from '../test/render';

vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
const { DeckHeader } = await import('./DeckHeader');

const deck: DeckDetail = {
  ...makeDeck({ id: 'd1', slug: 'family', name: 'Family', kind: 'communal' }),
  welcome: null,
  ownDeckNote: null,
};

describe('DeckHeader on a deck host: the deck is the whole site', () => {
  afterEach(() => setDeckHost(null));

  it('has no deck switcher, no deck kind and no way up to a deck list', () => {
    setDeckHost({
      deckId: 'd1',
      slug: 'family',
      name: 'Family',
      language: 'en',
      mainUrl: 'https://main.example',
    });
    const { container } = renderWithClient(
      <DeckHeader deck={deck} back={backTarget({ kind: 'deck' })} list={null} />,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Family' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Switch deck' })).toBeNull();
    expect(screen.queryByText('Communal')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Back' })).toBeNull();
    expect(container.querySelector('.deck-crumbs__mark')).toBeNull();
  });
});
