import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Deck } from '@gobbit/shared';
import { makeDeck } from '../test/fixtures';
import { renderWithClient } from '../test/render';

vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
const { respond, requests } = await import('../test/api-mock');
const { DeckSection } = await import('./DeckSection');

const SWITCH = 'Show surveys to visitors';

function setup(deck: Partial<Deck> = {}, online = true) {
  respond.mockImplementation(async (request) => {
    if (request === 'PATCH /decks/{id}') return makeDeck(deck);
    throw new Error(`unexpected ${request}`);
  });
  return renderWithClient(<DeckSection deck={makeDeck(deck)} categories={[]} online={online} />);
}

describe('SurveysPublicSwitch (US5)', () => {
  beforeEach(() => {
    respond.mockReset();
    requests.mockClear();
  });

  it('lets an owner of a communal deck turn it on', async () => {
    setup({ kind: 'communal', surveysPublic: false });
    const toggle = screen.getByRole('switch', { name: SWITCH });
    expect(toggle).not.toBeChecked();
    expect(toggle).toHaveAccessibleDescription(/chooses whether visitors see it/);
    fireEvent.click(toggle);
    await waitFor(() =>
      expect(requests.mock.calls.map(([, init]) => (init as { body: unknown }).body)).toEqual([
        { surveysPublic: true },
      ]),
    );
  });

  it('is absent on non-communal decks', () => {
    setup({ kind: 'shared' });
    expect(screen.queryByRole('switch', { name: SWITCH })).toBeNull();
  });

  it('is disabled for non-owners', () => {
    setup({ kind: 'communal', role: 'maintainer', surveysPublic: true });
    const toggle = screen.getByRole('switch', { name: SWITCH });
    expect(toggle).toBeChecked();
    expect(toggle).toBeDisabled();
  });

  it('is disabled offline', () => {
    setup({ kind: 'communal' }, false);
    expect(screen.getByRole('switch', { name: SWITCH })).toBeDisabled();
  });
});
