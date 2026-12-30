import type { Item } from '@gobbit/shared';
import { canMuteEvent, useEventMute } from '../api/event-mute';
import { lifecycleErrorMessage } from '../api/problem-messages';
import { useFrameLanguage } from '../i18n/reader-frame';
import type { IconName } from '../ui/icons/Icon';
import { showToast } from '../ui/toast-store';
import { EVENT_CARD_COPY } from './event-card-copy';

export interface EventMuteToggle {
  label: string;
  icon: IconName;
  toggle: () => void;
}

/**
 * D364: Mute/Unmute for an event that would notify the caller; null when it doesn't apply. The
 * caller disables it offline.
 */
export function useEventMuteToggle(item: Item, deckSlug: string): EventMuteToggle | null {
  const mutation = useEventMute(deckSlug);
  const frame = useFrameLanguage();
  const copy = EVENT_CARD_COPY[frame];
  if (!canMuteEvent(item)) return null;
  const muted = item.event?.muted === true;

  function toggle(): void {
    if (mutation.isPending) return;
    mutation
      .mutateAsync({ item, muted: !muted })
      .then(() => showToast({ message: muted ? copy.unmuted : copy.muted }))
      .catch((error: unknown) =>
        showToast({
          message: lifecycleErrorMessage(error, muted ? copy.unmuteFailed : copy.muteFailed, frame),
        }),
      );
  }

  return {
    label: muted ? copy.unmute : copy.mute,
    icon: muted ? 'bell' : 'bell-off',
    toggle,
  };
}
