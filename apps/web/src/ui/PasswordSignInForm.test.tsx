import { dehydrate, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/api-error';
import { shouldPersistQuery } from '../api/persist';
import { createAppQueryClient } from '../api/query-client';
import type { RouterContext } from '../app/router-context';
import { forgetDevice } from '../api/session';
import { LAST_DECK_KEY } from '../lib/last-deck';
import { renderWithClient, testQueryClient } from '../test/render';
import { PasswordSignInForm } from './PasswordSignInForm';
import { SIGN_IN_COPY } from './sign-in-copy';
import { NavigateContext } from './NavLink';

vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
const { respond, requests } = await import('../test/api-mock');
const { Route: signInRoute } = await import('../routes/sign-in');

const SIGN_IN = 'POST /auth/password/sign-in';
const PASSWORD = '  correct horse battery ';
const refused = new ApiError(401, { type: '/problems/sign-in-refused', status: 401 });

async function submit() {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('Email or username'), 'Ada@example.test');
  await user.type(await screen.findByLabelText('Password'), PASSWORD);
  await user.click(await screen.findByRole('button', { name: 'Sign in' }));
  return user;
}

function form(props: Partial<Parameters<typeof PasswordSignInForm>[0]> = {}) {
  return (
    <PasswordSignInForm
      copy={SIGN_IN_COPY.en}
      forgetDevice={async () => {}}
      onSignedIn={() => {}}
      onBack={() => {}}
      onSetPassword={() => {}}
      {...props}
    />
  );
}

beforeEach(() => {
  respond.mockReset();
  respond.mockResolvedValue(undefined);
  requests.mockClear();
});

describe('PasswordSignInForm (065)', () => {
  it('is recognisable to password managers (FR-020)', async () => {
    renderWithClient(form());
    const identifier = await screen.findByLabelText('Email or username');
    expect(identifier).toHaveAttribute('autocomplete', 'username');
    expect(await screen.findByLabelText('Password')).toHaveAttribute(
      'autocomplete',
      'current-password',
    );
  });

  it('sends the password as typed, forgets the device, then moves on (FR-015)', async () => {
    const queryClient = testQueryClient();
    queryClient.setQueryData(['deck', 'earlier'], { name: 'Earlier member' });
    localStorage.setItem(LAST_DECK_KEY, 'earlier');
    const removePersisted = vi.fn(async () => {});
    const clearDrafts = vi.fn(async () => {});
    const onSignedIn = vi.fn(() => {
      expect(queryClient.getQueryCache().getAll()).toEqual([]);
      expect(localStorage.getItem(LAST_DECK_KEY)).toBeNull();
      expect(removePersisted).toHaveBeenCalled();
      expect(clearDrafts).toHaveBeenCalled();
    });
    renderWithClient(
      form({
        forgetDevice: () => forgetDevice({ queryClient, removePersisted, clearDrafts }),
        onSignedIn,
      }),
      { queryClient },
    );

    await submit();

    await vi.waitFor(() => expect(onSignedIn).toHaveBeenCalled());
    expect(requests).toHaveBeenCalledWith(SIGN_IN, {
      body: { identifier: 'Ada@example.test', password: PASSWORD },
    });
    const kept = JSON.stringify(
      dehydrate(queryClient, { shouldDehydrateQuery: shouldPersistQuery }),
    );
    expect(kept).not.toContain('correct horse');
    expect(queryClient.getMutationCache().getAll()).toEqual([]);
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain('correct horse');
  });

  it('shows a refusal as a form error, not as an ended session', async () => {
    respond.mockRejectedValue(refused);
    const onUnauthorized = vi.fn();
    const forget = vi.fn(async () => {});
    renderWithClient(form({ forgetDevice: forget }), {
      queryClient: createAppQueryClient(onUnauthorized),
    });

    await submit();

    expect(await screen.findByRole('alert')).toHaveTextContent(SIGN_IN_COPY.en.refused);
    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(forget).not.toHaveBeenCalled();
    expect(await screen.findByLabelText('Email or username')).toHaveValue('Ada@example.test');
  });

  it.each([
    ['paused', new ApiError(429, null), SIGN_IN_COPY.en.paused],
    ['offline', new TypeError('offline'), SIGN_IN_COPY.en.passwordFailed],
    ['server error', new ApiError(500, null), SIGN_IN_COPY.en.passwordFailed],
  ])('says so when %s', async (_name, error, message) => {
    respond.mockRejectedValue(error);
    renderWithClient(form());

    await submit();

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeEnabled();
  });

  it('keeps one secondary button: reset and the view switch are links', async () => {
    renderWithClient(form({ onSetPassword: () => {} }));
    const reset = await screen.findByRole('button', { name: 'Set or reset password' });
    expect(reset).toHaveClass('button--link');
    expect(reset.closest('.field-group')).toContainElement(screen.getByLabelText('Password'));
    expect(screen.getByRole('button', { name: 'Email me a link instead' })).toHaveClass(
      'button--link',
    );
  });

  it('offers the mail link instead', async () => {
    const onBack = vi.fn();
    renderWithClient(form({ onBack }));
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Email me a link instead' }));
    expect(onBack).toHaveBeenCalled();
  });
});

describe('password sign-in on the sign-in page (065)', () => {
  it.each([
    ['/sign-in?next=%2Fsettings', '/settings'],
    ['/sign-in?next=%2F%2Fevil.example', '/'],
  ])('%s goes to %s after forgetting the device', async (from, to) => {
    const queryClient = testQueryClient();
    const forget = vi.fn(async () => {});
    const navigate = vi.fn();
    const root = createRootRouteWithContext<RouterContext>()();
    // What routeTree.gen does; importing the whole tree would pull in the service worker.
    const route = signInRoute.update({
      id: '/sign-in',
      path: '/sign-in',
      getParentRoute: () => root,
    } as never);
    const router = createRouter({
      routeTree: root.addChildren([route]),
      history: createMemoryHistory({ initialEntries: [from] }),
      context: { queryClient, signOut: async () => {}, forgetDevice: forget },
    });
    await act(() => router.load());
    render(
      <QueryClientProvider client={queryClient}>
        <NavigateContext.Provider value={navigate}>
          <RouterProvider router={router} />
        </NavigateContext.Provider>
      </QueryClientProvider>,
    );

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Use a password' }));
    await submit();

    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith(to));
    expect(forget).toHaveBeenCalled();
  });
});
