import { useState, type ReactElement } from 'react';
import { NewDeckForm } from '../decks/NewDeckForm';
import { Button } from '../ui/buttons/Button';
import { ButtonLink } from '../ui/buttons/ButtonLink';
import { EmptyState } from '../ui/StatusViews';

/** D543: the empty own deck explains itself and offers adding a card or starting a shared deck. */
export function PersonalDeckEmpty(): ReactElement {
  const [creating, setCreating] = useState(false);
  return (
    <EmptyState
      title="Your own deck"
      action={
        creating ? (
          <NewDeckForm onClose={() => setCreating(false)} />
        ) : (
          <>
            <ButtonLink href="/d/me/new" icon="plus" label="Add a card" />
            <Button
              icon="share"
              label="Start a deck to share"
              variant="ghost"
              onClick={() => setCreating(true)}
            />
          </>
        )
      }
    >
      Only you see the cards you keep here. Save notes, links and lists for yourself, or start a
      deck to share with others.
    </EmptyState>
  );
}
