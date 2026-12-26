import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Item } from '@gobbit/shared';
import { useFrameLanguage } from '../i18n/reader-frame';
import { ITEMS_COPY } from '../items/items-copy';
import { showToast } from '../ui/toast-store';
import { api, unwrap } from './client';
import { lifecycleErrorMessage } from './problem-messages';
import { queryKeys } from './query-keys';
import { applyUpdatedItem } from './update-item';

/** `POST /items/{id}/still-correct` (069); the toasts live here so they outlast a card that leaves its list. */
export function useStillCorrect(deckSlug: string) {
  const qc = useQueryClient();
  const frame = useFrameLanguage();
  const copy = ITEMS_COPY[frame];
  return useMutation({
    mutationFn: (item: Item): Promise<Item> =>
      unwrap(api.POST('/items/{id}/still-correct', { params: { path: { id: item.id } } })),
    onSuccess: (next) => {
      showToast({ message: copy.stillCorrectDone });
      return Promise.all([
        applyUpdatedItem(qc, deckSlug, next),
        qc.invalidateQueries({ queryKey: queryKeys.saved }),
      ]);
    },
    onError: (error) => {
      showToast({ message: lifecycleErrorMessage(error, copy.stillCorrectFailed, frame) });
    },
  });
}
