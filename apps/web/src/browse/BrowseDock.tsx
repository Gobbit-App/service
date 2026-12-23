import { useQuery } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import type { Item } from '@gobbit/shared';
import { deckQuery } from '../api/queries';
import { CardActionBar } from '../cards/CardActionBar';
import { CardBar, ReaderActions } from '../cards/CardBar';
import { useFrameLanguage } from '../i18n/reader-frame';
import { IconButton } from '../ui/buttons/IconButton';
import { BROWSE_COPY } from './browse-copy';

/**
 * D249/D329: the floating dock: Previous card · the current card's actions (D213, as in the
 * list) · Full view · Next card. Every move has a button, so no gesture is ever required;
 * a double tap on Previous/Next jumps to the first/last card.
 */
export function BrowseDock({
  item,
  deckSlug,
  onPrevCard,
  onNextCard,
  onOpenFull,
}: {
  item: Item;
  deckSlug: string;
  /** Null when there is no previous card. */
  onPrevCard: ((toEdge?: boolean) => void) | null;
  /** Null when there is nothing after this card. */
  onNextCard: ((toEdge?: boolean) => void) | null;
  onOpenFull: () => void;
}): ReactElement {
  const copy = BROWSE_COPY[useFrameLanguage()];
  const deck = useQuery(deckQuery(deckSlug)).data;
  return (
    <div className="browse-dock">
      <IconButton
        icon="arrow-up"
        label={copy.previousCard}
        className="browse-dock__step"
        disabledReason={onPrevCard ? null : copy.firstCard}
        onClick={(e) => onPrevCard?.(e.detail > 1)}
      />
      <div className="browse-dock__actions">
        {deck ? (
          <CardActionBar item={item} deckSlug={deckSlug} role={deck.role} deck={deck} />
        ) : (
          <CardBar>
            <ReaderActions item={item} />
          </CardBar>
        )}
      </div>
      <IconButton
        icon="expand"
        label={copy.fullView}
        className="browse-dock__step"
        onClick={onOpenFull}
      />
      <IconButton
        icon="arrow-down"
        label={copy.nextCard}
        className="browse-dock__step"
        disabledReason={onNextCard ? null : copy.lastCard}
        onClick={(e) => onNextCard?.(e.detail > 1)}
      />
    </div>
  );
}
