import { onlineManager, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Me } from '@gobbit/shared';
import type { Language } from '@gobbit/shared/i18n';
import { ApiError } from '../api/api-error';
import { meQuery } from '../api/queries';
import { queryKeys } from '../api/query-keys';
import { testQueryClient } from '../test/render';

const { getMock, putMock } = vi.hoisted(() => ({ getMock: vi.fn(), putMock: vi.fn() }));
vi.mock('../api/client', () => ({
  api: { GET: getMock, PUT: putMock },
  unwrap: (request: Promise<unknown>) => request,
}));
const { forgetReaderLanguage, useReaderLanguage, useReaderLanguageReady, useSetReaderLanguage } =
  await import('./reader-language');

const KEY = 'gobbit:reader-language';

const meWith = (readerLanguage: Language): Me => ({
  user: { id: 'u1', email: 'a@example.test', displayName: 'A' },
  profile: {
    username: null,
    firstName: null,
    lastName: null,
    location: null,
    avatar: null,
    initials: 'A',
  },
  decks: [],
  isPlatformAdmin: false,
  smartShare: false,
  analyticsConsent: { value: 'unanswered', at: null, source: null },
  readerLanguage,
});

const store = (language: Language, pending = false, userId = 'u1') =>
  localStorage.setItem(KEY, JSON.stringify({ userId, language, pending }));
const stored = () => JSON.parse(localStorage.getItem(KEY) ?? 'null') as unknown;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function mount<T>(hook: () => T, queryClient = testQueryClient()) {
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
  return { queryClient, ...renderHook(hook, { wrapper }) };
}

// The root mounts the ready hook once; it is the one that reconciles the device with `me`.
const useRoot = () => ({
  ready: useReaderLanguageReady(),
  language: useReaderLanguage(),
  save: useSetReaderLanguage(),
});

/** Call before mounting, so whoever starts the `me` request gets this answer on `arrive`. */
function holdMe<T>(hook: () => T) {
  const me = deferred<Me>();
  getMock.mockReturnValue(me.promise);
  const view = mount(hook);
  act(() => void view.queryClient.prefetchQuery(meQuery()));
  const arrive = (value: Me) => act(async () => me.resolve(value));
  return { ...view, arrive };
}

const cached = (queryClient: ReturnType<typeof testQueryClient>) =>
  queryClient.getQueryData<Me>(queryKeys.me)?.readerLanguage;

beforeEach(() => {
  localStorage.clear();
  getMock.mockReset().mockReturnValue(new Promise(() => {}));
  putMock.mockReset().mockReturnValue(new Promise(() => {}));
});

describe('useReaderLanguage (D589, FR-007)', () => {
  function firstRender(seed?: Me) {
    const queryClient = testQueryClient();
    if (seed) queryClient.setQueryData(queryKeys.me, seed);
    const seen: Language[] = [];
    mount(() => seen.push(useReaderLanguage()), queryClient);
    return seen[0];
  }

  it('takes me.readerLanguage over the device value', () => {
    store('en');
    expect(firstRender(meWith('he'))).toBe('he');
  });

  it('takes the device value without me, on the first render and with no network', () => {
    store('he');
    expect(firstRender()).toBe('he');
    expect(putMock).not.toHaveBeenCalled();
  });

  it('takes a pending value of the same user over an older me', () => {
    store('he', true);
    expect(firstRender(meWith('en'))).toBe('he');
  });

  it('is English with neither', () => {
    expect(firstRender()).toBe('en');
  });

  it('is English when the device value is unreadable', () => {
    localStorage.setItem(KEY, '{not json');
    expect(firstRender()).toBe('en');
  });

  // Shared primitives read the language and many component tests render them bare.
  it('works without a QueryClientProvider', () => {
    store('he');
    const { result } = renderHook(() => useReaderLanguage());
    expect(result.current).toBe('he');
  });
});

describe('useSetReaderLanguage (D589)', () => {
  async function change() {
    const view = holdMe(useRoot);
    await view.arrive(meWith('en'));
    await waitFor(() => expect(view.result.current.ready).toBe(true));
    await waitFor(() => expect(cached(view.queryClient)).toBe('en'));
    const put = deferred<{ language: Language }>();
    putMock.mockReturnValue(put.promise);

    act(() => view.result.current.save.mutate({ language: 'he' }));

    await waitFor(() => expect(view.result.current.language).toBe('he'));
    expect(cached(view.queryClient)).toBe('he');
    expect(stored()).toEqual({ userId: 'u1', language: 'he', pending: true });
    await waitFor(() =>
      expect(putMock).toHaveBeenCalledWith('/me/reader-language', { body: { language: 'he' } }),
    );
    return { ...view, put };
  }

  it('writes the me cache and the device value at once, and clears pending on success', async () => {
    const { put, result } = await change();
    await act(async () => put.resolve({ language: 'he' }));
    await waitFor(() => expect(result.current.save.isSuccess).toBe(true));
    expect(stored()).toEqual({ userId: 'u1', language: 'he', pending: false });
  });

  it('keeps the choice pending when the save fails, without retrying at once', async () => {
    const { put, result, queryClient } = await change();
    await act(async () => put.reject(new ApiError(500, { status: 500 })));
    await waitFor(() => expect(result.current.save.isError).toBe(true));
    expect(result.current.language).toBe('he');
    expect(cached(queryClient)).toBe('he');
    expect(stored()).toEqual({ userId: 'u1', language: 'he', pending: true });
    expect(putMock).toHaveBeenCalledTimes(1);
  });
});

