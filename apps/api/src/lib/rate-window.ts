export const RATE_WINDOW_MS = 3_600_000;
export const MINUTE_MS = 60_000;

/** Start of the fixed window containing `now` (floor of epoch ms to windowMs). */
export function windowStart(now: Date, windowMs = RATE_WINDOW_MS): Date {
  const ms = now.getTime();
  const windowStartMs = Math.floor(ms / windowMs) * windowMs;
  return new Date(windowStartMs);
}

/** Whole seconds until the window containing `now` ends; minimum 1. */
export function retryAfterSeconds(now: Date, windowMs = RATE_WINDOW_MS): number {
  const ms = now.getTime();
  const windowStartMs = Math.floor(ms / windowMs) * windowMs;
  const windowEndMs = windowStartMs + windowMs;
  const remainingMs = windowEndMs - ms;
  return Math.max(1, Math.ceil(remainingMs / 1000));
}

/** True when `count` (after increment) exceeds `limit`. */
export function isOverLimit(count: number, limit: number): boolean {
  return count > limit;
}

/** Rate limiter key generators for different request types. */
export const rateKeys = {
  magicLinkEmail: (emailHash: string) => `magic-link:email:${emailHash}`,
  magicLinkIp: (ip: string) => `magic-link:ip:${ip}`,
  reopenIp: (ip: string) => `reopen:ip:${ip}`,
  callbackIp: (ip: string) => `callback:ip:${ip}`,
  /** D652: password sign-in per IP and per identifier (keyed hash), password setting per IP. */
  passwordSignInIp: (ip: string) => `password-sign-in:ip:${ip}`,
  passwordSignInIdentifier: (identifierHash: string) => `password-sign-in:id:${identifierHash}`,
  passwordSetIp: (ip: string) => `password-set:ip:${ip}`,
  googleStartIp: (ip: string) => `google-start:ip:${ip}`,
  googleCallbackIp: (ip: string) => `google-callback:ip:${ip}`,
  askUser: (userId: string) => `ask:user:${userId}`,
  queryEmbedUser: (userId: string) => `embed-query:user:${userId}`,
  /** D182: anonymous public-search embeddings, per IP and across all IPs. */
  queryEmbedAnon: (ip: string) => `embed-query:anon:ip:${ip}`,
  queryEmbedAnonGlobal: () => 'embed-query:anon:global',
  mediaSignUser: (userId: string) => `media-sign:user:${userId}`,
  mediaUploadFailureUser: (userId: string) => `media-upload-failure:user:${userId}`,
  linkPreviewUser: (userId: string) => `link-preview:user:${userId}`,
  mediaConfirmUser: (userId: string) => `media-confirm:user:${userId}`,
  linkCheckUser: (userId: string) => `link-check:user:${userId}`,
  /** D219: waitlist joins per address (sha256 of the normalized email). */
  profileUpdateUser: (userId: string) => `profile-update:user:${userId}`,
  profileLookupUser: (userId: string) => `profile-lookup:user:${userId}`,
  itemCreateUser: (userId: string) => `item-create:user:${userId}`,
  /** 060: one export budget per person per clock hour. */
  exportUser: (userId: string) => `export:user:${userId}`,
  /** D726: app codes per person, setup confirmations included. */
  secondStepApp: (userId: string) => `second-step:app:${userId}`,
  secondStepRecovery: (userId: string) => `second-step:recovery:${userId}`,
  waitlistEmail: (emailHash: string) => `waitlist:email:${emailHash}`,
};
