// Component under test (SecondStepNote.tsx, T040): <SecondStepNote deck={DeckDetail} />.
// deck.heldRole decides whether it shows; deck.language gives the copy and lang/dir.
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { DeckDetail } from '@gobbit/shared';
import { setDeckHost } from '../app/host';
import { makeDeck } from '../test/fixtures';
import { renderWithClient } from '../test/render';
import { SecondStepNote } from './SecondStepNote';
import { SECOND_STEP_NOTE_COPY } from './second-step-note-copy';

const makeDetail = (overrides: Partial<DeckDetail> = {}): DeckDetail =>
  ({
    ...makeDeck({ id: 'd1', slug: 'family', name: 'Family', role: 'editor' }),
    welcome: null,
    ownDeckNote: null,
    ...overrides,
  }) as DeckDetail;

const setup = (overrides: Partial<DeckDetail> = {}) =>
  renderWithClient(<SecondStepNote deck={makeDetail(overrides)} />);

afterEach(() => setDeckHost(null));

describe('SecondStepNote (072)', () => {
  it('shows nothing when the role is not lowered', () => {
    const { container } = setup();
    expect(container).toBeEmptyDOMElement();
  });

  it.each(['owner', 'maintainer'] as const)(
    'tells a lowered %s, with a link to the setup and no way to dismiss it',
    (heldRole) => {
      setup({ heldRole });
      expect(
        screen.getByText('Deck tools are off until you set up a second step.'),
      ).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Set up' })).toHaveAttribute(
        'href',
        '/settings/second-step',
      );
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    },
  );

  it('links to the main address on a deck domain', () => {
    setDeckHost({
      deckId: 'd1',
      slug: 'family',
      name: 'Family',
      language: 'en',
      mainUrl: 'https://m.example',
    });
    setup({ heldRole: 'owner' });
    expect(screen.getByRole('link', { name: 'Set up' })).toHaveAttribute(
      'href',
      'https://m.example/settings/second-step',
    );
  });

  it('reads Hebrew, right to left, in a Hebrew deck', () => {
    const { container } = setup({ heldRole: 'owner', language: 'he' });
    const copy = SECOND_STEP_NOTE_COPY.he;
    expect(copy.message).toMatch(/[א-ת]/);
    expect(screen.getByText(copy.message)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: copy.setUp })).toBeInTheDocument();
    expect(container.querySelector('[lang="he"][dir="rtl"]')).not.toBeNull();
  });
});
