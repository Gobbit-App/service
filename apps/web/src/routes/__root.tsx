import { createRootRouteWithContext, Outlet, useRouterState } from '@tanstack/react-router';
import { frameOf } from '@gobbit/shared/i18n';
import { ConsentPrompt } from '../analytics/ConsentPrompt';
import { useOfflineBanner } from '../api/offline';
import { APP_COPY } from '../app/app-copy';
import { ENGLISH_ROUTES, useFrameLanguage } from '../i18n/reader-frame';
import { useReaderLanguageReady } from '../i18n/reader-language';
import { ContinueOnMain, useContinueOnMainTarget } from '../app/ContinueOnMain';
import { PoweredBy } from '../app/PoweredBy';
import type { RouterContext } from '../app/router-context';
import { ServiceWorkerUpdate } from '../app/ServiceWorkerUpdate';
import { EmptyState, LoadingState, OfflineBanner } from '../ui/StatusViews';
import { ToastHost } from '../ui/UndoToast';
import { ButtonLink } from '../ui/buttons/ButtonLink';

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  notFoundComponent: NotFound,
});

function RootLayout() {
  const offline = useOfflineBanner();
  const mainUrl = useContinueOnMainTarget();
  const frame = frameOf(useFrameLanguage());
  const routeId = useRouterState({ select: (s) => s.matches.at(-1)?.routeId });
  const ready = useReaderLanguageReady();
  // SC-004: a reader screen never flashes English before the first `me` of a new device.
  const waiting = !ready && !ENGLISH_ROUTES.includes(routeId ?? '');
  return (
    <div className="app" lang={frame.lang} dir={frame.dir}>
      <OfflineBanner visible={offline} />
      <ConsentPrompt />
      {mainUrl ? <ContinueOnMain mainUrl={mainUrl} /> : waiting ? <LoadingState /> : <Outlet />}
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
