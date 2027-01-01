import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/api-error';
import { renderWithClient } from '../test/render';

vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
const { respond, requests } = await import('../test/api-mock');
const { DomainsScreen } = await import('./DomainsScreen');

const DOMAIN = '00000000-0000-4000-8000-000000000001';
const DECK = '00000000-0000-4000-8000-000000000002';
const row = {
  id: DOMAIN,
  deck: { id: DECK, name: 'Family recipes', slug: 'family-recipes', visibility: 'communal' },
  hostname: 'recipes.example.com',
  status: 'pending',
  checkedAt: null,
  statusChangedAt: '2026-03-01T12:00:00.000Z',
  createdAt: '2026-03-01T12:00:00.000Z',
};
const OTHER = '00000000-0000-4000-8000-000000000003';
const DECKS = {
  data: [
    { id: DECK, name: 'Family recipes' },
    { id: OTHER, name: 'Street food' },
  ],
};
const list = { configured: true, cnameTarget: 'edge.gobbit.test', domains: [row] };

function answer(l: unknown = list) {
  respond.mockImplementation(async (r) => {
    if (r === 'GET /admin/domains') return l;
    if (r === 'GET /admin/decks') return DECKS;
    return row;
  });
}

describe('DomainsScreen', () => {
  beforeEach(() => {
    respond.mockReset();
    requests.mockClear();
    answer();
  });

  it('lists a domain with its deck, hostname, status and the CNAME instruction', async () => {
    renderWithClient(<DomainsScreen />);
    const rows = within(await screen.findByRole('list', { name: 'Domains' }));
    expect(rows.getByText('Family recipes')).toBeInTheDocument();
    expect(rows.getByText('recipes.example.com')).toBeInTheDocument();
    expect(rows.getByText(/Pending since/)).toBeInTheDocument();
    expect(rows.getByText(/edge\.gobbit\.test/)).toBeInTheDocument();
  });

  it('says so and offers no form when Cloudflare is not configured', async () => {
    answer({ configured: false, cnameTarget: null, domains: [] });
    renderWithClient(<DomainsScreen />);
    expect(await screen.findByText(/not configured/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Assign domain' })).toBeNull();
  });

  it('shows the refusal reason inline when assigning fails', async () => {
    renderWithClient(<DomainsScreen />);
    await screen.findByRole('list', { name: 'Domains' });
    respond.mockImplementation(async (r) => {
      if (r === 'POST /admin/domains') {
        throw new ApiError(422, { type: '/problems/domain-refused', reason: 'hostname_taken' });
      }
      return r === 'GET /admin/decks' ? DECKS : list;
    });
    fireEvent.change(await screen.findByLabelText('Hostname'), {
      target: { value: 'recipes.example.com' },
    });
    fireEvent.change(screen.getByLabelText('Deck'), { target: { value: OTHER } });
    fireEvent.click(screen.getByRole('button', { name: 'Assign domain' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/already|taken/i);
    const call = requests.mock.calls.find(([r]) => r === 'POST /admin/domains');
    expect(call?.[1]).toMatchObject({ body: { deckId: OTHER, hostname: 'recipes.example.com' } });
  });

  it('checks now, and removes only after the sheet confirms', async () => {
    renderWithClient(<DomainsScreen />);
    await screen.findByText('Family recipes');
    fireEvent.click(screen.getByRole('button', { name: 'Check recipes.example.com now' }));
    await vi.waitFor(() => expect(respond).toHaveBeenCalledWith('POST /admin/domains/{id}/check'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove recipes.example.com' }));
    expect(requests.mock.calls.some(([r]) => r === 'DELETE /admin/domains/{id}')).toBe(false);
    const sheet = within(await screen.findByRole('dialog', { hidden: true }));
    fireEvent.click(sheet.getByRole('button', { name: 'Remove domain', hidden: true }));
    await vi.waitFor(() => expect(respond).toHaveBeenCalledWith('DELETE /admin/domains/{id}'));
  });

  it('offers Restore only on a failed row and shows a 409 reason inline', async () => {
    const failed = { ...row, status: 'failed' };
    answer({
      configured: true,
      cnameTarget: null,
      domains: [failed, { ...row, id: 'x', hostname: 'b.example.com' }],
    });
    renderWithClient(<DomainsScreen />);
    await screen.findByText('recipes.example.com');
    expect(screen.getAllByRole('button', { name: /^Restore / })).toHaveLength(1);
    respond.mockImplementation(async (r) => {
      if (r === 'POST /admin/domains/{id}/restore') {
        throw new ApiError(409, { type: '/problems/domain-restore', reason: 'not_ready' });
      }
      return { configured: true, cnameTarget: null, domains: [failed] };
    });
    fireEvent.click(screen.getByRole('button', { name: 'Restore recipes.example.com' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/validated/i);
    expect(respond).toHaveBeenCalledWith('POST /admin/domains/{id}/restore');
  });

  it('leaves decks that already have a domain out of the select', async () => {
    renderWithClient(<DomainsScreen />);
    await screen.findByRole('list', { name: 'Domains' });
    const select = within(screen.getByLabelText('Deck'));
    expect(await select.findByText('Street food')).toBeInTheDocument();
    expect(select.queryByText('Family recipes')).toBeNull();
  });
});

describe('DomainsScreen without a second step (072)', () => {
  it('leads to the setup instead of offering a retry', async () => {
    respond.mockReset();
    respond.mockRejectedValue(
      new ApiError(403, {
        type: '/problems/second-step-required',
        status: 403,
        reason: 'not_set_up',
      }),
    );
    renderWithClient(<DomainsScreen />);
    expect(await screen.findByRole('link', { name: 'Set up' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });
});