describe('two quick choices (D589)', () => {
  it('sends them in order and ends on the last one', async () => {
    const view = holdMe(useRoot);
    await view.arrive(meWith('en'));
    const first = deferred<{ language: Language }>();
    const second = deferred<{ language: Language }>();
    putMock.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

    act(() => view.result.current.save.mutate({ language: 'he' }));
    act(() => view.result.current.save.mutate({ language: 'en' }));
    await waitFor(() => expect(putMock).toHaveBeenCalledTimes(1));
    expect(stored()).toEqual({ userId: 'u1', language: 'en', pending: true });

    await act(async () => first.resolve({ language: 'he' }));
    await waitFor(() => expect(putMock).toHaveBeenCalledTimes(2));
    expect(putMock).toHaveBeenLastCalledWith('/me/reader-language', { body: { language: 'en' } });
    expect(stored()).toEqual({ userId: 'u1', language: 'en', pending: true });
    expect(cached(view.queryClient)).toBe('en');

    await act(async () => second.resolve({ language: 'en' }));
    await waitFor(() => expect(stored()).toEqual({ userId: 'u1', language: 'en', pending: false }));
    expect(view.result.current.language).toBe('en');
  });
});

describe('the online event (D589)', () => {
  // `me` set by hand stands for the restored cache: it is no server answer.
  it('re-sends a pending value once', async () => {
    store('he', true);
    const queryClient = testQueryClient();
    queryClient.setQueryData(queryKeys.me, meWith('en'));
    putMock.mockResolvedValue({ language: 'he' });
    const { result } = mount(useRoot, queryClient);
    await act(async () => {});
    expect(result.current.language).toBe('he');
    expect(putMock).not.toHaveBeenCalled();

    act(() => void window.dispatchEvent(new Event('online')));

    await waitFor(() => expect(stored()).toEqual({ userId: 'u1', language: 'he', pending: false }));
    expect(putMock).toHaveBeenCalledTimes(1);
    expect(cached(queryClient)).toBe('he');
  });
});

describe('a me answer around the re-send (D589)', () => {
  /** A restored `me`, a pending choice, and a refetch (on mount) and a re-send both in the air. */
  async function reconnect() {
    store('he', true);
    const queryClient = testQueryClient();
    queryClient.setQueryData(queryKeys.me, meWith('en'));
    const get = deferred<Me>();
    const put = deferred<{ language: Language }>();
    getMock.mockReturnValueOnce(get.promise).mockResolvedValue(meWith('he'));
    putMock.mockReturnValue(put.promise);
    const view = mount(useRoot, queryClient);
    act(() => void window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(putMock).toHaveBeenCalled());
    return { ...view, get, put };
  }
  const saved = { userId: 'u1', language: 'he', pending: false };

  it('keeps the saved choice when an older me lands after the save', async () => {
    const { get, put, result, queryClient } = await reconnect();
    await act(async () => put.resolve({ language: 'he' }));
    await act(async () => get.resolve(meWith('en')));
    await waitFor(() => expect(stored()).toEqual(saved));
    expect(result.current.language).toBe('he');
    expect(cached(queryClient)).toBe('he');
  });

  it('does not send twice when me answers while the save is open', async () => {
    const { get, put, queryClient } = await reconnect();
    await act(async () => get.resolve(meWith('en')));
    await waitFor(() => expect(cached(queryClient)).toBe('he'));
    await act(async () => put.resolve({ language: 'he' }));
    await waitFor(() => expect(stored()).toEqual(saved));
    expect(putMock).toHaveBeenCalledTimes(1);
  });
});

describe('offline (D589, FR-007)', () => {
  afterEach(() => onlineManager.setOnline(true));

  it('tries the save at once instead of queueing it, and keeps it pending', async () => {
    onlineManager.setOnline(false);
    store('en');
    putMock.mockRejectedValue(new ApiError(0, { status: 0 }));
    const { result } = mount(useSetReaderLanguage);
    act(() => result.current.mutate({ language: 'he' }));
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(stored()).toEqual({ userId: 'u1', language: 'he', pending: true });
  });

  it('is ready, in English, when the first me request cannot start', async () => {
    onlineManager.setOnline(false);
    const { result } = mount(useRoot);
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.language).toBe('en');
  });
});

