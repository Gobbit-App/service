import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { Item } from '@gobbit/shared';
import { api, unwrap } from './client';
import { queryKeys } from './query-keys';

export type SurveyResponseBody = { choices: number[]; other?: string };

/** `POST /items/{id}/survey-response` (201 with the Item). Puts the card in the cache and refreshes the deck lists. */
export async function submitSurveyResponse(
  qc: QueryClient,
  deckSlug: string,
  itemId: string,
  body: SurveyResponseBody,
): Promise<Item> {
  const next = await unwrap(
    api.POST('/items/{id}/survey-response', { params: { path: { id: itemId } }, body }),
  );
  qc.setQueryData(queryKeys.item(itemId), next);
  await qc.invalidateQueries({ queryKey: queryKeys.deckItemLists(deckSlug) });
  return next;
}

export function useSurveyResponseMutation(deckSlug: string, itemId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: SurveyResponseBody) => submitSurveyResponse(qc, deckSlug, itemId, body),
  });
}
