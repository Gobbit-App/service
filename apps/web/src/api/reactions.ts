import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { Item, SearchResponse } from '@gobbit/shared';
import type { ReactionKind, ReactionState } from '@gobbit/shared/reactions';
import { api, unwrap } from './client';
import { patchItemInPages, type PagesData } from './favorite-cache';
import { queryKeys, SEARCH_KEY } from './query-keys';

/** Replaces one kind on every cached copy of the card: lists, card query and search results. */
function patchReaction(
  qc: QueryClient,
  itemId: string,
  kind: ReactionKind,
  update: (state: ReactionState) => ReactionState,
): void {
  const patch = (item: Item): Item =>
    item.id === itemId && item.reactions
      ? { ...item, reactions: { ...item.reactions, [kind]: update(item.reactions[kind]) } }
      : item;

  qc.setQueriesData<PagesData>({ queryKey: queryKeys.itemLists }, (data) =>
    patchItemInPages(data, itemId, patch),
  );
  qc.setQueryData<Item>(queryKeys.item(itemId), (item) => item && patch(item));
  qc.setQueriesData<SearchResponse>(
    { queryKey: [SEARCH_KEY] },
    (data) =>
      data && { ...data, data: data.data.map((hit) => ({ ...hit, item: patch(hit.item) })) },
  );
}

/** D666: adds (`true`) or removes the caller's reaction of one kind, optimistically. */
export function useSetReaction(itemId: string, kind: ReactionKind) {
  const qc = useQueryClient();
  const mutationKey = ['reaction', itemId];
  return useMutation({
    mutationKey,
    // Presses of one button on two surfaces are sent in order.
    scope: { id: `reaction:${itemId}:${kind}` },
    mutationFn: (mine: boolean): Promise<ReactionState> => {
      const params = { params: { path: { id: itemId, kind } } };
      return unwrap(
        mine
          ? api.PUT('/items/{id}/reactions/{kind}', params)
          : api.DELETE('/items/{id}/reactions/{kind}', params),
      );
    },
    onMutate: async (mine) => {
      // A first load has nothing to patch, and cancelling it would leave it idle.
      await Promise.all(
        [queryKeys.itemLists, queryKeys.item(itemId), [SEARCH_KEY]].map((queryKey) =>
          qc.cancelQueries({ queryKey, predicate: (query) => query.state.data !== undefined }),
        ),
      );
      let previous: ReactionState | undefined;
      patchReaction(qc, itemId, kind, (state) => {
        previous ??= state;
        return state.mine === mine ? state : { count: state.count + (mine ? 1 : -1), mine };
      });
      return { previous };
    },
    onSuccess: (state) => patchReaction(qc, itemId, kind, () => state),
    // Not returned: a pending refetch would hold up the next press in this scope.
    onSettled: () => void qc.invalidateQueries({ queryKey: queryKeys.saved }),
    onError: (_error, _mine, context) => {
      const previous = context?.previous;
      if (previous) patchReaction(qc, itemId, kind, () => previous);
      // After two failed presses the rollback is itself a guess, so let the server's state win.
      // Not while another press on this card is saving: a refetch could land over its answer.
      if (qc.isMutating({ mutationKey }) > 1) return;
      for (const queryKey of [queryKeys.itemLists, queryKeys.item(itemId), [SEARCH_KEY]]) {
        void qc.invalidateQueries({ queryKey });
      }
    },
  });
}
