import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { meQuery } from '../api/queries';
import { SecondStepResetScreen } from '../admin/SecondStepResetScreen';
import { AppHeader } from '../app/AppHeader';
import { ErrorState, LoadingState } from '../ui/StatusViews';

/** 072: resetting a second step; everyone but a platform admin sees not-found, like the API's 404. */
export const Route = createFileRoute('/admin/second-step')({
  component: AdminSecondStep,
});

function AdminSecondStep() {
  const me = useQuery(meQuery());

  return (
    <>
      <AppHeader title="Second step reset" back="/settings" />
      <main className="page">
        {me.isPending ? (
          <LoadingState label="Loading…" />
        ) : !me.data ? (
          <ErrorState message="Couldn't load your account." onRetry={() => void me.refetch()} />
        ) : me.data.isPlatformAdmin ? (
          <SecondStepResetScreen />
        ) : (
          <ErrorState title="Not found" message="There's no page here." />
        )}
      </main>
    </>
  );
}
