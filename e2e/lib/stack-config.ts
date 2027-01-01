// Checked-in constants for the self-contained e2e stack (047). Nothing here is a real credential.

export const PROJECT_PREFIX = 'gobbit-e2e-';

/** Stacks older than this are reaped by the runner. */
export const STALE_AFTER_MS = 2 * 60 * 60 * 1000;

export const CLOUDINARY_DUMMY = {
  cloudName: 'e2e-cloud',
  apiKey: 'e2e-key',
  apiSecret: 'dummy, e2e only',
} as const;

export const EMAIL_DOMAIN = 'example.test';

/** Written to the stack's PLATFORM_ADMINS. */
export const ADMIN_EMAIL = `e2e-admin@${EMAIL_DOMAIN}`;

/** A second platform admin for the custom-domain specs: the magic-link limit is per address (5/h). */
export const DOMAINS_ADMIN_EMAIL = `e2e-domains-admin@${EMAIL_DOMAIN}`;

/** A third for the waitlist spec, which signs its admin in four times. */
export const WAITLIST_ADMIN_EMAIL = `e2e-waitlist-admin@${EMAIL_DOMAIN}`;

/**
 * Only a platform admin creates communal decks. One address per parallel worker, so two sign-ins
 * never pick up each other's link.
 */
export const COMMUNAL_ADMIN_EMAILS = Array.from(
  { length: 8 },
  (_, i) => `e2e-communal-admin-${i}@${EMAIL_DOMAIN}`,
);

export const TIMEOUTS = {
  stackUpSeconds: 300,
  healthSeconds: 120,
  mailSeconds: 10,
} as const;

/** The main host: a `*.localhost` name that is no parent of the deck hosts the tests assign (D597, D598). */
export const MAIN_HOST = 'gobbit-e2e.localhost';
