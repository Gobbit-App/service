import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { Item } from '@gobbit/shared';
import type { Language } from '@gobbit/shared/i18n';
import { isApiError } from '../api/api-error';
import { api, unwrap } from '../api/client';
import type { PagesData } from '../api/favorite-cache';
import { invalidateAfterLifecycle, nextListData } from '../api/item-lifecycle';
import { lifecycleErrorMessage } from '../api/problem-messages';
import { queryKeys, type ItemFilter } from '../api/query-keys';
import { useFrameLanguage } from '../i18n/reader-frame';
import { showToast } from '../ui/toast-store';
import { REMINDER_COPY } from './reminder-copy';

export type DismissInput = { done: boolean; resolution?: string };

export function dismissErrorMessage(err: unknown, language: Language): string {
  const copy = REMINDER_COPY[language];
  const own = isApiError(err) && err.problem?.type ? copy.types[err.problem.type] : undefined;
  return own ?? lifecycleErrorMessage(err, copy.failed, language);
}

/** Puts the dismissed (archived) card into every cached list of its deck and its detail cache. */
export function applyDismissed(qc: QueryClient, deckSlug: string, next: Item): void {
  for (const [key, data] of qc.getQueriesData<PagesData>({
    queryKey: queryKeys.deckItemLists(deckSlug),
  })) {
    const filter = key[2] as ItemFilter | undefined;
    if (filter) qc.setQueryData(key, nextListData(filter, data, next));
  }
  qc.setQueryData(queryKeys.item(next.id), next);
}

/**
 * D294: `POST /items/{id}/dismiss`. Not optimistic: the server decides who wins when two people
 * dismiss at once, and the losing side sees why. Lists and the card refresh afterwards.
 */
export function useDismiss(item: Item, deckSlug: string) {
  const qc = useQueryClient();
  const copy = REMINDER_COPY[useFrameLanguage()];
  return useMutation({
    mutationFn: (input: DismissInput) =>
      unwrap(
        api.POST('/items/{id}/dismiss', {
          params: { path: { id: item.id } },
          body: input,
        }),
      ),
    onSuccess: (next: Item, input) => {
      applyDismissed(qc, deckSlug, next);
      showToast({ message: input.done ? copy.markedDone : copy.dismissed });
    },
    onSettled: () => invalidateAfterLifecycle(qc, { item, deckSlug }),
  });
}
