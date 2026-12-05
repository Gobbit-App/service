// Props chosen for T029: none. `<PersonalDeckEmpty />` always points at `/d/me/new` and renders NewDeckForm in place.
import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithClient } from '../test/render';

vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
const { respond } = await import('../test/api-mock');
const { PersonalDeckEmpty } = await import('./PersonalDeckEmpty');

describe('PersonalDeckEmpty (D543)', () => {
  beforeEach(() => respond.mockReset());

  it('explains the own deck', () => {
    renderWithClient(<PersonalDeckEmpty />);
    expect(screen.getByRole('heading', { name: 'Your own deck' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Only you see the cards you keep here. Save notes, links and lists for yourself, or start a deck to share with others.',
      ),
    ).toBeInTheDocument();
  });

  it('links Add a card to the editor of the own deck', () => {
    renderWithClient(<PersonalDeckEmpty />);
    expect(screen.getByRole('link', { name: 'Add a card' })).toHaveAttribute('href', '/d/me/new');
  });

  it('swaps the actions for the new-deck form and cancel brings them back', () => {
    renderWithClient(<PersonalDeckEmpty />);
    fireEvent.click(screen.getByRole('button', { name: 'Start a deck to share' }));

    expect(screen.getByLabelText('Deck name')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Add a card' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start a deck to share' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Deck name')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add a card' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start a deck to share' })).toBeInTheDocument();
  });
});
