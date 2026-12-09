import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import type { WaitingDeckList } from '@gobbit/shared';
import { api, unwrap } from '../api/client';
import { queryKeys } from '../api/query-keys';

/** 060: `GET /admin/decks/waiting`; never persisted (see `persist.ts`). */
export const waitingDecksQuery = () =>
  queryOptions({
    queryKey: queryKeys.adminWaitingDecks,
    queryFn: ({ signal }): Promise<WaitingDeckList> =>
      unwrap(api.GET('/admin/decks/waiting', { signal })),
    refetchOnWindowFocus: 'always',
  });

/** Hand a waiting deck to one of its members, or delete it; either way it leaves the list. */
export function useWaitingDeckActions() {
  const qc = useQueryClient();
  const onSettled = () => qc.invalidateQueries({ queryKey: queryKeys.adminWaitingDecks });
  return {
    makeOwner: useMutation({
      mutationFn: ({ id, userId }: { id: string; userId: string }): Promise<void> =>
        unwrap(api.PUT('/admin/decks/{id}/owner', { params: { path: { id } }, body: { userId } })),
      onSettled,
    }),
    remove: useMutation({
      mutationFn: (id: string): Promise<void> =>
        unwrap(api.DELETE('/admin/decks/{id}', { params: { path: { id } } })),
      onSettled,
    }),
  };
}
