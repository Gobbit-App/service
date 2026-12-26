/**
 * D394: only images from Cloudinary are cached (card pictures, gallery photos, PDF pages, video
 * stills, waveforms). Audio and video go to the network: their range responses don't cache and
 * would evict hundreds of images.
 */
export function isCloudinaryImageRequest({
  url,
  request,
}: {
  url: URL;
  request: Pick<Request, 'destination'>;
}): boolean {
  return url.hostname === 'res.cloudinary.com' && request.destination === 'image';
}

// D177/D226: server-rendered or non-SPA paths the navigation fallback must never answer.
// Workbox tests the path plus the query string, so an exact path ends in `(\?|$)`, never `$`.
export const NAVIGATION_DENYLIST: RegExp[] = [
  /^\/api\//,
  /^\/s\//,
  /^\/p\//,
  // 064: the deck host's report form.
  /^\/i\/[^/]+\/report(\?|$)/,
  /^\/welcome(\/joined)?(\?|$)/,
  /^\/privacy(\?|$)/,
  /^\/stats\//,
  /^\/version\.json(\?|$)/,
  /^\/sitemap\.xml(\?|$)/,
  /^\/robots\.txt(\?|$)/,
  // D354: the open-source notices linked from About are a static file.
  /^\/licenses\.txt(\?|$)/,
];

/**
 * D608: on a deck host `/` and `/i/<id>` are both a public page and an app route, so the shell
 * cannot answer them online. Network first, the precached shell only when the network fails;
 * nothing the network returns is ever stored as the shell.
 */
export async function networkFirstNavigation(
  network: () => Promise<Response>,
  shell: () => Promise<Response>,
): Promise<Response> {
  try {
    return await network();
  } catch {
    return shell();
  }
}

/** True when `/api/config` carries a `host` (the deck host answer, D605). */
export const isDeckHostConfig = (config: unknown): boolean =>
  !!(config as { host?: unknown } | null)?.host;
