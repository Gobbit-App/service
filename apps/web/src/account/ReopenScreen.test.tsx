import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/api-error';
import { renderWithClient } from '../test/render';

vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
const { respond, requests } = await import('../test/api-mock');
const { ReopenScreen } = await import('./ReopenScreen');

describe('ReopenScreen', () => {
  beforeEach(() => {
    respond.mockReset();
    requests.mockClear();
  });

  it('posts nothing on load, then posts the token and opens the app', async () => {
    respond.mockResolvedValue(undefined);
    const { navigate } = renderWithClient(<ReopenScreen token="tok" />);
    expect(requests).not.toHaveBeenCalled();

    await userEvent.setup().click(screen.getByRole('button', { name: 'Reopen my account' }));

    await vi.waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(requests).toHaveBeenCalledWith(
      'POST /auth/reopen',
      expect.objectContaining({ body: { token: 'tok' } }),
    );
  });

  it('410 says the account no longer exists', async () => {
    respond.mockRejectedValue(new ApiError(410, null));
    renderWithClient(<ReopenScreen token="tok" />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Reopen my account' }));
    expect(await screen.findByRole('heading', { name: /no longer exists/ })).toBeInTheDocument();
  });
});
