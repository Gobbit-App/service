import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Deck, Member } from '@gobbit/shared';
import { makeDeck } from '../test/fixtures';
import { renderWithClient } from '../test/render';

vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
const { respond, requests } = await import('../test/api-mock');
const { OwnershipSection } = await import('./OwnershipSection');

const STAMP = '2026-01-01T00:00:00.000Z';
const member = (name: string, overrides: Partial<Member> = {}): Member => ({
  userId: `user-${name.toLowerCase()}`,
  email: null,
  displayName: name,
  username: null,
  initials: 'X',
  photo: null,
  role: 'reader',
  invitedAt: STAMP,
  invitedBy: null,
  acceptedAt: STAMP,
  implicit: false,
  inviteId: null,
  expired: false,
  ...overrides,
});
const members = [
  member('Me', { role: 'owner', implicit: true }),
  member('Rita'),
  member('Pat', { acceptedAt: null }),
];

function setup(deck: Partial<Deck> = {}, meId = 'user-me', list = members) {
  respond.mockImplementation(async (request) => {
    if (request === 'GET /decks/{id}/members') return { data: list };
    if (request === 'PUT /decks/{id}/owner') return undefined;
    throw new Error(`unexpected ${request}`);
  });
  return renderWithClient(<OwnershipSection deck={makeDeck(deck)} meId={meId} online />);
}

describe('OwnershipSection (US4)', () => {
  beforeEach(() => {
    respond.mockReset();
    requests.mockClear();
  });

  it('is not rendered for a co-owner or a personal deck', async () => {
    const { container, unmount } = setup({}, 'user-rita');
    await waitFor(() => expect(requests).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(container).toBeEmptyDOMElement();
    unmount();
    const personal = setup({ kind: 'personal' });
    await new Promise((r) => setTimeout(r, 20));
    expect(personal.container).toBeEmptyDOMElement();
  });

  it('warns first, focuses the safe action, then hands over to an accepted member', async () => {
    setup();
    const select = await screen.findByLabelText('New owner');
    expect(screen.queryByRole('option', { name: 'Pat' })).toBeNull();
    fireEvent.change(select, { target: { value: 'user-rita' } });
    fireEvent.click(screen.getByRole('button', { name: 'Hand over this deck' }));
    expect(await screen.findByRole('button', { name: 'Keep ownership' })).toHaveFocus();
    expect(requests.mock.calls.some(([r]) => r.startsWith('PUT'))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Hand over' }));
    await waitFor(() =>
      expect(
        requests.mock.calls.some(
          ([r, o]) =>
            r === 'PUT /decks/{id}/owner' &&
            (o as { body: { userId: string } }).body.userId === 'user-rita',
        ),
      ).toBe(true),
    );
  });

  it('uses Hebrew copy for a Hebrew deck', async () => {
    setup({ language: 'he' });
    expect(await screen.findByText('בעלות')).toBeInTheDocument();
  });
});
