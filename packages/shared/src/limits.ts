import { IMPORT_DAILY_CAP_DEFAULT, ingestChannels, type IngestChannel } from './ingest/constants';

/** Maximum character count (Unicode code points) for card body. */
export const CARD_BODY_MAX = 2000;

/** Days a released username stays held for its previous owner (env-tunable default). */
export const USERNAME_HOLD_DAYS_DEFAULT = 30;

/** Profile lookups per member per hour before the limiter answers 429 (env-tunable default). */
export const PROFILE_LOOKUP_RATE_PER_HOUR_DEFAULT = 30;

/** Profile saves per member per hour before the limiter answers 429 (env-tunable default). */
export const PROFILE_UPDATE_RATE_PER_HOUR_DEFAULT = 30;

/** Longest first or last name on a profile. */
export const PROFILE_NAME_MAX = 60;

/** Longest free-text location on a profile. */
export const PROFILE_LOCATION_MAX = 100;

/** Maximum character count for card title. */
export const CARD_TITLE_MAX = 120;

/** Maximum payload size in bytes (UTF-8). */
export const PAYLOAD_MAX_BYTES = 8192;

/** Database backstop for payload size in bytes (UTF-8). */
export const PAYLOAD_DB_BACKSTOP_BYTES = 9216;

/** Maximum number of rows in a table card. */
export const TABLE_MAX_ROWS = 12;

/** Maximum number of columns in a table card. */
export const TABLE_MAX_COLUMNS = 6;

/** Maximum number of fields in a calc card. */
export const CALC_MAX_FIELDS = 6;

/** Default page limit for listings. */
export const PAGE_LIMIT_DEFAULT = 20;

/** Maximum allowed page limit for listings. */
export const PAGE_LIMIT_MAX = 50;

/** D174: maximum `limit` on public (anonymous) card lists. */
export const PUBLIC_PAGE_LIMIT_MAX = 50;

/** D175: anonymous public reads allowed per client IP per hour (in-process limiter). */
export const PUBLIC_READ_PER_HOUR = 600;

/**
 * Signed-in reads allowed per person per minute (in-process limiter). Opening a deck is 10 and a
 * refresh of a list is one per 20 loaded cards, so the busiest honest minute is about 300.
 */
export const READ_PER_USER_PER_MINUTE = 600;

/** D182: public search requests per client IP per hour (in-process, its own bucket). */
export const PUBLIC_SEARCH_PER_HOUR = 120;

/** D182: new anonymous query embeddings per client IP per hour (DB-backed); over it, text-only. */
export const PUBLIC_QUERY_EMBED_PER_HOUR = 30;

/** D182: new anonymous query embeddings per hour across all IPs (DB-backed); over it, text-only. */
export const PUBLIC_QUERY_EMBED_GLOBAL_PER_HOUR = 300;

/** D182: results per public search (default and maximum). */
export const PUBLIC_SEARCH_LIMIT_DEFAULT = 10;
export const PUBLIC_SEARCH_LIMIT_MAX = 20;

/** D219: waitlist joins per client IP per hour, in-process (env WAITLIST_JOIN_PER_IP_PER_HOUR). */
export const WAITLIST_JOIN_PER_IP_PER_HOUR = 10;

/** D219: waitlist joins per email per hour, DB-backed (env WAITLIST_JOIN_PER_EMAIL_PER_HOUR). */
export const WAITLIST_JOIN_PER_EMAIL_PER_HOUR = 3;

/** Maximum character count for name fields. */
export const NAME_MAX = 80;

/** Maximum character count for slug fields. */
export const SLUG_MAX = 60;

/** Sign-in magic link lifetime in minutes (override: MAGIC_LINK_TTL_MINUTES). */
export const MAGIC_LINK_TTL_MINUTES_DEFAULT = 15;

/** Invite link lifetime in days (override: INVITE_TTL_DAYS). */
export const INVITE_TTL_DAYS_DEFAULT = 7;

/** Member (deck) invite lifetime in days (override: MEMBER_INVITE_TTL_DAYS). */
export const MEMBER_INVITE_TTL_DAYS_DEFAULT = 30;

/** Waiting invite links per deck (override: INVITE_LINKS_WAITING_MAX). */
export const INVITE_LINKS_WAITING_MAX_DEFAULT = 10;

/** Longest invite-link name, in Unicode points (DB CHECK). */
export const INVITE_LINK_NAME_MAX = 60;

/** Sliding session lifetime in days (override: SESSION_TTL_DAYS). */
export const SESSION_TTL_DAYS_DEFAULT = 90;

/** Minimum age of `last_seen_at` before an authenticated request slides the session. */
export const SESSION_TOUCH_INTERVAL_MS = 3_600_000;

