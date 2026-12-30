import { useId, useRef, useState, type FormEvent, type ReactElement, type Ref } from 'react';
import { useFrameLanguage } from '../i18n/reader-frame';
import { readRecentSearches } from '../search/recent-searches';
import { RecentSearches } from '../search/RecentSearches';
import { SEARCH_COPY } from '../search/search-copy';
import { Sheet } from '../ui/sheet/Sheet';
import { DECK_HEADER_COPY } from './deck-header-copy';

/** The search field shared by the sheet and the search page: Enter runs a non-blank, trimmed query. */
export function SearchBox({
  initialQuery,
  onSearch,
  inputRef,
  autoFocus,
}: {
  initialQuery: string;
  onSearch: (q: string) => void;
  inputRef?: Ref<HTMLInputElement>;
  autoFocus?: boolean;
}): ReactElement {
  const [value, setValue] = useState(initialQuery);
  const language = useFrameLanguage();

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const q = value.trim();
    if (q) onSearch(q);
  };

  return (
    <form role="search" className="search-box" onSubmit={submit}>
      <input
        ref={inputRef}
        type="search"
        className="search-box__input"
        dir={value ? 'auto' : undefined}
        aria-label={SEARCH_COPY[language].searchThisDeck}
        placeholder={DECK_HEADER_COPY[language].searchPlaceholder}
        enterKeyHint="search"
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
    </form>
  );
}

/**
 * D382: deck search opens in a sheet (from the bottom on phones): the search box, focused, and the
 * deck's recent searches when there are any. Enter or a picked recent search runs the search.
 */
export function SearchSheet({
  deckSlug,
  initialQuery,
  onSearch,
  onClose,
}: {
  deckSlug: string;
  /** The query on screen (search results), so it can be refined; '' elsewhere. */
  initialQuery: string;
  /** Called with a non-blank, trimmed query. */
  onSearch: (q: string) => void;
  onClose: () => void;
}): ReactElement {
  const titleId = useId();
  const language = useFrameLanguage();
  const input = useRef<HTMLInputElement>(null);
  // Read once per opening: the list only changes when a search runs, which closes the sheet.
  const [recent] = useState(() => readRecentSearches(deckSlug));

  return (
    <Sheet
      labelledBy={titleId}
      onClose={onClose}
      initialFocus={input}
      className="search-sheet"
      closeLabel={DECK_HEADER_COPY[language].closeSearch}
    >
      <h2 id={titleId} className="sheet__title">
        {SEARCH_COPY[language].search}
      </h2>
      <SearchBox initialQuery={initialQuery} onSearch={onSearch} inputRef={input} />
      <RecentSearches items={recent} onPick={onSearch} />
    </Sheet>
  );
}
