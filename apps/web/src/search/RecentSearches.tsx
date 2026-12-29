import type { ReactElement } from 'react';
import { useFrameLanguage } from '../i18n/reader-frame';
import { SEARCH_COPY } from './search-copy';

/** Recent search chips; renders nothing when the list is empty. */
export function RecentSearches({
  items,
  onPick,
}: {
  items: readonly string[];
  onPick: (q: string) => void;
}): ReactElement | null {
  const copy = SEARCH_COPY[useFrameLanguage()];
  if (items.length === 0) {
    return null;
  }

  return (
    <section className="recent-searches" aria-label={copy.recentSearches}>
      <h2 className="recent-searches__title">{copy.recentSearches}</h2>
      <ul>
        {items.map((q) => (
          <li key={q}>
            <button type="button" className="recent-searches__item" onClick={() => onPick(q)}>
              <bdi>{q}</bdi>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
