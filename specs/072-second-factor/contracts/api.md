# API contract: Second step

All schemas in `packages/shared/src/schemas/second-step.ts`. Errors are `application/problem+json`. "Cookie" = a cookie session; a bearer session gets the existing `cookie-session-required` refusal.

## Problem `/problems/second-step-required` (403)

| Field | Values |
|-------|--------|
| `reason` | `pending` (has a method, not passed), `not_set_up` (needs one to do this), `not_fresh` (passed too long ago: ten minutes for †, the window for "Sensitive changes") |

## At sign-in (`route-scope`: `scoped-ok` unless stated; all in `PENDING_ROUTES`)

| Route | Body | Answer |
|-------|------|--------|
| `GET /auth/second-step` | – | 200 `{ app: boolean, passkey: boolean }`. The web knows from `app/host.ts` whether it is on a deck domain and where the main address is |
| `POST /auth/second-step` | `{ code, remember? }` | 204. 422 `second-step-refused` for every wrong, used, expired or unusable code; 429 with `Retry-After` when the tries are used up |
| `POST /auth/second-step/passkey-options` (`account`) | – | 200 the browser's request options. 422 when there is no passkey |
| `POST /auth/second-step/passkey` (`account`) | `{ credential, remember? }` | 204, or 422 `second-step-refused` |

Cookie only. They also work in a passed session and then renew `second_step_at` (for `not_fresh`). In a session of a person without a method, both POSTs answer 422.

With `remember: true`, a 204 also sets the device cookie: a random token, HttpOnly, SameSite=Lax, Path=/, 14 days, never with a Domain. It is `gobbit_device` on the main address (Secure as the session cookie) and `__Host-gobbit_device` (always Secure) on a deck domain. A new one replaces the one the browser sent. Without `remember`, no device cookie is set or changed. Signing out keeps it.

On any request with a pending **cookie** session and the device cookie of the same person and address, the session becomes passed before the gate looks at it (D733). There is no route for this. A bearer session never uses the cookie.

## Settings (`route-scope`: `account`, cookie only)

| Route | Body | Answer |
|-------|------|--------|
| `GET /me/second-step` | – | 200 `{ app: { addedAt, lastUsedAt, paused } \| null, passkeys: [{ id, addedAt, lastUsedAt }], recoveryCodesLeft, rememberedDevices: number, required: boolean }`. `rememberedDevices` counts those not expired, on every address. `required` = the person is a maintainer or owner of a deck that is not personal, or a platform administrator |
| `POST /me/second-step/app` † | – | 200 `{ key, uri }`. 409 when an app is already set up |
| `POST /me/second-step/app/confirm` † | `{ code }` | 200 `{ recoveryCodes: string[] \| null }`; codes only for the first method. 422 wrong code, 409 no setup started, 429 |
| `DELETE /me/second-step/app` † | – | 204, 404 |
| `POST /me/second-step/passkeys/options` † | – | 200 the browser's creation options. 409 at ten |
| `POST /me/second-step/passkeys` † | `{ credential }` | 200 `{ recoveryCodes: string[] \| null }`. 422, 409 |
| `DELETE /me/second-step/passkeys/{id}` † | – | 204, 404 (also for someone else's) |
| `POST /me/second-step/recovery-codes` † | – | 200 `{ recoveryCodes }`. 409 without a method |
| `DELETE /me/second-step/devices` | – | 204, also when there are none. Forgets all remembered devices; no fresh step needed, since it only makes the account ask more |

† needs `second_step_at` within ten minutes when the person has a method, else 403 `not_fresh`.

Answers with a key or codes carry `Cache-Control: no-store`.

## Administration (`route-scope`: `admin`)

| Route | Body | Answer |
|-------|------|--------|
| `POST /admin/second-step-reset` | `{ email }` | 204. 404 `nothing-to-reset` for no account or no method. 403 `not_fresh` |

Every `/admin/*` route: 403 `not_set_up` for an administrator without a passed second step; the 404 for everyone else is unchanged. Every method but GET: 403 `not_fresh` when the pass is older than the window.

## Sensitive changes (D734)

The window is `SENSITIVE_SECOND_CHECK_WINDOW`, four hours by default (data-model.md "Input limits").

The closed list. It applies in shared and communal decks, never in a personal one. "Everyone": whoever the permission allows. "Administrator": only a platform administrator who maintains or owns the deck, and only when it is communal. Order of answers: 404, the permission (for `PUT /decks/{id}/owner` also that the caller's account owns the deck), `not_set_up`, `not_fresh`. Nothing is written on a refusal.

| Route | What | Asked of |
|-------|------|----------|
| `POST /decks` | `kind: communal` (platform administrators only; no deck yet, so no deck kind applies) | every caller |
| `DELETE /decks/{id}` | all | everyone |
| `PUT /decks/{id}/owner` | all | everyone |
| `PATCH /decks/{id}` | `slug`, `isPublic`, `surveysPublic` or `autoPublishShares` in the body | everyone |
| `PATCH /decks/{id}` | only `name` or `language` | administrator |
| `PATCH /decks/{id}/members/{userId}`, `DELETE /decks/{id}/members/{userId}` | all | everyone |
| `POST /decks/{id}/invites`, `DELETE /decks/{id}/invites/{inviteId}` | all | everyone |
| `POST /decks/{id}/invite-links`, `DELETE /decks/{id}/invite-links/{linkId}` | all | everyone |
| `PATCH /decks/{id}/categories/{categoryId}` | `visibility` in the body | everyone |
| `PATCH /decks/{id}/categories/{categoryId}` | only `name` | administrator |
| `POST /decks/{id}/categories` | `visibility` in the body | everyone |
| `POST /decks/{id}/categories` | without `visibility` | administrator |

## Changed

- Deck DTO: `role` is the role in force; optional `heldRole: 'maintainer' | 'owner'` only when lowered.
- Every deck route: 403 `second-step-required` (`not_set_up`) in place of the generic 403 when only the second step is missing.
- `POST /me/deletion`: when the account owns a deck that is not personal, 403 `not_set_up` without a passed step and `not_fresh` when it is older than the window.
- `autoPublish` outcomes gain `held_second_step`. Its text names both causes (contracts/ui.md).
- `POST /me/ingest-tokens`: same answer; the token remembers whether the session had passed. `POST /ingest` ignores a `stepPassed` sent by a client.
- Account export: a `secondStep` section with dates only.
