import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { meQuery } from '../api/queries';
import { WaitingDecksScreen } from '../admin/WaitingDecksScreen';
import { AppHeader } from '../app/AppHeader';
import { ErrorState, LoadingState } from '../ui/StatusViews';

/** 060: decks waiting for an owner; everyone but a platform admin sees not-found, like the API's 404. */
export const Route = createFileRoute('/admin/decks')({
  component: AdminDecks,
});

function AdminDecks() {
  const me = useQuery(meQuery());

  return (
    <>
      <AppHeader title="Waiting decks" back="/settings" />
      <main className="page">
        {me.isPending ? (
          <LoadingState label="Loading…" />
        ) : !me.data ? (
          <ErrorState message="Couldn't load your account." onRetry={() => void me.refetch()} />
        ) : me.data.isPlatformAdmin ? (
          <WaitingDecksScreen />
        ) : (
          <ErrorState title="Not found" message="There's no page here." />
        )}
      </main>
    </>
  );
}
