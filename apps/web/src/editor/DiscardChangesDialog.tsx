import { useId, useRef, type ReactElement } from 'react';
import { Button } from '../ui/buttons/Button';
import { ButtonRow } from '../ui/buttons/ButtonRow';
import { Sheet } from '../ui/sheet/Sheet';

const COPY = {
  title: 'Discard changes?',
  text: "Your changes to this card haven't been saved.",
  keep: 'Keep editing',
  discard: 'Discard',
};

export type DiscardCopy = typeof COPY;

/**
 * D202 / FR-006, FR-012: "Discard changes?" in the shared sheet (D304, 039): a native modal
 * dialog, so focus stays inside and the page behind is inert. Keep editing is focused on open;
 * Escape and the backdrop mean Keep editing; focus goes back to where it was. Mount it only while
 * asking.
 */
export function DiscardChangesDialog({
  onKeep,
  onDiscard,
  copy = COPY,
}: {
  onKeep: () => void;
  onDiscard: () => void;
  /** Wording for a screen that isn't about a card, or isn't in English. */
  copy?: DiscardCopy;
}): ReactElement {
  const keepRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  return (
    <Sheet labelledBy={titleId} describedBy={descriptionId} onClose={onKeep} initialFocus={keepRef}>
      <h2 id={titleId} className="sheet__title">
        {copy.title}
      </h2>
      <p id={descriptionId} className="sheet__text">
        {copy.text}
      </p>
      <ButtonRow className="sheet__actions">
        <Button ref={keepRef} icon="edit" label={copy.keep} onClick={onKeep} />
        <Button icon="trash" label={copy.discard} variant="danger" onClick={onDiscard} />
      </ButtonRow>
    </Sheet>
  );
}
