import { QueryObserver } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from './api-error';
import { meQuery } from './queries';
import { createAppQueryClient, shouldRetry } from './query-client';
import { secondStepRedirect } from './session';

vi.mock('./client', () => import('../test/api-mock').then((m) => m.clientModule));
const { respond } = await import('../test/api-mock');

const apiError = (status: number) => new ApiError(status, null);

describe('shouldRetry', () => {
  it('does not retry client errors', () => {
    expect(shouldRetry(0, apiError(404))).toBe(false);
    expect(shouldRetry(0, apiError(401))).toBe(false);
  });

  it('retries server and network errors up to twice', () => {
    expect(shouldRetry(0, apiError(503))).toBe(true);
    expect(shouldRetry(1, apiError(503))).toBe(true);
    expect(shouldRetry(2, apiError(503))).toBe(false);
    expect(shouldRetry(0, new TypeError('Failed to fetch'))).toBe(true);
    expect(shouldRetry(0, apiError(0))).toBe(true);
  });
});

describe('createAppQueryClient', () => {
  const failWith = (status: number) => async (onUnauthorized: () => void) => {
    const qc = createAppQueryClient(onUnauthorized);
    await qc
      .fetchQuery({
        queryKey: ['x'],
        queryFn: () => Promise.reject(apiError(status)),
        retry: false,
      })
      .catch(() => undefined);
  };

  it('calls onUnauthorized when a query fails with 401', async () => {
    const onUnauthorized = vi.fn();
    await failWith(401)(onUnauthorized);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('ignores other errors', async () => {
    const onUnauthorized = vi.fn();
    await failWith(403)(onUnauthorized);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});

describe('second step (072 D731)', () => {
  const refused = (reason: string) =>
    new ApiError(403, { type: '/problems/second-step-required', status: 403, reason });

  /** Wired as `main.tsx` does it: the redirect sees where the last replace went. */
  function app(pathname = '/d/home', search = '?i=1', hash = '') {
    let location = { pathname, search, hash };
    const replace = vi.fn((href: string) => {
      const url = new URL(href, 'https://gobbit.test');
      location = { pathname: url.pathname, search: url.search, hash: url.hash };
    });
    const onUnauthorized = vi.fn();
    const queryClient = createAppQueryClient(onUnauthorized, (reason) => {
      const href = secondStepRedirect(location, reason);
      if (href) replace(href);
    });
    const query = (key: string, error: Error) =>
      queryClient
        .fetchQuery({ queryKey: [key], queryFn: () => Promise.reject(error) })
        .catch(() => undefined);
    return { queryClient, replace, onUnauthorized, query };
  }

  const target = (href: string) => new URL(href, 'https://gobbit.test');

  it.each(['pending', 'not_fresh'])('goes to the page once on %s', async (reason) => {
    const { query, replace, onUnauthorized } = app();
    await Promise.all([query('a', refused(reason)), query('b', refused(reason))]);
    await query('c', refused(reason));

    expect(replace).toHaveBeenCalledTimes(1);
    const url = target(replace.mock.calls[0]![0]);
    expect(url.pathname).toBe('/second-step');
    expect(url.searchParams.get('next')).toBe('/d/home?i=1');
    expect(url.searchParams.get('reason')).toBe(reason === 'not_fresh' ? 'not_fresh' : null);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('does the same when the first GET /me answers pending: not signed out', async () => {
    respond.mockRejectedValue(refused('pending'));
    const { queryClient, replace, onUnauthorized } = app('/settings', '');
    await queryClient.fetchQuery(meQuery()).catch(() => undefined);

    expect(replace).toHaveBeenCalledExactlyOnceWith('/second-step?next=%2Fsettings');
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('takes a mutation answered not_fresh there, without sending it again', async () => {
    const { queryClient, replace } = app('/d/home/settings', '');
    const send = vi.fn(() => Promise.reject(refused('not_fresh')));
    await queryClient
      .getMutationCache()
      .build(queryClient, { mutationFn: send })
      .execute(undefined)
      .catch(() => undefined);

    expect(replace).toHaveBeenCalledExactlyOnceWith(
      '/second-step?next=%2Fd%2Fhome%2Fsettings&reason=not_fresh',
    );
    await queryClient.resumePausedMutations();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('keeps stored data, and never signs out (which would clear drafts)', async () => {
    const { queryClient, query, onUnauthorized } = app();
    queryClient.setQueryData(['kept'], 'data');
    await query('a', refused('pending'));

    expect(queryClient.getQueryData(['kept'])).toBe('data');
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('never carries the hash into next', async () => {
    const { query, replace } = app('/join', '', '#t=secret-token');
    await query('a', refused('pending'));

    expect(replace).toHaveBeenCalledExactlyOnceWith('/second-step?next=%2Fjoin');
  });

  it('leaves an unsafe path out of next', () => {
    expect(secondStepRedirect({ pathname: '//evil.test', search: '' }, 'pending')).toBe(
      '/second-step',
    );
    expect(
      secondStepRedirect({ pathname: '/second-step', search: '?next=%2F' }, 'pending'),
    ).toBeNull();
  });

  it.each([
    refused('not_set_up'),
    new ApiError(403, { type: '/problems/forbidden', reason: 'pending' }),
  ])('stays for %o', async (error) => {
    const { query, replace } = app();
    await query('a', error);
    expect(replace).not.toHaveBeenCalled();
  });
});

describe('second step not set up (072)', () => {
  const error = new ApiError(403, {
    type: '/problems/second-step-required',
    status: 403,
    reason: 'not_set_up',
  });

  it('reads the deck again, not the child query that was refused', async () => {
    const queryClient = createAppQueryClient(vi.fn());
    const deck = vi.fn(() => Promise.resolve('deck'));
    const members = vi.fn(() => Promise.reject(error));
    const watch = (queryKey: string[], queryFn: () => Promise<string>) =>
      new QueryObserver(queryClient, { queryKey, queryFn, retry: false }).subscribe(() => {});
    const stop = [watch(['decks', 'family'], deck)];
    await vi.waitFor(() => expect(deck).toHaveBeenCalledTimes(1));
    stop.push(watch(['decks', 'family', 'members'], members));

    await vi.waitFor(() => expect(deck).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(members).toHaveBeenCalledTimes(1);
    stop.forEach((unsubscribe) => unsubscribe());
  });
});
