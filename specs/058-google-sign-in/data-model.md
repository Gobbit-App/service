# Data Model: Sign in with Google

Migration `0038_google_sign_in` (renumber to the next free at implementation) plus a hand-written down file. Columns are snake_case in SQL, camelCase in Drizzle, `timestamp(… withTimezone, precision 3)` throughout. Nothing existing changes: `users`, `registration_reason` and `magic_links` stay as they are.

## `google_identities`

One Google account linked to one Gobbit account. Created at the first Google sign-in of that person; removed with the user.

| Column | Type | Notes |
|--------|------|-------|
| `id` | uuid pk | default random |
| `user_id` | uuid not null | FK `users(id)` ON DELETE CASCADE |
| `subject` | text not null | Google's stable `sub`; **unique** (`google_identities_subject_uq`) |
| `created_at` | timestamptz(3) not null | default now (the "linked at" in the registration record) |

Index: `user_id` (lookup when a user is deleted or exported). No email, name, photo, access token or refresh token is stored (FR-012, FR-013); the identity says only "this Google account may sign in this person".

**Rules**: a `sub` links at most one user (unique). A user may have more than one row only if they sign in with a second Google account whose address equals their own (not possible while an address is unique at Google), so no per-user uniqueness is enforced; the service links once and ignores a second identical `sub`. State: exists or not (no status; unlinking is out of scope).

## `google_sign_ins`

One trip to Google and back. Single use, short life.

| Column | Type | Notes |
|--------|------|-------|
| `id` | uuid pk | default random |
| `state_hash` | text not null | sha256 of the `state` (the cookie and the URL carry the raw value); **unique** (`google_sign_ins_state_hash_uq`) |
| `nonce` | text not null | random; must equal the ID token's `nonce` |
| `code_verifier` | text not null | PKCE verifier; deleted with the row |
| `next` | text | safe relative path or null (checked again on return) |
| `invite_link_id` | uuid | FK `deck_invite_links(id)` ON DELETE SET NULL; set only when the link was waiting at the start (D548) |
| `expires_at` | timestamptz(3) not null | start + 10 minutes |
| `used_at` | timestamptz(3) | set by the atomic consume |
| `created_at` | timestamptz(3) not null | default now |

Index: `expires_at` (cleanup). CHECK `used_at IS NULL OR used_at >= created_at`.

**State transitions**: `waiting` (used_at null, not expired) → `used` (consumed once, whatever the outcome that follows) | `expired` (never used). Consuming happens before the code exchange, so a failed exchange needs a new trip; that is deliberate (a replay can never retry). Expired and used rows older than a day are deleted by the next start (`DELETE … WHERE expires_at < now() - interval '1 day'`).

## Existing entities touched (no schema change)

- **User / registration**: `users.registered_via` / `registered_by` still name the door and who let the person in. The method (`mail` or `google`) is recorded in the `users.register` decision event and by the existence of the `google_identities` row created in the same transaction.
- **Waitlist entry**: `waitlist.join` gains a `proven` flag for this caller; entries move `pending → confirmed` without a mail (events already exist, with `proven` as a field).
- **Pending invites and memberships**: read and converted exactly as `signInUser` does today; nothing is accepted.

## Public config (`GET /config`)

`appConfigSchema` gains `auth: { google: boolean }`: true only when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set. No secret, id or URL is exposed.
