import type { ReactElement } from 'react';
import { searchModes, type SearchMode } from '@gobbit/shared/search';
import { useFrameLanguage } from '../i18n/reader-frame';
import { SEARCH_COPY } from './search-copy';

/** Search ↔ Ask switch on the search screen; only rendered when Ask is configured (D79). */
export function ModeToggle({
  mode,
  onChange,
}: {
  mode: SearchMode;
  onChange: (mode: SearchMode) => void;
}): ReactElement {
  const copy = SEARCH_COPY[useFrameLanguage()];
  return (
    <div className="mode-toggle" role="group" aria-label={copy.searchMode}>
      {searchModes.map((m) => (
        <button
          key={m}
          type="button"
          className="mode-toggle__option"
          aria-pressed={m === mode}
          onClick={() => {
            if (m !== mode) onChange(m);
          }}
        >
          {copy[m]}
        </button>
      ))}
    </div>
  );
}
