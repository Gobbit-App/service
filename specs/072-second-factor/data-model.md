# Data model: Second step at sign-in

Migration `0048_second_step.sql` with a hand-written down file. All timestamps are `timestamptz(3)`.

## New: `authenticator_apps`

| Column | Type | Notes |
|--------|------|-------|
| `user_id` | uuid, primary key | → `users`, delete cascades. One app per person |
| `key_sealed` | text, not null | base64 of nonce, tag and ciphertext (D723). Never logged, never exported |
| `confirmed_at` | timestamp, null | null = setup not finished; does not count as a method |
| `last_step` | bigint, null | the last accepted 30-second step. CHECK: not null when `confirmed_at` is not null |
| `wrong_in_a_row` | integer, not null, default 0 | CHECK 0–50. At 50 the app is paused |
| `last_used_at` | timestamp, null | |
| `created_at` | timestamp, not null | |

## New: `passkeys`

| Column | Type | Notes |
|--------|------|-------|
| `id` | uuid, primary key | what the API calls the passkey |
| `user_id` | uuid, not null, indexed | → `users`, delete cascades. At most 10 per person, checked under the user row lock |
| `credential_id` | text, not null, unique | base64url. CHECK length 1–1400 |
| `public_key` | bytea, not null | |
| `sign_count` | bigint, not null, default 0 | CHECK ≥ 0 |
| `transports` | text[], not null, default empty | hints for the browser |
| `last_used_at` | timestamp, null | |
| `created_at` | timestamp, not null | |

## New: `recovery_codes`

| Column | Type | Notes |
|--------|------|-------|
| `user_id` | uuid | → `users`, delete cascades. Primary key with `code_hash` |
| `code_hash` | text | SHA-256 hex. CHECK `^[0-9a-f]{64}$` |
| `used_at` | timestamp, null | set by `UPDATE … WHERE used_at IS NULL` |
| `created_at` | timestamp, not null | |

## New: `passkey_challenges`

| Column | Type | Notes |
|--------|------|-------|
| `session_id` | uuid, primary key | → `sessions`, delete cascades. A new prompt replaces the old one |
| `purpose` | text, not null | CHECK `setup` or `verify` |
| `challenge` | text, not null | base64url, 32 random bytes |
| `expires_at` | timestamp, not null | five minutes. Read with `DELETE … RETURNING` |

## New: `remembered_devices`

One row per browser and address where a person ticked "Remember this device" (D733).

| Column | Type | Notes |
|--------|------|-------|
| `token_hash` | text, primary key | SHA-256 hex of the cookie's random token. CHECK `^[0-9a-f]{64}$` |
| `user_id` | uuid, not null, indexed | → `users`, delete cascades |
| `domain_id` | uuid, null, indexed | → `deck_domains`, delete cascades. Null = the main address, as in `sessions` |
| `passed_at` | timestamp, not null | when the second step was really passed. Copied to `sessions.second_step_at` |
| `expires_at` | timestamp, not null | `passed_at` + 14 days, never moved. Deleted by the daily `prune-sign-ins` job |

## Changed

| Column | Change |
|--------|--------|
| `sessions.second_step_at` | new, timestamp, null. When this session passed (D719) |
| `magic_links.second_step_at` | new, timestamp, null. CHECK: null unless the purpose is `handoff` (D728) |
| `ingest_tokens.second_step_at` | new, timestamp, null. Copied from the session that made the token; null for every token that exists today (D729) |
| `ingest_jobs.auto_publish` | CHECK gains `held_second_step` (D729) |
| `ingest_jobs.raw` | no column change: the stored share gains `stepPassed`, only ever `true`, written by the server (D729) |

No backfill. The down file moves `held_second_step` to `held_not_publisher`, restores the CHECK, then drops the columns and tables.

## Input limits (`@gobbit/shared/limits`)

| Field | Rule |
|-------|------|
| `SecondStepCode.code` | trimmed, 6–32 characters; six digits = app code, otherwise recovery code |
| `PasskeyAnswer.credential` | the browser's JSON; `id` 1–1400 base64url characters; whole body ≤ 16 KB |
| `SecondStepCode.remember` | boolean, optional, default false |
| `PasskeyAnswer.remember` | boolean, optional, default false |
| `SecondStepReset.email` | the existing address schema |

| Constant | Value |
|----------|-------|
| `SECOND_STEP_TRIES_PER_HOUR` | 10, separately for app and recovery codes |
| `SECOND_STEP_APP_PAUSE_AFTER` | 50 |
| `SECOND_STEP_FRESH_MINUTES` | 10 |
| `SENSITIVE_SECOND_CHECK_WINDOW_DEFAULT` | 4, in hours; the default of the variable `SENSITIVE_SECOND_CHECK_WINDOW` (whole hours, 1–24) |
| `PASSKEYS_PER_PERSON_MAX` | 10 |
| `PASSKEY_PROMPT_MINUTES` | 5 |
| `RECOVERY_CODES_COUNT` | 10 |
| `REMEMBER_DEVICE_DAYS` | 14 |

## States

| Session | `second_step_at` | Person has a method | Can do |
|---------|------------------|---------------------|--------|
| none | null | no | everything, with an editor's role at most in decks that are not personal |
| pending | null | yes | pass the second step, sign out |
| passed | set | yes | everything the stored role allows; sensitive changes only within `SENSITIVE_SECOND_CHECK_WINDOW` of `second_step_at`, changes of methods and the reset only within `SECOND_STEP_FRESH_MINUTES` |

A set timestamp always means passed. Set without a method happens only for seeded and test sessions, because removing the last method clears it.

| Event | Effect |
|-------|--------|
| First method saved | this session passed; ten codes made; other sessions become pending by themselves |
| Second step passed | `second_step_at` = now; `wrong_in_a_row` = 0. With `remember`: the row of the token the browser sent, if any, is replaced by a new one |
| Pending cookie session with the cookie of a remembered device: same person, same `domain_id`, not expired | `second_step_at` = `passed_at` of the device, so the session is passed and as old as the real pass |
| Wrong app code at the second step (not while setting up) | `wrong_in_a_row` + 1, up to 50; the one that reaches 50 mails the person |
| Any method removed | the person's remembered devices deleted |
| Last method removed | codes deleted, unused hand-off links voided, `second_step_at` cleared on all sessions and share tokens |
| Reset by an administrator | methods and codes deleted, unused hand-off links voided, push subscriptions deleted, `second_step_at` cleared on all share tokens, all sessions ended |
| All sessions of a person ended (password set, sign out everywhere, closing, reset) | the person's remembered devices deleted |
| Deck domain fails or is removed | the domain's remembered devices deleted |
| "Forget remembered devices" | the person's remembered devices deleted; open sessions stay |
| Account closed | sessions end as today; methods stay for the 30 days |
| Account erased | everything goes with the `users` row |

## Personal data (`privacy/personal-data.ts`)

`authenticator_apps`, `passkeys`, `recovery_codes` and `remembered_devices`: `export` (dates only) and `erase`, as `password_credentials`. `passkey_challenges`: `erase` only, gone within minutes of use and with the session at the latest.
