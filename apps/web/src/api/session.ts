import type { QueryClient } from '@tanstack/react-query';
import { forgetReaderLanguage } from '../i18n/reader-language';
import { clearLastDeck } from '../lib/last-deck';
import { api, unwrap } from './client';
import type { SecondStepReason } from './query-client';
import { safeNext, signInHref } from './session-redirect';

/** Pages reachable without a session; a 401 there must not bounce to sign-in again. */
const PUBLIC_PATHS = ['/sign-in', '/auth/error', '/join', '/account/reopen', '/set-password'];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** Where a 401 sends the user; `full` targets live outside the SPA (a page load, not a route). */
export type UnauthorizedTarget = { href: string; full: boolean };

/** D227: the landing page, where the app home sends signed-out visitors. */
export const LANDING_FROM_APP = '/welcome?from=app';

/** The home with nothing but `utm_*` tags is the "front door" a stranger may have been sent to. */
function isFrontDoor({ pathname, search }: { pathname: string; search: string }): boolean {
  if (pathname !== '/') return false;
  return [...new URLSearchParams(search).keys()].every((key) => key.startsWith('utm_'));
}

/**
 * D66 / D227: where a 401 sends the user, or null when they are already on a public page.
 * The home goes to the landing page (keeping `utm_*` tags), every other page to sign-in.
 */
export function unauthorizedRedirect(location: {
  pathname: string;
  search: string;
}): UnauthorizedTarget | null {
  if (isPublicPath(location.pathname)) return null;
  if (isFrontDoor(location)) {
    const tags = new URLSearchParams(location.search).toString();
    return { href: tags ? `${LANDING_FROM_APP}&${tags}` : LANDING_FROM_APP, full: true };
  }
  return { href: signInHref(`${location.pathname}${location.search}`), full: false };
}

/**
 * D731: where a `pending` or `not_fresh` answer sends the user, or null to stay. Public pages keep
 * their place (`/set-password` holds its token in the hash; sign-out goes through `/sign-in`),
 * except `/join`, which comes back after the step. The hash is never carried.
 */
export function secondStepRedirect(
  { pathname, search }: { pathname: string; search: string },
  reason: SecondStepReason,
): string | null {
  if (pathname === '/second-step' || (isPublicPath(pathname) && pathname !== '/join')) return null;
  const query = new URLSearchParams();
  const next = safeNext(`${pathname}${search}`);
  if (next) query.set('next', next);
  if (reason === 'not_fresh') query.set('reason', reason);
  return query.size ? `/second-step?${query}` : '/second-step';
}

export type ForgetDeps = {
  queryClient: QueryClient;
  /** Removes the persisted cache from IndexedDB. */
  removePersisted: () => Promise<void>;
  /** D145: removes every unsaved editor draft (FR-013). */
  clearDrafts: () => Promise<void>;
  /** 065: unsubscribes in the browser only; sign-out uses `forgetPush` instead. */
  dropPush?: () => Promise<void>;
  log?: (message: string, err: unknown) => void;
};

export type SignOutDeps = ForgetDeps & {
  /** 037: drops this device's push subscription (needs the session, so it runs first). */
  forgetPush?: () => Promise<void>;
  logout?: () => Promise<unknown>;
};

const PUSH_OFF_FAILED = '[session] could not turn off notifications on this device';
const logError = (message: string, err: unknown) => console.error(message, err);

/**
 * Forgets what the last user of this device saw (cache, last deck, language, drafts). Never rejects.
 * Also run after a password sign-in, which stays inside the app (065 FR-015).
 */
export async function forgetDevice({
  queryClient,
  removePersisted,
  clearDrafts,
  dropPush,
  log = logError,
}: ForgetDeps): Promise<void> {
  if (dropPush) {
    try {
      await dropPush();
    } catch (err) {
      log(PUSH_OFF_FAILED, err);
    }
  }
  queryClient.clear();
  clearLastDeck();
  forgetReaderLanguage();
  try {
    await removePersisted();
  } catch (err) {
    log('[session] could not clear the persisted cache', err);
  }
  try {
    await clearDrafts();
  } catch (err) {
    log('[session] could not clear the editor drafts', err);
  }
}

/**
 * D66 / D145 / 037: drop this device's push subscription, end the session, then forget everything this user saw (cache, last deck, language, drafts). Local data is cleared even
 * when the logout call fails (offline), so a shared phone never keeps the previous user's cards.
 */
export async function signOut({
  logout = () => unwrap(api.POST('/auth/logout')),
  log = logError,
  forgetPush,
  ...local
}: SignOutDeps): Promise<void> {
  if (forgetPush) {
    try {
      await forgetPush();
    } catch (err) {
      log(PUSH_OFF_FAILED, err);
    }
  }
  try {
    await logout();
  } catch (err) {
    log('[session] logout request failed; clearing local data anyway', err);
  }
  await forgetDevice({ ...local, log });
}
