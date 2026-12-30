import { useId, type ReactElement } from 'react';
import { LANGUAGES } from '@gobbit/shared/i18n';
import { useFrameLanguage } from '../i18n/reader-frame';
import { useReaderLanguage, useSetReaderLanguage } from '../i18n/reader-language';
import { SettingsSection } from './SettingsSection';
import { LANGUAGE_NAMES, SETTINGS_COPY } from './settings-copy';

/** D594: Settings → Language. Saved for the person, applied at once, also offline (D589). */
export function LanguageSection(): ReactElement {
  const copy = SETTINGS_COPY[useFrameLanguage()].language;
  const chosen = useReaderLanguage();
  const { mutate } = useSetReaderLanguage();
  const name = useId();
  const noteId = useId();

  return (
    <SettingsSection title={copy.title}>
      <fieldset className="segmented segmented--even" aria-describedby={noteId}>
        {/* The heading already shows these words. */}
        <legend className="visually-hidden">{copy.title}</legend>
        <div className="segmented__options">
          {LANGUAGES.map((value) => (
            <label key={value} className="segmented__option">
              <input
                type="radio"
                name={name}
                value={value}
                checked={chosen === value}
                onChange={() => mutate({ language: value })}
              />
              <span lang={value}>{LANGUAGE_NAMES[value]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <p id={noteId} className="muted">
        {copy.note}
      </p>
    </SettingsSection>
  );
}
