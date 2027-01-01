import { REMEMBER_DEVICE_DAYS } from '@gobbit/shared/limits';
import { serialize } from 'hono/utils/cookie';

export const SESSION_COOKIE = 'gobbit_session';
/** D598: the prefix stops a sibling subdomain from tossing a cookie onto a deck host. */
export const DECK_SESSION_COOKIE = '__Host-gobbit_session';

export const sessionCookieName = (deckHost: boolean | undefined) =>
  deckHost ? DECK_SESSION_COOKIE : SESSION_COOKIE;

export interface CookieOptions {
  secure: boolean;
  domain?: string;
  /** On a deck host: `__Host-` name, always Secure, never a Domain. */
  deckHost?: boolean;
  maxAgeSeconds: number;
}

/** Set-Cookie header value for session cookie. */
export function sessionCookie(token: string, opts: CookieOptions): string {
  return serialize(sessionCookieName(opts.deckHost), token, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    secure: opts.secure || !!opts.deckHost,
    domain: opts.deckHost ? undefined : opts.domain || undefined,
    maxAge: Math.floor(opts.maxAgeSeconds),
  });
}

export const GOOGLE_COOKIE = 'gobbit_google';
export const GOOGLE_ATTEMPT_TTL_SECONDS = 600;

/** Set-Cookie header value for the Google sign-in attempt cookie (host-only). */
export function googleAttemptCookie(state: string, opts: { secure: boolean }): string {
  return serialize(GOOGLE_COOKIE, state, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    secure: opts.secure,
    maxAge: GOOGLE_ATTEMPT_TTL_SECONDS,
  });
}

/** Set-Cookie header value to clear the Google attempt cookie. */
export function clearGoogleAttemptCookie(opts: { secure: boolean }): string {
  return serialize(GOOGLE_COOKIE, '', {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    secure: opts.secure,
    maxAge: 0,
  });
}

export const deviceCookieName = (deckHost: boolean | undefined) =>
  deckHost ? '__Host-gobbit_device' : 'gobbit_device';

/** Set-Cookie header value for the remembered device (D733): never with a Domain. */
export function deviceCookie(token: string, opts: { secure: boolean; deckHost?: boolean }): string {
  return serialize(deviceCookieName(opts.deckHost), token, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    secure: opts.secure || !!opts.deckHost,
    maxAge: REMEMBER_DEVICE_DAYS * 86_400,
  });
}

/** Set-Cookie header value to clear session cookie. */
export function clearSessionCookie(opts: Omit<CookieOptions, 'maxAgeSeconds'>): string {
  return serialize(sessionCookieName(opts.deckHost), '', {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    secure: opts.secure || !!opts.deckHost,
    domain: opts.deckHost ? undefined : opts.domain || undefined,
    maxAge: 0,
  });
}
