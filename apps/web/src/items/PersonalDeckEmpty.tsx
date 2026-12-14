import { useState, type ReactElement } from 'react';
import { NewDeckForm } from '../decks/NewDeckForm';
import { Button } from '../ui/buttons/Button';
import { ButtonLink } from '../ui/buttons/ButtonLink';
import { useFrameLanguage } from '../i18n/reader-frame';
import { EmptyState } from '../ui/StatusViews';
import { ITEMS_COPY } from './items-copy';

/** D543: the empty own deck explains itself and offers adding a card or starting a shared deck. */
export function PersonalDeckEmpty(): ReactElement {
  const copy = ITEMS_COPY[useFrameLanguage()];
  const [creating, setCreating] = useState(false);
  return (
    <EmptyState
      title={copy.ownDeck}
      action={
        creating ? (
          <NewDeckForm onClose={() => setCreating(false)} />
        ) : (
          <>
            <ButtonLink href="/d/me/new" icon="plus" label={copy.addCard} />
            <Button
              icon="share"
              label={copy.startDeck}
              variant="ghost"
              onClick={() => setCreating(true)}
            />
          </>
        )
      }
    >
      {copy.ownDeckBody}
    </EmptyState>
  );
}
