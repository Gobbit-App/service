import type { ReactElement } from 'react';
import type { Item } from '@gobbit/shared';
import type { ReactionKind, ReactionState } from '@gobbit/shared/reactions';
import { useOnline } from '../api/offline';
import { useSetReaction } from '../api/reactions';
import { useFrameLanguage } from '../i18n/reader-frame';
import { Button } from '../ui/buttons/Button';
import { ButtonRow } from '../ui/buttons/ButtonRow';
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

/** D665: Like and Useful. The DTO carries `reactions` only for people who may react (D661). */
export function CardReactions({ item }: { item: Item }): ReactElement | null {
  const copy = CARD_COPY[useFrameLanguage()];
  if (!item.reactions || item.status !== 'published') return null;
  return (
    <ButtonRow className="card__reactions" role="group" aria-label={copy.reactions}>
      <ReactionButton itemId={item.id} kind="like" icon="thumb-up" state={item.reactions.like} />
      <ReactionButton
        itemId={item.id}
        kind="useful"
        icon="lightbulb"
        state={item.reactions.useful}
      />
    </ButtonRow>
  );
}
