import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { createFileRoute, Navigate } from '@tanstack/react-router';
import { isNetworkError } from '../api/network-state';
import { decksQuery } from '../api/queries';
import { decksHere, followHandoff, handoffUrl } from '../app/handoff';
import { AppHeader } from '../app/AppHeader';
import { BottomBar } from '../app/BottomBar';
import { DECK_HEADER_COPY } from '../deck-header/deck-header-copy';
import { useFrameLanguage } from '../i18n/reader-frame';
import { ALL_CATEGORIES } from '../browse/browse-params';
import { deckEntryHref, opensInBrowse } from '../app/deck-entry';
import { NewDeckForm } from '../decks/NewDeckForm';
import { pickLanding, readLastDeck } from '../lib/last-deck';
import { NavLink } from '../ui/NavLink';
import { EmptyState, ErrorState, LoadingState } from '../ui/StatusViews';

/** `?all=true` shows the list even when there is a deck to land on. */
export const Route = createFileRoute('/')({
  validateSearch: (search: Record<string, unknown>): { all?: boolean } =>
    search.all === true || search.all === 'true' ? { all: true } : {},
  component: Home,
});

function Home() {
  const { all } = Route.useSearch();
  const decks = useQuery(decksQuery());
  const [creating, setCreating] = useState(false);
  const copy = DECK_HEADER_COPY[useFrameLanguage()];

  if (decks.isPending) return <LoadingState label={copy.loadingDecks} />;
  if (decks.isError && !decks.data) {
    return (
      <main className="page">
        <ErrorState
          message={isNetworkError(decks.error) ? copy.decksOffline : copy.decksFailed}
          onRetry={() => void decks.refetch()}
        />
      </main>
    );
  }

  const list = decksHere(decks.data);
  const landing = all
    ? null
    : pickLanding(
        list.map((d) => d.slug),
        readLastDeck(),
      );
  if (landing) {
    // D268: members who don't run the deck land in Browse.
    const role = list.find((d) => d.slug === landing)?.role;
    return role && opensInBrowse(role) ? (
      <Navigate
        to="/d/$slug/browse"
        params={{ slug: landing }}
        search={{ c: ALL_CATEGORIES }}
        replace
      />
    ) : (
      <Navigate to="/d/$slug" params={{ slug: landing }} replace />
    );
  }

  return (
    <>
      <AppHeader title={copy.decks} back={null} />
      <main className="page">
        {list.length === 0 ? (
          <EmptyState title={copy.noDecks} />
        ) : (
          <ul className="deck-list">
            {list.map((deck) => (
              <li key={deck.id}>
                {handoffUrl(deck) ? (
                  <a
                    href={handoffUrl(deck)!}
                    className="deck-list__link"
                    onClick={(event) => {
                      event.preventDefault();
                      followHandoff(deck, handoffUrl(deck)!);
                    }}
                  >
                    <span dir="auto">{deck.name}</span>
                  </a>
                ) : (
                  <NavLink href={deckEntryHref(deck)} className="deck-list__link">
                    <span dir="auto">{deck.name}</span>
                  </NavLink>
                )}
              </li>
            ))}
          </ul>
        )}
        {creating && (
          <div className="new-deck__slot">
            <NewDeckForm onClose={() => setCreating(false)} />
          </div>
        )}
      </main>
      <BottomBar onNewDeck={() => setCreating(true)} />
    </>
  );
}
