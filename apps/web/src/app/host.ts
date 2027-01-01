import type { AppConfig } from '@gobbit/shared';
import type { LocationRewrite } from '@tanstack/react-router';

type DeckHost = NonNullable<AppConfig['host']>;

// Routes that mean the same on every host.
const PASS_THROUGH = [
  '/i',
  '/sign-in',
  '/share',
  '/auth',
  '/saved',
  '/notifications',
  '/join',
  '/second-step',
];

let current: DeckHost | null = null;

/** D605: set once from `config.host` before the router is created. */
export function setDeckHost(host: DeckHost | null): void {
  current = host;
  if (host) document.title = host.name;
}

export function getDeckHost(): DeckHost | null {
  return current;
}

const isPassThrough = (path: string) =>
  PASS_THROUGH.some((p) => path === p || path.startsWith(`${p}/`));

const deckPrefix = (host: DeckHost) => `/d/${encodeURIComponent(host.slug)}`;

/** Link to the main site, for destinations that belong to the account, not the deck. */
export function mainUrl(path: string): string {
  return current ? `${current.mainUrl.replace(/\/$/, '')}${path}` : path;
}

/** Internal path -> browser path on a deck host; `document` marks a link that leaves the host. */
export function hostHref(href: string): { href: string; document: boolean } {
  if (!current) return { href, document: false };
  const prefix = deckPrefix(current);
  const path = href.replace(/[?#].*$/, '');
  const rest = href.slice(path.length);
  if (path === prefix || path.startsWith(`${prefix}/`)) {
    return { href: `${path.slice(prefix.length) || '/'}${rest}`, document: false };
  }
  if (isPassThrough(path)) return { href, document: false };
  // The root is the deck here: there is no deck list, and it never leaves the host.
  if (path === '/') return { href: '/', document: false };
  return { href: mainUrl(href), document: true };
}

function rewrite(url: URL, to: (path: string) => string | null): URL | undefined {
  const path = to(url.pathname);
  if (path === null) return undefined;
  const next = new URL(url);
  next.pathname = path;
  return next;
}

export const hostRewrite: LocationRewrite = {
  input: ({ url }) =>
    current
      ? rewrite(url, (p) => {
          const prefix = deckPrefix(current!);
          if (isPassThrough(p) || p === prefix || p.startsWith(`${prefix}/`)) return null;
          return p === '/' ? prefix : `${prefix}${p}`;
        })
      : undefined,
  output: ({ url }) =>
    current
      ? rewrite(url, (p) => {
          const prefix = deckPrefix(current!);
          if (p === prefix) return '/';
          return p.startsWith(`${prefix}/`) ? p.slice(prefix.length) : null;
        })
      : undefined,
};
