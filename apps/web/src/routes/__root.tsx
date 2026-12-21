import { createRootRouteWithContext, Outlet } from '@tanstack/react-router';
import { ConsentPrompt } from '../analytics/ConsentPrompt';
import { useOfflineBanner } from '../api/offline';
import { APP_COPY } from '../app/app-copy';
import { useFrameLanguage } from '../i18n/reader-frame';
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
  const copy = APP_COPY[useFrameLanguage()];
  return (
    <main className="page">
      <EmptyState
        title={copy.notFound}
        action={<ButtonLink href="/" icon="back" label={copy.goHome} />}
      />
    </main>
  );
}
