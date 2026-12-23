import { dehydrate } from '@tanstack/react-query';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/api-error';
import { shouldPersistQuery } from '../api/persist';
import { forgetDevice } from '../api/session';
import { LAST_DECK_KEY } from '../lib/last-deck';
import { renderWithClient, testQueryClient } from '../test/render';

vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
const { respond, requests } = await import('../test/api-mock');
const { SetPasswordScreen } = await import('./SetPasswordScreen');

const SET = 'POST /auth/password';
const EMAIL = 'noa+new@example.test';
const HASH = `#t=tok&email=${encodeURIComponent(EMAIL)}`;
const PASSWORD = 'correct horse battery';

const invalid = (path: string) =>
  new ApiError(400, { status: 400, errors: [{ path, message: 'invalid' }] });

const screenFor = (hash = HASH, forget = vi.fn(async () => {})) => (
  <SetPasswordScreen hash={hash} forgetDevice={forget} />
);

async function submit(password = PASSWORD) {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('New password'), password);
  await user.click(await screen.findByRole('button', { name: 'Set password' }));
  return user;
}

beforeEach(() => {
  respond.mockReset();
  respond.mockResolvedValue({ next: '/settings', created: false });
  requests.mockClear();
});

describe('SetPasswordScreen (065)', () => {
  it('shows the address read-only for password managers and sends nothing on load', async () => {
    renderWithClient(screenFor());
    const email = await screen.findByLabelText('Email');
    expect(email).toHaveValue(EMAIL);
    expect(email).toHaveAttribute('readonly');
    expect(email).toHaveAttribute('autocomplete', 'username');
    expect(await screen.findByLabelText('New password')).toHaveAttribute(
      'autocomplete',
      'new-password',
    );
    expect(requests).not.toHaveBeenCalled();
  });

  it.each([11, 129])('says the length before sending %i characters', async (length) => {
    renderWithClient(screenFor());
    await submit('a'.repeat(length));
    expect(await screen.findByRole('alert')).toHaveTextContent('12 to 128 characters');
    expect(requests).not.toHaveBeenCalled();
  });

  it.each(['', '#', '#t=tok', `#email=${EMAIL}`])(
    'says the link no longer works for %j, with a way to ask again',
    async (hash) => {
      renderWithClient(screenFor(hash));
      expect(
        await screen.findByRole('heading', { name: 'This link no longer works' }),
      ).toBeInTheDocument();
      expect(await screen.findByRole('link', { name: 'Sign in' })).toHaveAttribute(
        'href',
        '/sign-in',
      );
      expect(requests).not.toHaveBeenCalled();
    },
  );

  it('410 shows the same view', async () => {
    respond.mockRejectedValue(new ApiError(410, null));
    renderWithClient(screenFor());
    await submit();
    expect(
      await screen.findByRole('heading', { name: 'This link no longer works' }),
    ).toBeInTheDocument();
  });

  it.each(['token', 'email'])(
    'treats a fragment the API rejects (%s) as a dead link',
    async (path) => {
      respond.mockRejectedValue(invalid(path));
      renderWithClient(screenFor());
      await submit();
      expect(
        await screen.findByRole('heading', { name: 'This link no longer works' }),
      ).toBeInTheDocument();
    },
  );

  it.each([
    ['limited', new ApiError(429, null), 'Too many tries'],
    ['offline', new TypeError('offline'), 'Check your connection'],
    ['refused by validation', invalid('password'), '12 to 128 characters'],
  ])('keeps the form when %s', async (_name, error, message) => {
    respond.mockRejectedValue(error);
    renderWithClient(screenFor());
    await submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(await screen.findByLabelText('New password')).toHaveValue(PASSWORD);
    expect(await screen.findByRole('button', { name: 'Set password' })).toBeEnabled();
  });

  it('forgets the earlier member, keeps nothing, then goes to next (FR-015)', async () => {
    const queryClient = testQueryClient();
    queryClient.setQueryData(['deck', 'earlier'], { name: 'Earlier member' });
    localStorage.setItem(LAST_DECK_KEY, 'earlier');
    const forget = () =>
      forgetDevice({
        queryClient,
        removePersisted: async () => {},
        clearDrafts: async () => {},
      });
    const navigate = vi.fn(() => {
      expect(queryClient.getQueryCache().getAll()).toEqual([]);
      expect(localStorage.getItem(LAST_DECK_KEY)).toBeNull();
    });
    renderWithClient(<SetPasswordScreen hash={HASH} forgetDevice={forget} />, {
      queryClient,
      navigate,
    });

    await submit();

    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/settings', { replace: true }));
    expect(requests).toHaveBeenCalledWith(SET, {
      body: { token: 'tok', email: EMAIL, password: PASSWORD },
    });
    const kept = JSON.stringify(
      dehydrate(queryClient, { shouldDehydrateQuery: shouldPersistQuery }),
    );
    expect(kept).not.toContain('correct horse');
    expect(queryClient.getMutationCache().getAll()).toEqual([]);
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain('correct horse');
  });

  it('offers a new person a username before going on', async () => {
    respond.mockResolvedValue({ next: '/settings', created: true });
    const { navigate } = renderWithClient(screenFor());
    const user = await submit();
    expect(await screen.findByLabelText('Username')).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
    await user.click(await screen.findByRole('button', { name: 'Skip' }));
    expect(navigate).toHaveBeenCalledWith('/settings', { replace: true });
  });
});
