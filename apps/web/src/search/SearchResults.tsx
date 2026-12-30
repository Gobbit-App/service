import type { ReactElement } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Category } from '@gobbit/shared';
import { isNetworkError } from '../api/network-state';
import { searchQuery } from '../api/queries';
import { useFrameLanguage } from '../i18n/reader-frame';
import { Card } from '../cards/Card';
import { EmptyState, ErrorState, LoadingState } from '../ui/StatusViews';
import { RecentSearches } from './RecentSearches';
import { ResultTag } from './ResultTag';
import { SEARCH_COPY } from './search-copy';

/** D79: deck search results with recent searches, offline and error states. */
export function SearchResults({
  deckSlug,
  q,
  categories,
  online,
  recent,
  onPickRecent,
}: {
  deckSlug: string;
  q: string;
  categories: readonly Category[];
  online: boolean;
  recent: readonly string[];
  onPickRecent: (q: string) => void;
}): ReactElement {
  const copy = SEARCH_COPY[useFrameLanguage()];
  const query = useQuery(searchQuery(deckSlug, q));
  const { data, error, isError, isPending, isPlaceholderData, refetch } = query;

  if (q.trim().length === 0) {
    if (recent.length === 0) {
      return <EmptyState title={copy.searchThisDeck}>{copy.typeHint}</EmptyState>;
    }
    return <RecentSearches items={recent} onPick={onPickRecent} />;
  }

  if (!online || (isError && isNetworkError(error))) {
    return (
      <>
        <EmptyState title={copy.needsConnection}>{copy.offlineHint}</EmptyState>
        <RecentSearches items={recent} onPick={onPickRecent} />
      </>
    );
  }

  if (isPending) {
    return <LoadingState label={copy.searching} />;
  }

  if (isError && !data) {
    return <ErrorState message={copy.searchFailed} onRetry={() => void refetch()} />;
  }

  const hits = data?.data ?? [];
  if (hits.length === 0) {
    return <EmptyState title={copy.noMatch(q)}>{copy.noMatchHint}</EmptyState>;
  }

  return (
    <ol className="search-results" aria-busy={isPlaceholderData}>
      {hits.map((hit) => (
        <li className="search-hit" key={hit.item.id}>
          <ResultTag why={hit.why} />
          <Card item={hit.item} deckSlug={deckSlug} categories={categories} highlight={q} />
        </li>
      ))}
    </ol>
  );
}