/** Magic-link requests allowed per email address per hour. */
export const RATE_MAGIC_LINK_PER_EMAIL = 5;

/** Magic-link requests allowed per client IP per hour. */
export const RATE_MAGIC_LINK_PER_IP_DEFAULT = 20;

/** Magic-link callbacks allowed per client IP per hour. */
export const RATE_CALLBACK_PER_IP_DEFAULT = 30;

/** Password sign-in tries allowed per identifier per hour (D652). */
export const RATE_PASSWORD_PER_IDENTIFIER = 10;

/** Cards one person may create per minute and per hour, across all decks. */
export const ITEM_CREATE_PER_USER_PER_MINUTE = 2;
export const ITEM_CREATE_PER_USER_PER_HOUR = 50;

/** The same for platform admins, and for owners and maintainers of a communal deck. */
export const ITEM_CREATE_PER_ADMIN_PER_MINUTE = 30;
export const ITEM_CREATE_PER_ADMIN_PER_HOUR = 500;

/** Every other signed-in write (edit, archive, favorite, upload…) per person per minute. */
export const WRITE_PER_USER_PER_MINUTE = 30;

/** Random bytes in a magic-link or session token. */
export const TOKEN_BYTES = 32;

/** Minimum length of a token supplied through the environment (SMOKE_SESSION_TOKEN). */
export const MIN_SEEDED_TOKEN_LENGTH = 32;

/**
 * Per-channel overrides of the daily ingest cap (jobs per user per rolling day). Channels not
 * listed use INGEST_DAILY_CAP (env-overridable); Phase 13 sets `mcp` here. `import` counts rows (D190).
 */
export const INGEST_CHANNEL_DAILY_CAPS: Partial<Record<IngestChannel, number>> = {
  import: IMPORT_DAILY_CAP_DEFAULT,
};

/** The daily cap of every channel: its override, else `defaultCap`. */
export function ingestDailyCaps(defaultCap: number): Record<IngestChannel, number> {
  return Object.fromEntries(
    ingestChannels.map((c) => [c, INGEST_CHANNEL_DAILY_CAPS[c] ?? defaultCap]),
  ) as Record<IngestChannel, number>;
}

/** Days a closed account can be undone before the erase job deletes it. */
export const ACCOUNT_UNDO_DAYS = 7;

/** Data exports allowed per user per clock hour. */
export const EXPORT_PER_HOUR = 2;

/** Erasures one `erase-accounts` run takes on; the rest wait for the next run. */
export const ACCOUNT_ERASE_BATCH = 50;

/** Minutes an erase claim holds a row before another run may take it again. */
export const ACCOUNT_ERASE_LEASE_MINUTES = 60;

/** Schedule of the `erase-accounts` job. */
export const ACCOUNT_ERASE_CRON = '30 4 * * *';

/** Days a sign-in link is kept after the later of its expiry and its creation. */
export const MAGIC_LINK_RETENTION_DAYS = 3;

/** Days a session is kept after it expires or is revoked. */
export const SESSION_RETENTION_DAYS = 1;

/** Schedule of the `prune-sign-ins` job. */
export const SIGN_IN_PRUNE_CRON = '15 4 * * *';

/** D601: how long a cross-host sign-in hand-off token lives. */
export const HANDOFF_TTL_MS = 60_000;

/** D603: schedule of the pending custom-domain status check. */
export const DOMAIN_CHECK_PENDING_CRON = '*/10 * * * *';

/** D603: schedule of the active custom-domain status check. */
export const DOMAIN_CHECK_ACTIVE_CRON = '0 * * * *';

/** D603: schedule of the daily orphan-hostname sweep. */
export const DOMAIN_SWEEP_CRON = '15 3 * * *';

/** 072: tries per person per hour at the second step, app and recovery codes counted apart. */
export const SECOND_STEP_TRIES_PER_HOUR = 10;

/** 072: wrong app codes in a row after which the app is paused. */
export const SECOND_STEP_APP_PAUSE_AFTER = 50;

/** 072: how recent a second step must be to change methods or reset someone's. */
export const SECOND_STEP_FRESH_MINUTES = 10;

/** 072 D734: hours; the default of env `SENSITIVE_SECOND_CHECK_WINDOW` (whole hours, 1–24). */
export const SENSITIVE_SECOND_CHECK_WINDOW_DEFAULT = 4;

/** 072: passkeys one person can have. */
export const PASSKEYS_PER_PERSON_MAX = 10;

/** 072: how long the browser's passkey prompt stays valid. */
export const PASSKEY_PROMPT_MINUTES = 5;

/** 072: recovery codes made at a time. */
export const RECOVERY_CODES_COUNT = 10;

/** 072: how long a remembered device skips the second step. */
export const REMEMBER_DEVICE_DAYS = 14;
