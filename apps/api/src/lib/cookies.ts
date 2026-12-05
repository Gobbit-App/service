import { serialize } from 'hono/utils/cookie';

export const SESSION_COOKIE = 'gobbit_session';

export interface CookieOptions {
  secure: boolean;
  domain?: string;
  maxAgeSeconds: number;
}

/** Set-Cookie header value for session cookie. */
export function sessionCookie(token: string, opts: CookieOptions): string {
  return serialize(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    secure: opts.secure,
    domain: opts.domain || undefined,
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

/** Set-Cookie header value to clear session cookie. */
export function clearSessionCookie(opts: Omit<CookieOptions, 'maxAgeSeconds'>): string {
  return serialize(SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    secure: opts.secure,
    domain: opts.domain || undefined,
    maxAge: 0,
  });
}
