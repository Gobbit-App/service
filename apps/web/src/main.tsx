import { stagingSuffix } from '@gobbit/shared/environment';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { startAnalytics } from './analytics/analytics';
import { createIdbPersister, revalidateRestored, shouldPersistQuery } from './api/persist';
import { CACHE_MAX_AGE_MS, createAppQueryClient } from './api/query-client';
import { forgetDevice, secondStepRedirect, signOut, unauthorizedRedirect } from './api/session';
import { setDeckHost } from './app/host';
import { historyNavigate } from './app/history-navigate';
import { createAppRouter } from './app/router';
import { NavigateContext } from './ui/NavLink';
import { installTooltipPress } from './ui/tooltip-press';
// D383: the UI typeface, self-hosted (latin subsets load on demand via unicode-range).
import '@fontsource-variable/schibsted-grotesk/wght.css';
import './styles.css';

function start(): void {
  const persister = createIdbPersister();

  /** D66 / D227: a 401 sends the user to sign-in with the current path as `next`, or from the home to the landing page. */
  const queryClient = createAppQueryClient(
    () => {
      const target = unauthorizedRedirect(window.location);
      if (!target) return;
      if (target.full) window.location.replace(target.href);
      else router.history.replace(target.href);
    },
    (reason) => {
      const href = secondStepRedirect(window.location, reason);
      if (href) router.history.replace(href);
    },
  );

  const local = {
    queryClient,
    removePersisted: async () => {
      await persister.removeClient();
    },
    // Loaded on demand: the drafts store is not part of the initial bundle.
    clearDrafts: async () => (await import('./editor/drafts-store')).clearDrafts(),
  };

  const router = createAppRouter({
    queryClient,
    forgetDevice: () =>
      forgetDevice({
        ...local,
        dropPush: async () => {
          const push = await import('./push/push-client');
          await push.dropBrowserSubscription(push.browserPushDeps());
        },
      }),
    signOut: () =>
      signOut({
        ...local,
        // 037: the next person on this device must not get this member's reminders.
        forgetPush: async () => {
          const push = await import('./push/push-client');
          await push.forgetPushOnSignOut(push.browserPushDeps());
        },
      }),
  });

  const navigate = historyNavigate(router.history);

  // D212: long-press shows a control's tooltip on touch screens.
  installTooltipPress();

  // 033 (D252–D255): page views by route pattern; the tracker loads on idle, only when configured.
  void startAnalytics({
    queryClient,
    onNavigate: (callback) => router.subscribe('onResolved', callback),
    current: () => ({
      routeId: router.state.matches.at(-1)?.routeId,
      pathname: router.state.location.pathname,
    }),
  });

  const root = document.getElementById('root');
  if (!root) throw new Error('index.html is missing #root');

  createRoot(root).render(
    <StrictMode>
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{
          persister,
          maxAge: CACHE_MAX_AGE_MS,
          buster: __APP_COMMIT__,
          dehydrateOptions: { shouldDehydrateQuery: shouldPersistQuery },
        }}
        onSuccess={() => revalidateRestored(queryClient)}
      >
        <NavigateContext.Provider value={navigate}>
          <RouterProvider router={router} />
        </NavigateContext.Provider>
      </PersistQueryClientProvider>
    </StrictMode>,
  );
}

document.title += stagingSuffix(window.location.hostname);
if (stagingSuffix(window.location.hostname)) document.documentElement.dataset.env = 'staging';

// D605: the router rewrites URLs from the first render on a deck host, so config comes first.
// A plain fetch, so the API client stays out of the initial chunk.
void fetch('/api/config')
  .then((response) => response.json())
  .then((config: { host?: Parameters<typeof setDeckHost>[0] }) => setDeckHost(config.host ?? null))
  .catch(() => undefined)
  .then(start);
