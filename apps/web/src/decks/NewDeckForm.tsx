import { useId, useState, type FormEvent, type ReactElement } from 'react';
import { useCreateDeck } from '../api/create-deck';
import { APP_COPY } from '../app/app-copy';
import { AdminError } from '../deck-admin/AdminError';
import { DECK_HEADER_COPY } from '../deck-header/deck-header-copy';
import { useFrameLanguage } from '../i18n/reader-frame';
import { Button } from '../ui/buttons/Button';
import { ButtonRow } from '../ui/buttons/ButtonRow';
import { deckHref } from '../ui/chip-order';
import { useNavigateHref } from '../ui/NavLink';

/**
 * D269: the deck list's new-deck form; it asks only for a name. The bottom bar's "New deck" opens
 * it (D279), Cancel calls `onClose`. A created deck opens on its settings, where members are invited.
 */
export function NewDeckForm({ onClose }: { onClose: () => void }): ReactElement {
  const baseId = useId();
  const create = useCreateDeck();
  const navigate = useNavigateHref();
  const [name, setName] = useState('');
  const language = useFrameLanguage();
  const copy = DECK_HEADER_COPY[language];

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim()) return;
    create.mutate(name, {
      onSuccess: (deck) => navigate(deckHref(deck.slug, 'settings')),
    });
  };

  const handleCancel = () => {
    create.reset();
    onClose();
  };

  return (
    <form
      className="card-editor new-deck"
      onSubmit={handleSubmit}
      aria-label={APP_COPY[language].newDeck}
    >
      <label htmlFor={`${baseId}-name`}>{copy.deckName}</label>
      <input
        id={`${baseId}-name`}
        value={name}
        autoFocus
        dir="auto"
        disabled={create.isPending}
        aria-invalid={create.isError || undefined}
        onChange={(event) => setName(event.currentTarget.value)}
      />
      {/* D592: AdminError is English; other languages get our own sentence */}
      {language === 'en' ? (
        <AdminError error={create.error} />
      ) : (
        create.isError && (
          <div className="form-error" role="alert">
            <p>{copy.createFailed}</p>
          </div>
        )
      )}
      <ButtonRow>
        <Button
          type="submit"
          icon="plus"
          label={create.isPending ? copy.creating : copy.createDeck}
          disabled={create.isPending || name.trim() === ''}
        />
        <Button
          icon="close"
          label={copy.cancel}
          variant="ghost"
          disabled={create.isPending}
          onClick={handleCancel}
        />
      </ButtonRow>
    </form>
  );
}
