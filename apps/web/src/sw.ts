/// <reference lib="webworker" />
/**
 * D98: the service worker (`injectManifest`). Ports the former `generateSW` rules 1:1
 * (precache, SPA navigation fallback + denylist, Cloudinary image cache, prompt-mode updates)
 * and adds the Android share target: `POST /share` → IndexedDB → 303 `/share?pending=<id>`,
 * plus reminder pushes (037).
 */
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { ExpirationPlugin } from 'workbox-expiration';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import {
  openFromNotification,
  parsePushPayload,
  showReminder,
  tellOpenWindows,
} from './push/sw-push';
import { savePending } from './share/share-store';
import { handleShareTarget, isShareTargetPost } from './share/share-target';
import {
  isCloudinaryImageRequest,
  isDeckHostConfig,
  NAVIGATION_DENYLIST,
  networkFirstNavigation,
} from './sw-routes';

declare const self: ServiceWorkerGlobalScope;

const THIRTY_DAYS = 60 * 60 * 24 * 30;

// Registered before Workbox's router so the share POST never reaches it.
self.addEventListener('fetch', (event) => {
  if (!isShareTargetPost(event.request, self.location.origin)) return;
  event.respondWith(
    handleShareTarget(event.request, {
      origin: self.location.origin,
      save: (payload) => savePending(payload),
      newId: () => crypto.randomUUID(),
      now: () => Date.now(),
    }),
  );
});

// 037 (D296): reminder pushes and taps on them.
self.addEventListener('push', (event) => {
  const message = parsePushPayload(event.data ? () => event.data?.json() : undefined);
  event.waitUntil(
    Promise.all([
      showReminder(message, (title, options) => self.registration.showNotification(title, options)),
      tellOpenWindows(() => self.clients.matchAll({ type: 'window', includeUncontrolled: true })),
    ]),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    openFromNotification(event.notification.data, {
      origin: self.location.origin,
      windows: () => self.clients.matchAll({ type: 'window', includeUncontrolled: true }),
      open: (url) => self.clients.openWindow(url),
    }),
  );
});

// Prompt mode (P3.4): `updateServiceWorker(true)` posts SKIP_WAITING to the waiting worker.
self.addEventListener('message', (event) => {
  if ((event.data as { type?: string } | null)?.type === 'SKIP_WAITING') void self.skipWaiting();
});

cleanupOutdatedCaches();
// A directoryIndex no file has: Workbox would answer `/` with the shell before the navigation route below, hiding a deck host's public page.
// Not the manifest: staging serves its own under the same URL, and the build's revision can't see that.
precacheAndRoute(
  self.__WB_MANIFEST.filter(
    (entry) => typeof entry === 'string' || entry.url !== 'manifest.webmanifest',
  ),
  { directoryIndex: '__none__' },
);

// D608: the worker learns it is on a deck host from /api/config, remembered for offline starts.
const HOST_CACHE = 'gobbit-host';
let deckHost: Promise<boolean> | undefined;
function onDeckHost(): Promise<boolean> {
  deckHost ??= (async () => {
    const cache = await caches.open(HOST_CACHE);
    try {
      const res = await fetch('/api/config');
      if (res.ok) await cache.put('/api/config', res.clone());
      return isDeckHostConfig(await res.json());
    } catch {
      const saved = await cache.match('/api/config');
      return saved ? isDeckHostConfig(await saved.json()) : false;
    }
  })();
  return deckHost;
}

const shell = createHandlerBoundToURL('/index.html');

registerRoute(
  new NavigationRoute(
    async (options) => {
      if (!(await onDeckHost())) return shell(options);
      return networkFirstNavigation(
        () => fetch(options.request),
        () => shell(options),
      );
    },
    {
      // D177/D226: public pages, the landing page, the sitemap and robots.txt are server-rendered by the API.
      denylist: NAVIGATION_DENYLIST,
    },
  ),
);

registerRoute(
  isCloudinaryImageRequest,
  new CacheFirst({
    cacheName: 'cloudinary-images',
    plugins: [
      new ExpirationPlugin({ maxEntries: 600, maxAgeSeconds: THIRTY_DAYS }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  }),
);
