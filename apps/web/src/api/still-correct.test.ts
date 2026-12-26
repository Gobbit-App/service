import { QueryClientProvider, useInfiniteQuery } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeItem } from '../test/fixtures';
import { testQueryClient } from '../test/render';
import { currentToast, dismissToast } from '../ui/toast-store';
import { queryKeys } from './query-keys';

vi.mock('./client', () => import('../test/api-mock').then((m) => m.clientModule));
const { respond, requests } = await import('../test/api-mock');
const { itemsQuery } = await import('./queries');
const { useStillCorrect } = await import('./still-correct');

const card = makeItem({ id: 'i1' });
const marked = { ...card, lastCheckedAt: '2026-03-01T00:00:00.000Z' };

function setup() {
  const queryClient = testQueryClient();
  queryClient.setQueryData(queryKeys.item('i1'), card);
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const { result } = renderHook(() => useStillCorrect('family'), {
    wrapper: ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children),
  });
  return { queryClient, invalidate, result };
}

describe('useStillCorrect', () => {
  beforeEach(() => {
    requests.mockClear();
    respond.mockReset();
  });
  afterEach(() => {
    const toast = currentToast();
    if (toast) dismissToast(toast.id);
  });

  it('updates the open card and refreshes the lists', async () => {
    respond.mockResolvedValue(marked);
    const { queryClient, invalidate, result } = setup();
    act(() => result.current.mutate(card));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(requests).toHaveBeenCalledWith('POST /items/{id}/still-correct', {
      params: { path: { id: 'i1' } },
    });
    expect(queryClient.getQueryData(queryKeys.item('i1'))).toEqual(marked);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.itemLists });
    // /saved holds its own cache
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.saved });
    expect(currentToast()?.message).toBe('Marked as still correct');
  });

  it('takes the card out of an open "Cards to check" list without a reload', async () => {
    let checked = false;
    respond.mockImplementation((route: string) => {
      if (route.startsWith('POST')) {
        checked = true;
        return Promise.resolve(marked);
      }
      return Promise.resolve({ data: checked ? [] : [card], nextCursor: null });
    });
    const queryClient = testQueryClient();
    const { result } = renderHook(
      () => ({
        list: useInfiniteQuery(itemsQuery('family', { kind: 'to-check' })),
        mark: useStillCorrect('family'),
      }),
      {
        wrapper: ({ children }: { children: ReactNode }) =>
          createElement(QueryClientProvider, { client: queryClient }, children),
      },
    );
    await waitFor(() => expect(result.current.list.data?.pages[0]?.data).toHaveLength(1));
    act(() => result.current.mark.mutate(card));
    await waitFor(() => expect(result.current.list.data?.pages[0]?.data).toEqual([]));
  });

  it('shows the usual message on failure and changes nothing', async () => {
    respond.mockRejectedValue(new Error('offline'));
    const { queryClient, invalidate, result } = setup();
    act(() => result.current.mutate(card));
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(currentToast()?.message).toMatch(/^Couldn't mark the card as still correct\./);
    expect(queryClient.getQueryData(queryKeys.item('i1'))).toEqual(card);
    expect(invalidate).not.toHaveBeenCalled();
  });
});
