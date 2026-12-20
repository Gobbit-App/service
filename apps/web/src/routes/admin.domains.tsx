import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { meQuery } from '../api/queries';
import { DomainsScreen } from '../admin/DomainsScreen';
import { AppHeader } from '../app/AppHeader';
import { ErrorState, LoadingState } from '../ui/StatusViews';

/** 062: custom deck domains; everyone but a platform admin sees not-found, like the API's 404. */
export const Route = createFileRoute('/admin/domains')({
  component: AdminDomains,
});

function AdminDomains() {
  const me = useQuery(meQuery());

  return (
    <>
      <AppHeader title="Domains" back="/settings" />
      <main className="page">
        {me.isPending ? (
          <LoadingState label="Loading…" />
        ) : !me.data ? (
          <ErrorState message="Couldn't load your account." onRetry={() => void me.refetch()} />
        ) : me.data.isPlatformAdmin ? (
          <DomainsScreen />
        ) : (
          <ErrorState title="Not found" message="There's no page here." />
        )}
      </main>
    </>
  );
}
