import { SECOND_STEP_REQUIRED_PROBLEM, type SecondStepRequiredReason } from '@gobbit/shared';
import type { Context } from 'hono';
import type { MemberRole, Permission, Problem, ProblemFieldError } from '@gobbit/shared';

export interface HttpErrorExtras {
  /** Extra response headers, e.g. `Retry-After` or a cookie-clearing `Set-Cookie`. */
  headers?: Record<string, string>;
  /** RFC 7807 extension members (D35: `permission`, `role`). */
  extensions?: Pick<Problem, 'permission' | 'role' | 'deck' | 'reason' | 'mainUrl'>;
  /** 062 D599: why a scoped or main-domain session was refused; the scope middleware records it. */
  scopeReason?: 'other_deck' | 'deck_on_domain';
}

export class HttpError extends Error {
  readonly headers: Record<string, string>;
  readonly extensions: Pick<Problem, 'permission' | 'role' | 'deck' | 'reason' | 'mainUrl'>;
  readonly scopeReason?: 'other_deck' | 'deck_on_domain';

  constructor(
    readonly status: number,
    readonly type: string,
    readonly title: string,
    readonly detail?: string,
    readonly errors?: ProblemFieldError[],
    extras: HttpErrorExtras = {},
  ) {
    super(title);
    this.name = 'HttpError';
    this.headers = extras.headers ?? {};
    this.extensions = extras.extensions ?? {};
    this.scopeReason = extras.scopeReason;
  }

  toProblem(): Problem {
    const problem: Problem = {
      type: this.type,
      title: this.title,
      status: this.status,
      ...this.extensions,
    };
    if (this.detail !== undefined) {
      problem.detail = this.detail;
    }
    if (this.errors !== undefined) {
      problem.errors = this.errors;
    }
    return problem;
  }
}

export function badRequest(detail?: string, errors?: ProblemFieldError[]): HttpError {
  return new HttpError(400, '/problems/bad-request', 'Bad Request', detail, errors);
}

export function unauthorized(detail?: string): HttpError {
  return new HttpError(401, '/problems/unauthorized', 'Unauthorized', detail);
}

/** A presented credential that doesn't resolve to a live session (P2.1). */
export function sessionInvalid(headers?: Record<string, string>): HttpError {
  return new HttpError(
    401,
    '/problems/session-invalid',
    'Session invalid',
    'The session is unknown, expired or revoked',
    undefined,
    { headers },
  );
}

/** D26: a bad magic link when no `APP_URL` is configured to redirect to. */
export function magicLinkInvalid(reason: string): HttpError {
  return new HttpError(
    401,
    '/problems/magic-link-invalid',
    'Magic link invalid',
    // D222: a sign-in link for an email without a user while registration is closed.
    reason === 'closed' ? 'Registration is closed' : `The sign-in link is ${reason}`,
  );
}

/** 065 D651: the one answer for every refused password sign-in. */
export function signInRefused(): HttpError {
  return new HttpError(
    401,
    '/problems/sign-in-refused',
    'Sign-in refused',
    'The sign-in details are not right',
  );
}

/** D30: token exchange is only offered to cookie-authenticated requests. */
export function cookieSessionRequired(): HttpError {
  return new HttpError(
    403,
    '/problems/cookie-session-required',
    'Cookie session required',
    'Token exchange requires a cookie-authenticated request',
  );
}

/** 072: the step is missing or older than the action allows. */
export function secondStepRequired(reason: SecondStepRequiredReason): HttpError {
  return new HttpError(
    403,
    SECOND_STEP_REQUIRED_PROBLEM,
    'Second step required',
    undefined,
    undefined,
    { extensions: { reason } },
  );
}

/** D35: the caller has a role on the deck but it lacks `permission`. */
export function forbidden(permission: Permission, role: MemberRole): HttpError {
  return new HttpError(
    403,
    '/problems/forbidden',
    'Forbidden',
    `Role '${role}' lacks permission '${permission}'`,
    undefined,
    { extensions: { permission, role } },
  );
}

/**
 * D50 (Oct 1 decision): a membership owner (co-admin) has every owner permission except deleting
 * the deck, which stays with users of the deck's owner account.
 */
export function accountOwnerRequired(permission: Permission): HttpError {
  return new HttpError(
    403,
    '/problems/forbidden',
    'Forbidden',
    "Only the deck's account owner can do this",
    undefined,
    { extensions: { permission, role: 'owner' } },
  );
}