describe('when me arrives (D589)', () => {
  it('stores the server value', async () => {
    store('en');
    const { arrive } = holdMe(useReaderLanguageReady);
    await arrive(meWith('he'));
    await waitFor(() => expect(stored()).toEqual({ userId: 'u1', language: 'he', pending: false }));
    expect(putMock).not.toHaveBeenCalled();
  });

  it('re-sends a pending value of the same user once, before taking the server value', async () => {
    store('he', true);
    const put = deferred<{ language: Language }>();
    putMock.mockReturnValue(put.promise);
    const { queryClient, arrive } = holdMe(useReaderLanguageReady);

    await arrive(meWith('en'));

    await waitFor(() =>
      expect(putMock).toHaveBeenCalledWith('/me/reader-language', { body: { language: 'he' } }),
    );
    await waitFor(() => expect(cached(queryClient)).toBe('he'));
    expect(stored()).toEqual({ userId: 'u1', language: 'he', pending: true });

    await act(async () => put.resolve({ language: 'he' }));
    await waitFor(() => expect(stored()).toEqual({ userId: 'u1', language: 'he', pending: false }));
    expect(cached(queryClient)).toBe('he');
    expect(putMock).toHaveBeenCalledTimes(1);
  });

  it('drops a pending value of another user without a request', async () => {
    store('he', true, 'someone-else');
    const { queryClient, arrive } = holdMe(useReaderLanguageReady);
    await arrive(meWith('en'));
    await waitFor(() => expect(stored()).toEqual({ userId: 'u1', language: 'en', pending: false }));
    expect(cached(queryClient)).toBe('en');
    expect(putMock).not.toHaveBeenCalled();
  });
});

describe('useReaderLanguageReady (D589, SC-004)', () => {
  it('is false while the me request is pending and there is no language, then true', async () => {
    const { result, arrive } = holdMe(useRoot);
    expect(result.current.ready).toBe(false);

    await arrive(meWith('he'));
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.language).toBe('he');
  });

  it('is true with a device value while me is pending', () => {
    store('he');
    const { queryClient, result } = mount(useRoot);
    act(() => void queryClient.prefetchQuery(meQuery()));
    expect(result.current.ready).toBe(true);
    expect(result.current.language).toBe('he');
  });

  it('is true and English when me fails', async () => {
    getMock.mockRejectedValue(new ApiError(500, { status: 500 }));
    const { queryClient, result } = mount(useRoot);
    await act(() => queryClient.prefetchQuery(meQuery()));
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.language).toBe('en');
  });
});

describe('signing out (D589)', () => {
  const next: Me = { ...meWith('he'), user: { ...meWith('he').user, id: 'u2' } };

  /** What `forgetDevice` does to the two places the language lives. */
  const forget = (
    queryClient: ReturnType<typeof testQueryClient>,
    // What a further `me` request gets; by default no answer, as there is no session.
    answer: Promise<Me> = new Promise(() => {}),
  ) =>
    act(async () => {
      getMock.mockClear().mockReturnValue(answer);
      queryClient.clear();
      forgetReaderLanguage();
    });

  async function saving() {
    const view = holdMe(useRoot);
    await view.arrive(meWith('en'));
    const put = deferred<{ language: Language }>();
    putMock.mockReturnValue(put.promise);
    act(() => view.result.current.save.mutate({ language: 'he' }));
    await waitFor(() => expect(putMock).toHaveBeenCalled());
    return { ...view, put };
  }

  // A password sign-in stays inside the app, with the root still mounted (065 FR-015).
  it('asks for the next person and reconciles them, not the previous one', async () => {
    const view = holdMe(useRoot);
    await view.arrive(meWith('he'));
    await waitFor(() => expect(view.result.current.language).toBe('he'));
    const me = deferred<Me>();
    await forget(view.queryClient, me.promise);
    view.rerender();

    expect(view.result.current.ready).toBe(false);
    expect(view.result.current.language).toBe('en');
    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(1));
    await act(async () => me.resolve({ ...next, readerLanguage: 'en' }));
    await waitFor(() => expect(stored()).toEqual({ userId: 'u2', language: 'en', pending: false }));
  });

  it.each(['resolves', 'rejects'])('a save that %s afterwards writes nothing', async (how) => {
    const { put, queryClient } = await saving();
    await forget(queryClient);

    await act(async () =>
      how === 'resolves'
        ? put.resolve({ language: 'he' })
        : put.reject(new ApiError(500, { status: 500 })),
    );

    expect(stored()).toBeNull();
    expect(cached(queryClient)).toBeUndefined();
    expect(putMock).toHaveBeenCalledTimes(1);
  });

  it("an earlier person's save does not settle the next one's pending choice", async () => {
    const view = await saving();
    await forget(view.queryClient);
    act(() => view.queryClient.setQueryData(queryKeys.me, next));
    view.rerender();
    putMock.mockReturnValue(new Promise(() => {}));
    act(() => view.result.current.save.mutate({ language: 'he' }));
    await waitFor(() => expect(putMock).toHaveBeenCalledTimes(2));

    await act(async () => view.put.resolve({ language: 'he' }));

    expect(stored()).toEqual({ userId: 'u2', language: 'he', pending: true });
  });
});
