import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeletionPreview } from '@gobbit/shared';
import { ApiError } from '../api/api-error';
import { renderInRouter } from '../test/render-in-router';

vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
const { respond, requests } = await import('../test/api-mock');
const { DeleteAccountPage } = await import('./DeleteAccountPage');

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const member = (n: number, role: 'owner' | 'editor') => ({ userId: id(n), name: `M${n}`, role });
const handover = {
  deckId: id(1),
  name: 'Family',
  outcome: 'handover' as const,
  members: [member(2, 'owner')],
  heirUserId: id(2),
};
const waiting = {
  deckId: id(3),
  name: 'Club',
  outcome: 'waiting' as const,
  members: [member(4, 'editor')],
  heirUserId: null,
};
const removed = {
  deckId: id(5),
  name: 'Drafts',
  outcome: 'removed' as const,
  members: [],
  heirUserId: null,
};

let post: () => Promise<unknown>;
function setup(plan: Partial<DeletionPreview>) {
  respond.mockImplementation(async (request) => {
    if (request === 'GET /me/deletion') return { blocked: null, decks: [], ...plan };
    if (request === 'POST /me/deletion') return post();
    return null;
  });
  return renderInRouter(<DeleteAccountPage />, {
    context: { signOut: vi.fn(() => Promise.resolve()) },
  });
}
const deleteButton = () => screen.getByRole('button', { name: 'Delete my account' });

describe('DeleteAccountPage (060)', () => {
  beforeEach(() => {
    respond.mockReset();
    requests.mockReset();
    post = async () => null;
  });

  it('needs no toggle when every deck goes to an heir', async () => {
    await setup({ decks: [handover] });
    await screen.findByText(/Goes to M2/);
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(deleteButton()).toBeEnabled();
  });

  it('gates the button on the toggle for a waiting or offline deck and sends acknowledged', async () => {
    await setup({ decks: [handover, waiting, removed] });
    await screen.findByText(/Waits for the Gobbit admins/);
    expect(screen.getByText(/Goes offline now/)).toBeInTheDocument();
    expect(deleteButton()).toBeDisabled();
    fireEvent.click(
      screen.getByRole('switch', { name: 'I understand what happens to these decks' }),
    );
    fireEvent.click(deleteButton());
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(requests).toHaveBeenCalledWith('POST /me/deletion', expect.anything()),
    );
    const init = requests.mock.calls.find((c) => c[0] === 'POST /me/deletion')?.[1] as {
      body: unknown;
    };
    expect(init.body).toMatchObject({ confirm: true, acknowledged: true });
  });

  it('offers "No one" only without a co-owner and re-gates the toggle on change', async () => {
    await setup({ decks: [handover, waiting] });
    const club = await screen.findByRole('combobox', { name: 'New owner of Club' });
    expect(club).toHaveValue('');
    expect(screen.getByRole('combobox', { name: 'New owner of Family' })).not.toContainHTML(
      'No one',
    );
    const toggle = screen.getByRole('switch');
    fireEvent.click(toggle);
    expect(deleteButton()).toBeEnabled();
    fireEvent.change(club, { target: { value: id(4) } });
    expect(await screen.findAllByText(/Goes to M/)).toHaveLength(2);
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    fireEvent.click(deleteButton());
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(requests).toHaveBeenCalledWith('POST /me/deletion', expect.anything()),
    );
    const init = requests.mock.calls.find((c) => c[0] === 'POST /me/deletion')?.[1] as {
      body: { decks: unknown[] };
    };
    expect(init.body.decks).toContainEqual({
      deckId: id(3),
      outcome: 'handover',
      heirUserId: id(4),
    });
  });

  it('focuses the safe action in the sheet', async () => {
    await setup({});
    await screen.findByRole('button', { name: 'Delete my account' });
    fireEvent.click(deleteButton());
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Keep my account' })).toHaveFocus(),
    );
  });

  it('shows the blocked message to a platform admin and no delete button', async () => {
    await setup({ blocked: 'platform_admin' });
    await screen.findByText(/platform admin/);
    expect(screen.getByText(/deployment config/)).toBeInTheDocument();
    expect(screen.queryByText(/Hand the role/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete my account' })).not.toBeInTheDocument();
  });

  it('says the mail failed on 503 and keeps the page', async () => {
    post = async () => {
      throw new ApiError(503, null);
    };
    await setup({});
    await screen.findByRole('button', { name: 'Delete my account' });
    fireEvent.click(deleteButton());
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText(/couldn't send the closing email/)).toBeInTheDocument();
  });

  it('leads to the setup when closing needs a second step', async () => {
    post = async () => {
      throw new ApiError(403, {
        type: '/problems/second-step-required',
        status: 403,
        reason: 'not_set_up',
      });
    };
    await setup({});
    await screen.findByRole('button', { name: 'Delete my account' });
    fireEvent.click(deleteButton());
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await screen.findByRole('link', { name: 'Set up' })).toHaveAttribute(
      'href',
      '/settings/second-step',
    );
  });

  it('refetches the plan on 409', async () => {
    post = async () => {
      throw new ApiError(409, null);
    };
    await setup({});
    await screen.findByRole('button', { name: 'Delete my account' });
    fireEvent.click(deleteButton());
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText(/decks changed/)).toBeInTheDocument();
    await waitFor(() =>
      expect(requests.mock.calls.filter((c) => c[0] === 'GET /me/deletion')).toHaveLength(2),
    );
  });
});
