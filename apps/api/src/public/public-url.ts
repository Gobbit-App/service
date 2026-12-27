/** 030: the landing page, served at the root for cookieless visitors (D226, D227). */
export const LANDING_PATH = '/welcome';
/** 030: the "check your email" page after a join (its own path so 031 can count it). */
export const LANDING_JOINED_PATH = '/welcome/joined';

/** E7a: the privacy notice; its take-down section is linked from deck hosts. */
export const PRIVACY_PATH = '/privacy';
export const TAKE_DOWN_ID = 'take-down';

export function privacyUrl(origin: string): string {
  return `${origin}${PRIVACY_PATH}`;
}

/** D229: the landing page's canonical URL is the root, whatever path or state served it. */
export function landingUrl(origin: string): string {
  return `${origin}/`;
}

/** What a public page links to: the deck itself, one category, one card or a search (D182). */
export type PageTarget =
  | { kind: 'deck'; slug: string }
  | { kind: 'category'; slug: string; category: string }
  | { kind: 'item'; slug: string; itemId: string }
  | { kind: 'search'; slug: string; q: string };

const enc = encodeURIComponent;

/** `?q=…`, or nothing for an empty query. */
function queryString(q: string): string {
  return q ? `?q=${enc(q)}` : '';
}

/** An origin and whether it is a deck's own host, where pages live at `/`, `/c/…`, `/i/…`. */
export type PublicOrigin = { url: string; deckHost: boolean };

/** Path of a public page relative to the origin, e.g. `/p/our-street/c/emergency`. */
export function publicPath(target: PageTarget, deckHost = false): string {
  const base = deckHost ? '' : `/p/${enc(target.slug)}`;
  switch (target.kind) {
    case 'deck':
      return base || '/';
    case 'category':
      return `${base}/c/${enc(target.category)}`;
    case 'item':
      return `${base}/i/${enc(target.itemId)}`;
    case 'search':
      return `${base}/search${queryString(target.q)}`;
  }
}

/**
 * D177: every absolute public URL (canonical, og:url, sitemap, share redirect) goes through
 * here. A plain string is the main origin; `origin.url` has no trailing slash.
 */
export function publicUrl(origin: string | PublicOrigin, target: PageTarget): string {
  const { url, deckHost } = typeof origin === 'string' ? { url: origin, deckHost: false } : origin;
  return `${url}${publicPath(target, deckHost)}`;
}

/** D178: the PWA route a member is sent to for the same content. */
export function appPath(target: PageTarget): string {
  switch (target.kind) {
    case 'deck':
      return `/d/${enc(target.slug)}`;
    case 'category':
      return `/d/${enc(target.slug)}/c/${enc(target.category)}`;
    case 'item':
      return `/i/${enc(target.itemId)}`;
    case 'search':
      return `/d/${enc(target.slug)}/search${queryString(target.q)}`;
  }
}

/** Sign-in that returns to `next`, a path on the same host. */
export function signInPath(next: string): string {
  return `/sign-in?next=${enc(next)}`;
}

/** D178: "Open in app" signs the visitor in, then lands on the matching app route. */
export function openInAppPath(target: PageTarget): string {
  return signInPath(appPath(target));
}