/**
 * D176/D192: only the `owner` role (co-owners included) may change owner-level deck settings
 * (whether the deck is public, whether shares publish directly).
 */
export function ownerRequired(
  detail = 'Only a deck owner can change whether the deck is public',
): HttpError {
  return new HttpError(403, '/problems/owner-required', 'Forbidden', detail);
}

export function platformAdminRequired(detail: string): HttpError {
  return new HttpError(403, '/problems/forbidden', 'Forbidden', detail);
}

/** D32: a cookie-authenticated mutation from an origin that isn't allowed. */
export function csrfRejected(): HttpError {
  return new HttpError(
    403,
    '/problems/csrf',
    'Forbidden',
    'Cross-site request rejected: the Origin is not allowed',
  );
}

export function notFound(detail?: string, scopeReason?: HttpErrorExtras['scopeReason']): HttpError {
  return new HttpError(404, '/problems/not-found', 'Not Found', detail, undefined, {
    scopeReason,
  });
}

/** 062 D599: an account-wide action from a custom deck domain belongs on the main site. */
export function accountAction(mainUrl: string): HttpError {
  return new HttpError(
    403,
    '/problems/account-action',
    'Forbidden',
    'This is done on the main site',
    undefined,
    { extensions: { mainUrl } },
  );
}

export function conflict(detail?: string, type = '/problems/conflict'): HttpError {
  return new HttpError(409, type, 'Conflict', detail);
}

/** D132: the resource existed but the window to act on it has closed (e.g. undo expired). */
export function gone(detail?: string, type = '/problems/gone'): HttpError {
  return new HttpError(410, type, 'Gone', detail);
}

/** Phase 3B: problem type for refusals that protect the personal deck. */
export const PERSONAL_DECK_PROBLEM = '/problems/personal-deck';

/** 032: why an admin invite or remove was refused (409). */
export const WAITLIST_PROBLEMS = {
  notConfirmed: '/problems/waitlist-not-confirmed',
  removed: '/problems/waitlist-removed',
  invited: '/problems/waitlist-invited',
  deckNotCommunal: '/problems/deck-not-communal',
  inviteRole: '/problems/invite-role',
} as const;

export function unprocessable(
  detail?: string,
  type = '/problems/unprocessable',
  reason?: string,
): HttpError {
  return new HttpError(422, type, 'Unprocessable Content', detail, undefined, {
    extensions: reason ? { reason } : undefined,
  });
}

/** A well-formed body whose value the server refuses (D157, D160): 422 validation with one field. */
export function unprocessableField(path: string, message: string, detail = message): HttpError {
  return new HttpError(422, '/problems/validation', 'Validation failed', detail, [
    { path, message },
  ]);
}

/** D39: over a rate limit; `Retry-After` says when the window resets. */
export function rateLimited(retryAfterSeconds: number): HttpError {
  return new HttpError(
    429,
    '/problems/rate-limited',
    'Too Many Requests',
    'Too many requests, try again later',
    undefined,
    { headers: { 'Retry-After': String(retryAfterSeconds) } },
  );
}

/** 065 D654: a password link is asked for on the main address only. */
export function passwordLinkMainOnly(): HttpError {
  return new HttpError(400, '/problems/validation', 'Validation failed', undefined, [
    { path: 'setPassword', message: 'Not available on this address' },
  ]);
}

/** D77: the feature's provider is not configured or failed. */
export function serviceUnavailable(detail?: string): HttpError {
  return new HttpError(503, '/problems/unavailable', 'Service Unavailable', detail);
}

/** D77: the provider did not answer within the deadline. */
export function gatewayTimeout(detail?: string): HttpError {
  return new HttpError(504, '/problems/timeout', 'Gateway Timeout', detail);
}

export function problemFromZodError(err: {
  issues: { path: PropertyKey[]; message: string }[];
}): Problem {
  return {
    type: '/problems/validation',
    title: 'Validation failed',
    status: 400,
    errors: err.issues.map((i) => ({
      path: i.path.map(String).join('.'),
      message: i.message,
    })),
  };
}

export function problemResponse(
  c: Context,
  p: Problem,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(p), {
    status: p.status,
    headers: { ...headers, 'Content-Type': 'application/problem+json' },
  });
}
