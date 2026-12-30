import type { Item } from '@gobbit/shared';
import type { Language } from '@gobbit/shared/i18n';
import { useLinkCheck, type LinkCheckAction } from '../api/link-checks';
import { lifecycleErrorMessage } from '../api/problem-messages';
import { linkHealthText } from '../cards/LinkHealthBadge';
import { ITEMS_COPY } from './items-copy';
import { useFrameLanguage } from '../i18n/reader-frame';
import { showToast } from '../ui/toast-store';

// English for callers not yet keyed by language (cards/); keyed copy lives in ITEMS_COPY
export const LINK_CHECK_LABEL: Record<LinkCheckAction, string> = ITEMS_COPY.en.linkCheckLabel;

/** The toast after a check: the new flag, or that the link looks fine now. */
export function checkedMessage(item: Item, language: Language = 'en'): string {
  const copy = ITEMS_COPY[language];
  return item.linkHealth
    ? copy.stillFlagged(linkHealthText(item.linkHealth.status, language))
    : copy.linkFine;
}

/** D165: Check again / Dismiss for a flagged link card (the caller gates on `linkCheckActions`). */
export function useLinkCheckRun(
  item: Item,
  deckSlug: string,
): { run: (action: LinkCheckAction) => void; isPending: boolean } {
  const frame = useFrameLanguage();
  const copy = ITEMS_COPY[frame];
  const mutation = useLinkCheck(deckSlug);

  function run(action: LinkCheckAction): void {
    mutation
      .mutateAsync({ item, action })
      .then((next) =>
        showToast({
          message: action === 'check' ? checkedMessage(next, frame) : copy.noteDismissed,
        }),
      )
      .catch((error: unknown) =>
        showToast({ message: lifecycleErrorMessage(error, copy.linkCheckFailed[action], frame) }),
      );
  }

  return { run, isPending: mutation.isPending };
}
