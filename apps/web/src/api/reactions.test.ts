import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Item, SearchResponse } from '@gobbit/shared';
import type { ReactionKind, ReactionState, Reactions } from '@gobbit/shared/reactions';
import { makeItem } from '../test/fixtures';
import type { PagesData } from './favorite-cache';
import { queryKeys } from './query-keys';

const { PUT, DELETE } = vi.hoisted(() => ({ PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock('./client', () => ({ api: { PUT, DELETE }, unwrap: (request: unknown) => request }));
const { useSetReaction } = await import('./reactions');

const allKey = queryKeys.items('family', { kind: 'all' });
const categoryKey = queryKeys.items('family', { kind: 'category', slug: 'home' });
const searchKey = queryKeys.search('family', 'wifi');
const path = '/items/{id}/reactions/{kind}';
const params = (kind: ReactionKind) => ({ params: { path: { id: 'i1', kind } } });

const savedKeys = [
  [...queryKeys.saved, 'all'],
  [...queryKeys.saved, 'useful'],
];
const savedInvalidated = (qc: QueryClient) =>
  savedKeys.map((key) => qc.getQueryState(key)?.isInvalidated);

const before: Reactions = {
  like: { count: 2, mine: false },
  useful: { count: 5, mine: false },
};
const other = makeItem({ id: 'i2', reactions: before });

function deferred() {
  let resolve!: (state: ReactionState) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<ReactionState>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function seed(item: Item = makeItem({ id: 'i1', reactions: before })) {
  const qc = new QueryClient();
  const pages = (): PagesData => ({
    pages: [{ data: [item, other], nextCursor: null }],
    pageParams: [null],
  });
  qc.setQueryData(allKey, pages());
  qc.setQueryData(categoryKey, pages());
  qc.setQueryData(queryKeys.item('i1'), item);
  qc.setQueryData<SearchResponse>(searchKey, {
    data: [item, other].map((hit) => ({ item: hit, why: 'text', score: 1 })),
    semantic: false,
  });
  for (const key of savedKeys) qc.setQueryData(key, { pages: [], pageParams: [] });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: qc }, children);
  const hook = (kind: ReactionKind) =>
    renderHook(() => useSetReaction('i1', kind), { wrapper }).result;
  return { qc, hook };
}

/** The card as each cache holds it: two lists, the card query, search. */
function copies(qc: QueryClient): Item[] {
  return [
    qc.getQueryData<PagesData>(allKey)!.pages[0].data[0],
    qc.getQueryData<PagesData>(categoryKey)!.pages[0].data[0],
    qc.getQueryData<Item>(queryKeys.item('i1'))!,
    qc.getQueryData<SearchResponse>(searchKey)!.data[0].item,
  ];
}

function expectEverywhere(qc: QueryClient, reactions: Reactions | undefined) {
  for (const item of copies(qc)) expect(item.reactions).toEqual(reactions);
}

beforeEach(() => {
  PUT.mockReset();
  DELETE.mockReset();
});

describe('useSetReaction', () => {
  it('patches one kind everywhere before the request settles (add)', async () => {
    PUT.mockReturnValue(deferred().promise);
    const { qc, hook } = seed();
    const like = hook('like');

    act(() => like.current.mutate(true));

    await waitFor(() => expect(PUT).toHaveBeenCalledWith(path, params('like')));
    expectEverywhere(qc, { ...before, like: { count: 3, mine: true } });
    expect(qc.getQueryData<PagesData>(allKey)!.pages[0].data[1]).toEqual(other);
    expect(qc.getQueryData<SearchResponse>(searchKey)!.data[1].item).toEqual(other);
  });

  it('marks every copy stale when a save fails', async () => {
    PUT.mockRejectedValue(new Error('offline'));
    const { qc, hook } = seed();
    const like = hook('like');

    act(() => like.current.mutate(true));

    await waitFor(() => expect(like.current.isError).toBe(true));
    for (const key of [allKey, categoryKey, queryKeys.item('i1'), searchKey]) {
      expect(qc.getQueryState(key)?.isInvalidated).toBe(true);
    }
  });

  it('does not refetch while another press on the card is saving', async () => {
    const useful = deferred();
    const like = deferred();
    PUT.mockImplementation((_path, options: ReturnType<typeof params>) =>
      options.params.path.kind === 'like' ? like.promise : useful.promise,
    );
    const { qc, hook } = seed();
    const likeHook = hook('like');
    const usefulHook = hook('useful');

    act(() => usefulHook.current.mutate(true));
    act(() => likeHook.current.mutate(true));
    await waitFor(() => expect(PUT).toHaveBeenCalledTimes(2));
    act(() => like.reject(new Error('offline')));

    await waitFor(() => expect(likeHook.current.isError).toBe(true));
    expect(qc.getQueryState(allKey)?.isInvalidated).toBe(false);
    // 067: Saved is never patched, so the guard does not apply to it.
    expect(savedInvalidated(qc)).toEqual([true, true]);
  });

  it.each(['success', 'failure'])(
    'invalidates every Saved list once the change settles: %s',
    async (outcome) => {
      const request = deferred();
      PUT.mockReturnValue(request.promise);
      const { qc, hook } = seed();
      const like = hook('like');

      act(() => like.current.mutate(true));
      await waitFor(() => expect(PUT).toHaveBeenCalled());
      expect(savedInvalidated(qc)).toEqual([false, false]);

      act(() => {
        if (outcome === 'success') request.resolve({ count: 3, mine: true });
        else request.reject(new Error('offline'));
      });
      await waitFor(() => expect(savedInvalidated(qc)).toEqual([true, true]));
    },
  );

  it('patches a removal with DELETE', async () => {
    DELETE.mockReturnValue(deferred().promise);
    const mine = { ...before, useful: { count: 5, mine: true } };
    const { qc, hook } = seed(makeItem({ id: 'i1', reactions: mine }));
    const useful = hook('useful');

    act(() => useful.current.mutate(false));

    await waitFor(() => expect(DELETE).toHaveBeenCalledWith(path, params('useful')));
    expectEverywhere(qc, { ...before, useful: { count: 4, mine: false } });
  });

  it('leaves the count alone when `mine` does not change', async () => {
    PUT.mockReturnValue(deferred().promise);
    const mine = { ...before, like: { count: 2, mine: true } };
    const { qc, hook } = seed(makeItem({ id: 'i1', reactions: mine }));
    const like = hook('like');

    act(() => like.current.mutate(true));

    await waitFor(() => expect(PUT).toHaveBeenCalled());
    expectEverywhere(qc, mine);
  });

  it('stores the state the server answers', async () => {
    PUT.mockResolvedValue({ count: 7, mine: true });
    const { qc, hook } = seed();
    const like = hook('like');

    act(() => like.current.mutate(true));

    await waitFor(() => expect(like.current.isSuccess).toBe(true));
    expectEverywhere(qc, { ...before, like: { count: 7, mine: true } });
  });

  it('restores only the failed kind, keeping the other kind changed meanwhile', async () => {
    const likeRequest = deferred();
    PUT.mockImplementation((_path, { params }) =>
      params.path.kind === 'like' ? likeRequest.promise : Promise.resolve({ count: 6, mine: true }),
    );
    const { qc, hook } = seed();
    const like = hook('like');
    const useful = hook('useful');

    act(() => like.current.mutate(true));
    await waitFor(() => expect(PUT).toHaveBeenCalledTimes(1));
    act(() => useful.current.mutate(true));
    await waitFor(() => expect(useful.current.isSuccess).toBe(true));
    act(() => likeRequest.reject(new Error('offline')));
    await waitFor(() => expect(like.current.isError).toBe(true));

    expectEverywhere(qc, { ...before, useful: { count: 6, mine: true } });
  });

  it('leaves a card without `reactions` alone', async () => {
    const request = deferred();
    PUT.mockReturnValue(request.promise);
    const { qc, hook } = seed(makeItem({ id: 'i1' }));
    const like = hook('like');

    act(() => like.current.mutate(true));
    await waitFor(() => expect(PUT).toHaveBeenCalled());
    expectEverywhere(qc, undefined);

    act(() => request.resolve({ count: 1, mine: true }));
    await waitFor(() => expect(like.current.isSuccess).toBe(true));
    expectEverywhere(qc, undefined);
  });

  it('sends an add and a remove from two hooks in order, the last press winning', async () => {
    const add = deferred();
    const remove = deferred();
    PUT.mockReturnValue(add.promise);
    DELETE.mockReturnValue(remove.promise);
    const { qc, hook } = seed();
    const first = hook('like');
    const second = hook('like');

    act(() => first.current.mutate(true));
    await waitFor(() => expect(PUT).toHaveBeenCalled());
    act(() => second.current.mutate(false));
    await waitFor(() => expect(second.current.isPending).toBe(true));
    expect(DELETE).not.toHaveBeenCalled();

    act(() => add.resolve({ count: 3, mine: true }));
    await waitFor(() => expect(DELETE).toHaveBeenCalled());
    act(() => remove.resolve({ count: 2, mine: false }));
    await waitFor(() => expect(second.current.isSuccess).toBe(true));

    expectEverywhere(qc, before);
  });
});
