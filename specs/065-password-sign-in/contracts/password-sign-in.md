# Contract: Password sign-in

All bodies are JSON and required, so another site's plain form cannot send them, and there is no CORS. Errors are `application/problem+json`. No answer, log or event contains the password or the token; validation problems name the field, never its value.

## `POST /auth/magic-link` (changed)

| Field | Type | Notes |
|-------|------|-------|
| `email`, `next`, `invite` | as today | |
| `setPassword` | `true`, optional | mail a password link instead of a sign-in link |

| Result | When |
|--------|------|
| `200 {ok: true}` | as today, whatever the address is |
| `400` validation | `setPassword` on a deck host (recorded `refused · wrong_host`) |
| `429` | the existing per-address and per-IP limits, counted together with sign-in links |

Without the field, behaviour and bytes are those of today. The mail for a password link carries `${APP_URL}/set-password#t=<token>&email=<address>`, both URL-encoded; its language follows the invite, as today.

## `GET /auth/callback` (changed)

A token whose row has `sets_password` is refused as `invalid` (`/auth/error?reason=invalid`) and stays unused.

## `POST /auth/password` (new, `main-only`, no session needed)

| Field | Type | Notes |
|-------|------|-------|
| `token` | string, 1–200 | from the mail |
| `email` | string, ≤ 254 | must equal the link's address after normalising |
| `password` | string | `PASSWORD_MIN`–`PASSWORD_MAX`, raw cap `PASSWORD_RAW_MAX` |

Order: validate → per-IP limit → hash → transaction (link checks, address lock, consume, resolve or register, write credential, expire hand-off and other password links, end sessions, open session).

| Result | When |
|--------|------|
| `200 {next, created}` + `Set-Cookie: gobbit_session` | password set; `next` as the sign-in callback computes it, `created` when the person is new |
| `400` validation | password length or a malformed body; the link is not used |
| `410` gone | unknown, used or expired link, sign-in link, address mismatch, closed account, invitation gone, registration refused; one body for all |
| `429` | per-IP limit |

## `POST /auth/password/sign-in` (new, `main-only`, no session needed)

| Field | Type | Notes |
|-------|------|-------|
| `identifier` | string, 1–254 | trimmed, lower-cased; contains `@` → address, else username |
| `password` | string, 1–`PASSWORD_RAW_MAX` characters | |

Order: validate → per-IP limit → per-identifier limit → look up → one verification (real or dummy) → transaction (lock credential, same hash, account open, open session).

| Result | When |
|--------|------|
| `204` + `Set-Cookie: gobbit_session` | signed in |
| `401` `/problems/sign-in-refused` | unknown identifier, no password, wrong password, closed account; identical body and headers |
| `429` + `Retry-After` | either limit; identical for known and unknown identifiers |

A stale session cookie on either new route is ignored, not refused (`LENIENT_PATHS`). The web treats this `401` as a form error, not as an ended session. The client itself clears its cached data, then navigates to `safeNext(next)`.

## Web route `/set-password`

Public path, English, outside the member frame. States: form (address shown read-only) → optional username step (new people only) → `next`; "link no longer works" with a way to ask again (`410`, or a missing or malformed fragment); field error; limit reached; offline.

## Account export

`password: { setAt: string, changedAt: string } | null`.
