import { infiniteQueryOptions } from '@tanstack/react-query';
import type { SavedLabel, SavedPage } from '@gobbit/shared/saved';
import { api, unwrap } from './client';
import { queryKeys } from './query-keys';

/** D674: large, because a refetch asks again for every loaded page, one after the other. */
export const SAVED_PAGE_SIZE = 50;

/** 067: `GET /me/saved`, one list per label; no label is "All". */
export const savedQuery = (label?: SavedLabel) =>
  infiniteQueryOptions({
    queryKey: [...queryKeys.saved, label ?? 'all'],
    queryFn: ({ pageParam, signal }): Promise<SavedPage> =>
      unwrap(
        api.GET('/me/saved', {
          params: { query: { label, cursor: pageParam ?? undefined, limit: SAVED_PAGE_SIZE } },
          signal,
        }),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    // D674: a mark made on a deck's own domain never reaches this cache.
    refetchOnMount: 'always',
  });
