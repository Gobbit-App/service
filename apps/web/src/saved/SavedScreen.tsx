import { useEffect, useRef, type ReactElement } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import type { SavedCard, SavedLabel } from '@gobbit/shared/saved';
import { isNetworkError } from '../api/network-state';
import { useOnline } from '../api/offline';
import { savedQuery } from '../api/saved';
import { followHandoff, handoffUrl } from '../app/handoff';
import { getDeckHost } from '../app/host';
import { useFrameLanguage } from '../i18n/reader-frame';
import { ITEMS_COPY } from '../items/items-copy';
import { Button } from '../ui/buttons/Button';
import { Icon } from '../ui/icons/Icon';
import { isPlainClick, NavLink, useNavigateHref } from '../ui/NavLink';
import { EmptyState, ErrorState, LoadingState } from '../ui/StatusViews';
import { UI_COPY } from '../ui/ui-copy';
import { SAVED_COPY } from './saved-copy';
import { LABEL_ICONS, LABEL_ORDER, type CardBack } from './saved-search';
import '../notifications/notifications.css';
import './saved.css';

function Row({ card, back }: { card: SavedCard; back: CardBack }): ReactElement {
  const path = `/i/${encodeURIComponent(card.itemId)}`;
  const domain = handoffUrl(card.deck);
  const copy = SAVED_COPY[useFrameLanguage()];
  const body = (
    <>
      <span className="notifications-entry__title">
        <bdi>{card.title}</bdi>
      </span>
      <span className="notifications-entry__meta">
        {copy.types[card.type]}
        {!getDeckHost() && (
          <>
            {' · '}
            <bdi>{card.deck.name}</bdi>
          </>
        )}
      </span>
      <span className="saved-entry__labels">
        {card.labels.map((label) => (
          <span
            key={label}
            className="chip chip--small"
            role="img"
            aria-label={copy.marks[label]}
            data-tip={copy.marks[label]}
          >
            <Icon name={LABEL_ICONS[label]} filled />
          </span>
        ))}
      </span>
    </>
  );
  return (
    <li>
      {domain ? (
        // D673: a real link to the card there; a plain click signs in on the way.
        <a
          href={new URL(path, domain).href}
          className="notifications-entry"
          onClick={(event) => {
            if (!isPlainClick(event)) return;
            event.preventDefault();
            followHandoff(card.deck, domain, path);
          }}
        >
          {body}
        </a>
      ) : (
        <NavLink href={`${path}?back=${encodeURIComponent(back)}`} className="notifications-entry">
          {body}
        </NavLink>
      )}
    </li>
  );
}

const savedHref = (label?: SavedLabel): CardBack => (label ? `/saved?label=${label}` : '/saved');

/** 067: every card the member has marked, across their decks, the latest mark first. */
export function SavedScreen({ label }: { label?: SavedLabel }): ReactElement {
  const navigate = useNavigateHref();
  const copy = SAVED_COPY[useFrameLanguage()];
  return (
    <>
      <div className="saved-filters" role="group" aria-label={copy.filterGroup}>
        {[undefined, ...LABEL_ORDER].map((filter) => {
          const icon = filter ? LABEL_ICONS[filter] : 'list';
          const { name } = copy.filters[filter ?? 'all'];
          return (
            <button
              key={filter ?? 'all'}
              type="button"
              className="chip saved-filter"
              // Without it the shown tooltip joins the computed name.
              aria-label={name}
              aria-pressed={filter === label}
              data-tip={name}
              onClick={() => navigate(savedHref(filter), { replace: true })}
            >
              <Icon name={icon} filled={filter === label} />
              <span className="saved-filter__label">{name}</span>
            </button>
          );
        })}
      </div>
      {/* D674: keyed so a filter shown again remounts and refetches. */}
      <SavedList key={label ?? 'all'} label={label} />
    </>
  );
}

function SavedList({ label }: { label?: SavedLabel }): ReactElement {
  const query = useInfiniteQuery(savedQuery(label));
  const { fetchNextPage, hasNextPage, isFetchNextPageError } = query;
  // A paused refetch counts too: a next page asked now would cancel it for good.
  const busy = query.fetchStatus !== 'idle';
  const online = useOnline();
  const language = useFrameLanguage();
  const copy = SAVED_COPY[language];
  const more = ITEMS_COPY[language];
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = sentinel.current;
    // A next page asked during a refetch would cancel it; one that failed would loop.
    if (!node || !hasNextPage || busy || isFetchNextPageError) return;
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) void fetchNextPage();
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [fetchNextPage, hasNextPage, busy, isFetchNextPageError]);

  if (!query.data) {
    // Offline, a query that never loaded is paused rather than failed.
    const offline = !online || isNetworkError(query.error);
    if (query.isPending && !offline) return <LoadingState label={copy.loading} />;
    return (
      <ErrorState
        message={offline ? copy.offline : copy.loadFailed}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const cards = query.data.pages.flatMap((p) => p.data);
  const stale = !online || (query.isRefetchError && isNetworkError(query.error));
  const back = savedHref(label);
  return (
    <>
      {stale && (
        <p className="notifications-offline" role="status">
          {copy.stale}
        </p>
      )}
      {query.isRefetchError && !stale && (
        <div className="saved-error" role="alert">
          <span>{copy.updateFailed}</span>
          <Button
            icon="refresh"
            label={UI_COPY[language].tryAgain}
            onClick={() => void query.refetch()}
          />
        </div>
      )}
      {cards.length === 0 ? (
        <EmptyState title={copy.filters[label ?? 'all'].emptyTitle}>
          {copy.filters[label ?? 'all'].emptyBody}
        </EmptyState>
      ) : (
        <ul className="notifications-list saved-list">
          {cards.map((card) => (
            <Row key={card.itemId} card={card} back={back} />
          ))}
        </ul>
      )}
      {isFetchNextPageError && (
        <p className="saved-error" role="alert">
          {copy.moreFailed}
        </p>
      )}
      {hasNextPage && (
        <div ref={sentinel} className="item-list__more">
          <Button
            icon="arrow-down"
            label={query.isFetchingNextPage ? more.loading : more.loadMore}
            variant="ghost"
            disabled={busy}
            onClick={() => void fetchNextPage()}
          />
        </div>
      )}
    </>
  );
}
