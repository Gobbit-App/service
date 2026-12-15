import { createRootRouteWithContext, Outlet } from '@tanstack/react-router';
import { ConsentPrompt } from '../analytics/ConsentPrompt';
import { useOfflineBanner } from '../api/offline';
import { ContinueOnMain, useContinueOnMainTarget } from '../app/ContinueOnMain';
import { PoweredBy } from '../app/PoweredBy';
import type { RouterContext } from '../app/router-context';
import { ServiceWorkerUpdate } from '../app/ServiceWorkerUpdate';
import { EmptyState, OfflineBanner } from '../ui/StatusViews';
import { ToastHost } from '../ui/UndoToast';
import { ButtonLink } from '../ui/buttons/ButtonLink';

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  notFoundComponent: NotFound,
});

function RootLayout() {
  const offline = useOfflineBanner();
  const mainUrl = useContinueOnMainTarget();
  return (
    <div className="app">
      <OfflineBanner visible={offline} />
      <ConsentPrompt />
      {mainUrl ? <ContinueOnMain mainUrl={mainUrl} /> : <Outlet />}
      <PoweredBy />
      <ToastHost />
      <ServiceWorkerUpdate />
    </div>
  );
}

function NotFound() {
  return (
    <main className="page">
      <EmptyState
        title="Page not found"
        action={<ButtonLink href="/" icon="back" label="Go home" />}
      />
    </main>
  );
}
