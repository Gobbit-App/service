import { createRootRouteWithContext, Outlet } from '@tanstack/react-router';
import { ConsentPrompt } from '../analytics/ConsentPrompt';
import { useOfflineBanner } from '../api/offline';
import { APP_COPY } from '../app/app-copy';
import { useFrameLanguage } from '../i18n/reader-frame';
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
  return (
    <div className="app">
      <OfflineBanner visible={offline} />
      <ConsentPrompt />
      <Outlet />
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
