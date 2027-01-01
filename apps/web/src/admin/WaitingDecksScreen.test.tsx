import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithClient } from '../test/render';

vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
const { ApiError } = await import('../api/api-error');
const { respond, requests } = await import('../test/api-mock');
const { WaitingDecksScreen } = await import('./WaitingDecksScreen');

const DECK = '00000000-0000-4000-8000-000000000001';
const SAM = '00000000-0000-4000-8000-000000000002';
const list = {
  decks: [
    {
      deckId: DECK,
      name: 'Family recipes',
      slug: 'family-recipes',
      waitingSince: '2026-03-01T12:00:00.000Z',
      members: [
        {
          userId: '00000000-0000-4000-8000-000000000003',
          name: 'Dana',
          role: 'editor',
          joinedAt: '2026-01-01T00:00:00.000Z',
        },
        { userId: SAM, name: 'Sam', role: 'maintainer', joinedAt: '2026-02-01T00:00:00.000Z' },
      ],
    },
  ],
};

describe('WaitingDecksScreen', () => {
  beforeEach(() => {
    respond.mockReset();
    requests.mockClear();
    respond.mockImplementation(async (r) => (r === 'GET /admin/decks/waiting' ? list : undefined));
  });

  it('lists a waiting deck and shows the empty state', async () => {
    renderWithClient(<WaitingDecksScreen />);
    const rows = within(await screen.findByRole('list', { name: 'Waiting decks' }));
    expect(rows.getByText('Family recipes')).toBeInTheDocument();
    expect(rows.getByRole('option', { name: 'Sam (Maintainer)' })).toBeInTheDocument();
  });

  it('shows the empty state when nothing waits', async () => {
    respond.mockResolvedValue({ decks: [] });
    renderWithClient(<WaitingDecksScreen />);
    expect(await screen.findByText('No deck is waiting for an owner.')).toBeInTheDocument();
  });

  it('makes the chosen member owner only after the sheet confirms', async () => {
    renderWithClient(<WaitingDecksScreen />);
    await screen.findByText('Family recipes');
    fireEvent.change(screen.getByLabelText('Member'), { target: { value: SAM } });
    fireEvent.click(screen.getByRole('button', { name: 'Make owner of Family recipes' }));
    expect(requests.mock.calls.some(([r]) => r === 'PUT /admin/decks/{id}/owner')).toBe(false);
    const sheet = within(await screen.findByRole('dialog', { hidden: true }));
    fireEvent.click(sheet.getByRole('button', { name: 'Make owner', hidden: true }));
    await vi.waitFor(() => expect(respond).toHaveBeenCalledWith('PUT /admin/decks/{id}/owner'));
    const call = requests.mock.calls.find(([r]) => r === 'PUT /admin/decks/{id}/owner');
    expect(call?.[1]).toMatchObject({ params: { path: { id: DECK } }, body: { userId: SAM } });
  });

  it('deletes the deck after the sheet confirms, and Keep cancels', async () => {
    renderWithClient(<WaitingDecksScreen />);
    await screen.findByText('Family recipes');
    fireEvent.click(screen.getByRole('button', { name: 'Delete Family recipes' }));
    let sheet = within(await screen.findByRole('dialog', { hidden: true }));
    fireEvent.click(sheet.getByRole('button', { name: 'Keep', hidden: true }));
    expect(requests.mock.calls.some(([r]) => r === 'DELETE /admin/decks/{id}')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Delete Family recipes' }));
    sheet = within(await screen.findByRole('dialog', { hidden: true }));
    fireEvent.click(sheet.getByRole('button', { name: 'Delete deck', hidden: true }));
    await vi.waitFor(() => expect(respond).toHaveBeenCalledWith('DELETE /admin/decks/{id}'));
  });
});

describe('WaitingDecksScreen without a second step (072)', () => {
  it('leads to the setup instead of offering a retry', async () => {
    respond.mockReset();
    respond.mockRejectedValue(
      new ApiError(403, {
        type: '/problems/second-step-required',
        status: 403,
        reason: 'not_set_up',
      }),
    );
    renderWithClient(<WaitingDecksScreen />);
    expect(await screen.findByRole('link', { name: 'Set up' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });
});
