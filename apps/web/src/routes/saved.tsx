import { createFileRoute } from '@tanstack/react-router';
import { APP_COPY } from '../app/app-copy';
import { AppHeader } from '../app/AppHeader';
import { backTarget } from '../app/back-target';
import { BottomBar } from '../app/BottomBar';
import { useFrameLanguage } from '../i18n/reader-frame';
import { readLastDeck } from '../lib/last-deck';
import { parseSavedSearch } from '../saved/saved-search';
import { SavedScreen } from '../saved/SavedScreen';

/** 067: the cards the member has marked, across decks; the bottom bar's menu opens it. */
export const Route = createFileRoute('/saved')({
  validateSearch: parseSavedSearch,
  component: Saved,
});

function Saved() {
  const { label } = Route.useSearch();
  const copy = APP_COPY[useFrameLanguage()];
  return (
    <>
      <AppHeader title={copy.saved} back={backTarget({ kind: 'top', lastDeck: readLastDeck() })} />
      <main className="page">
        <SavedScreen label={label} />
      </main>
      <BottomBar />
    </>
  );
}
