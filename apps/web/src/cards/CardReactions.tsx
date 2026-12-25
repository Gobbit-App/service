import { useLayoutEffect, useRef, type ReactElement, type RefObject } from 'react';
import type { Item } from '@gobbit/shared';
import type { ReactionKind, ReactionState } from '@gobbit/shared/reactions';
import { useOnline } from '../api/offline';
import { useSetReaction } from '../api/reactions';
import { useFrameLanguage } from '../i18n/reader-frame';
import { Button } from '../ui/buttons/Button';
import type { IconName } from '../ui/icons/Icon';
import { UI_COPY } from '../ui/ui-copy';
import { CARD_COPY } from './card-copy';

function ReactionButton({
  itemId,
  kind,
  icon,
  state,
}: {
  itemId: string;
  kind: ReactionKind;
  icon: IconName;
  state: ReactionState;
}): ReactElement {
  const frame = useFrameLanguage();
  const online = useOnline();
  const set = useSetReaction(itemId, kind);
  return (
    <Button
      variant="ghost"
      icon={icon}
      label={CARD_COPY[frame][kind]}
      count={state.count}
      pressed={state.mine}
      disabledReason={online ? null : UI_COPY[frame].offlineReason}
      // Ignored rather than disabled while saving, so focus stays (D666).
      onClick={() => {
        if (!set.isPending) set.mutate(!state.mine);
      }}
    />
  );
}

/** Buttons never wrap: when the labelled row doesn't fit, both drop to icon and count. */
function useFitLabels(ref: RefObject<HTMLDivElement | null>): void {
  // Every render: a new count or language changes the buttons without resizing the row.
  useLayoutEffect(() => {
    const row = ref.current;
    if (!row) return;
    const buttons = [...row.children] as HTMLElement[];
    const fit = () => {
      // Always measured with labels shown, or a compact row would "fit" and flap.
      row.classList.remove('card__reactions--compact');
      // Not scrollWidth: the offline tip overflows the row without the buttons doing so.
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
      const needed = buttons.reduce((sum, b) => sum + b.offsetWidth, gap * (buttons.length - 1));
      row.classList.toggle('card__reactions--compact', needed > row.clientWidth);
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(fit);
    // The buttons too: fonts load late.
    for (const element of [row, ...buttons]) observer.observe(element);
    return () => observer.disconnect();
  });
}

/** D665: Like and Useful. The DTO carries `reactions` only for people who may react (D661). */
export function CardReactions({ item }: { item: Item }): ReactElement | null {
  const copy = CARD_COPY[useFrameLanguage()];
  const row = useRef<HTMLDivElement>(null);
  useFitLabels(row);
  if (!item.reactions || item.status !== 'published') return null;
  return (
    <div ref={row} className="card__reactions" role="group" aria-label={copy.reactions}>
      <ReactionButton itemId={item.id} kind="like" icon="thumb-up" state={item.reactions.like} />
      <ReactionButton
        itemId={item.id}
        kind="useful"
        icon="lightbulb"
        state={item.reactions.useful}
      />
    </div>
  );
}
