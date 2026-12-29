import { useId, useState, type FormEvent, type ReactElement } from 'react';
import type { Deck, IngestTokenCreated } from '@gobbit/shared';
import { INGEST_TOKEN_LABEL_MAX } from '@gobbit/shared/ingest-constants';
import { useCreateIngestToken } from '../api/ingest-tokens';
import { problemMessages } from '../api/problem-messages';
import { useFrameLanguage } from '../i18n/reader-frame';
import { SETTINGS_COPY } from './settings-copy';
import { Button } from '../ui/buttons/Button';

/** D99: label + optional deck binding; the created token goes to `onCreated` (shown once). */
export function NewTokenForm({
  decks,
  disabled,
  onCreated,
}: {
  decks: readonly Deck[];
  disabled: boolean;
  onCreated: (created: IngestTokenCreated) => void;
}): ReactElement {
  const language = useFrameLanguage();
  const copy = SETTINGS_COPY[language].tokens;
  const baseId = useId();
  const create = useCreateIngestToken();
  const [label, setLabel] = useState('');
  const [deckId, setDeckId] = useState('');

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = label.trim();
    if (!trimmed) return;
    create.mutate(deckId ? { label: trimmed, deckId } : { label: trimmed }, {
      onSuccess: (created) => {
        setLabel('');
        setDeckId('');
        onCreated(created);
      },
    });
  };

  return (
    <form className="card-editor token-form" onSubmit={handleSubmit}>
      <label htmlFor={`${baseId}-label`}>{copy.name}</label>
      <input
        id={`${baseId}-label`}
        value={label}
        maxLength={INGEST_TOKEN_LABEL_MAX}
        placeholder={copy.namePlaceholder}
        onChange={(event) => setLabel(event.currentTarget.value)}
      />

      <label htmlFor={`${baseId}-deck`}>{copy.sharesGoTo}</label>
      <select
        id={`${baseId}-deck`}
        value={deckId}
        onChange={(event) => setDeckId(event.currentTarget.value)}
      >
        <option value="">{copy.unbound}</option>
        {decks.map((deck) => (
          <option key={deck.id} value={deck.id}>
            {deck.name}
          </option>
        ))}
      </select>

      {create.isError && (
        <div className="form-error" role="alert">
          {(language === 'en' ? problemMessages(create.error) : [copy.createFailed]).map(
            (message) => (
              <p key={message}>{message}</p>
            ),
          )}
        </div>
      )}

      <Button
        type="submit"
        icon="key"
        label={create.isPending ? copy.creating : copy.create}
        disabled={disabled || create.isPending || label.trim() === ''}
      />
    </form>
  );
}
