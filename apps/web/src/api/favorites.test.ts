import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { Item } from '@gobbit/shared';
import { createElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { makeItem } from '../test/fixtures';
import type { PagesData } from './favorite-cache';
import { queryKeys } from './query-keys';

const { POST, DELETE } = vi.hoisted(() => ({ POST: vi.fn(), DELETE: vi.fn() }));
vi.mock('./client', () => ({ api: { POST, DELETE }, unwrap: (request: unknown) => request }));
const { applyFavorite, rollbackFavorite, useToggleFavorite } = await import('./favorites');

const savedKeys = [
  [...queryKeys.saved, 'all'],
  [...queryKeys.saved, 'favorite'],
];

const allKey = queryKeys.items('family', { kind: 'all' });
const favKey = queryKeys.items('family', { kind: 'favorites' });

const pages = (...items: Item[]): PagesData => ({
  pages: [{ data: items, nextCursor: null }],
  pageParams: [null],
});

function seed() {
  const qc = new QueryClient();
  const item = makeItem({ id: 'i1', isFavorite: true });
  const other = makeItem({ id: 'i2', isFavorite: false });
  qc.setQueryData(allKey, pages(item, other));
  qc.setQueryData(favKey, pages(item));
  qc.setQueryData(queryKeys.item('i1'), item);
  return qc;
}

describe('applyFavorite', () => {
  it('unfavoriting flips the flag and drops the card from favorites lists', async () => {
    const qc = seed();
    await applyFavorite(qc, { itemId: 'i1', isFavorite: false });

    expect(qc.getQueryData<PagesData>(allKey)!.pages[0].data[0].isFavorite).toBe(false);
    expect(qc.getQueryData<PagesData>(favKey)!.pages[0].data).toHaveLength(0);
    expect(qc.getQueryData<Item>(queryKeys.item('i1'))!.isFavorite).toBe(false);
  });

  it('favoriting flips the flag without inserting into favorites lists', async () => {
    const qc = seed();
    await applyFavorite(qc, { itemId: 'i2', isFavorite: true });

    expect(qc.getQueryData<PagesData>(allKey)!.pages[0].data[1].isFavorite).toBe(true);
    expect(qc.getQueryData<PagesData>(favKey)!.pages[0].data.map((i) => i.id)).toEqual(['i1']);
  });

  it('rollback restores every touched query', async () => {
    const qc = seed();
    const before = qc.getQueryData(favKey);
    const snapshot = await applyFavorite(qc, { itemId: 'i1', isFavorite: false });

    rollbackFavorite(qc, 'i1', snapshot);

    expect(qc.getQueryData(favKey)).toEqual(before);
    expect(qc.getQueryData<Item>(queryKeys.item('i1'))!.isFavorite).toBe(true);
  });
});

describe('useToggleFavorite and Saved (067)', () => {
  it.each(['success', 'failure'])(
    'invalidates every Saved list once the change settles: %s',
    async (outcome) => {
      let settle!: () => void;
      POST.mockReturnValue(
        new Promise<void>((resolve, reject) => {
          settle = () => (outcome === 'success' ? resolve() : reject(new Error('offline')));
        }),
      );
      const qc = seed();
      for (const key of savedKeys) qc.setQueryData(key, pages());
      const invalidated = () => savedKeys.map((key) => qc.getQueryState(key)?.isInvalidated);
      const wrapper = ({ children }: { children: ReactNode }) =>
        createElement(QueryClientProvider, { client: qc }, children);
      const { result } = renderHook(() => useToggleFavorite(), { wrapper });

      act(() => result.current.mutate({ itemId: 'i2', isFavorite: true }));
      await waitFor(() => expect(POST).toHaveBeenCalled());
      expect(invalidated()).toEqual([false, false]);

      act(() => settle());
      await waitFor(() => expect(invalidated()).toEqual([true, true]));
    },
  );
});
