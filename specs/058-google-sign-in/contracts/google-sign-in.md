# Contract: Sign in with Google

Two browser-navigated API routes (documented in OpenAPI like `/auth/callback`; the web never `fetch`es them), one config flag, and the error reasons the web screen understands. Behind Caddy they are reached as `/api/auth/google/start` and `/api/auth/google/callback`.

## `GET /auth/google/start`

Starts one trip. Navigated to from "Continue with Google".

| Query | Type | Notes |
|-------|------|-------|
| `next` | string, optional | safe relative path (`safeNextPath`); dropped silently when unsafe |
| `invite` | string, optional | an invite-link token; becomes `next=/join?t=<token>`; when the link still waits its id is stored on the attempt |

| Result | When |
|--------|------|
| `302` to Google's authorize endpoint, `Set-Cookie: gobbit_google=<state>; HttpOnly; SameSite=Lax; Path=/; Max-Age=600; Secure` (Secure as `COOKIE_SECURE`) | Google is on and the per-IP limit allows |
| `303` to `${APP_URL}/auth/error?reason=google_off` | `GOOGLE_CLIENT_ID` / `_SECRET` unset |
| `303` to `${APP_URL}/auth/error?reason=google_failed` | per-IP limit reached (recorded `refused · per_ip`), or discovery failed |

Authorize URL parameters: `client_id`, `redirect_uri=${API_URL}/auth/google/callback`, `response_type=code`, `scope=openid email`, `state`, `nonce`, `code_challenge`, `code_challenge_method=S256`, `prompt=select_account`, and `login_hint` only when the e2e stand-in needs it (never from a member's address).

## `GET /auth/google/callback`

| Query | Type | Notes |
|-------|------|-------|
| `code` | string | absent when Google reports an error |
| `state` | string | must equal the cookie and match an unused, unexpired attempt |
| `error` | string, optional | Google's error (`access_denied`, …) |

| Result | When |
|--------|------|
| `303` to `${callbackSuccessLocation}` with `Set-Cookie: gobbit_session=…` (same cookie, TTL and landing as `/auth/callback`) and the attempt cookie cleared | signed in or registered |
| `303` to `${APP_URL}/auth/error?reason=waitlisted` | registration is waitlist-only and the address has no account and no waiting invite; entry confirmed, no session |
| `303` to `${APP_URL}/auth/error?reason=google_cancelled` | `error=access_denied` or no `code` |
| `303` to `${APP_URL}/auth/error?reason=google_unverified` | the address is not verified at Google |
| `303` to `${APP_URL}/auth/error?reason=google_failed` | cookie missing or different, attempt unknown, expired or used, exchange or claim check failed, provider error, rate limit, onboarding failure |
| `303` to `${APP_URL}/auth/error?reason=closed` | a defensive case only: registration closed after `signInUser` chose a path (same reason the mail callback uses) |

Every response clears the attempt cookie. Nothing is created or changed on any failure; the attempt row is consumed before the code exchange, so a failed trip cannot be retried.

Without `APP_URL` (API-only deployments) failures answer `problem+json` like `/auth/callback` (`magicLinkInvalid`-style) and success redirects to `/me`.

## Signed-in result (shared by every success)

One transaction: identity resolved (D547) or person registered (D548) → `ensureOnboarding` (personal deck) → identity row inserted when new → session opened (`cookie` kind, `SESSION_TTL_DAYS`). On any throw, nothing persists.

## `GET /config` addition

```json
{ "auth": { "google": true } }
```

`false` (or absent in older clients) means: render no Google option. Cached five minutes like the rest of `/config`.

## Web: `/auth/error` reasons added

| Reason | Message intent (en; he for deck-language invite pages is not needed, deckless surface) |
|--------|------------------------------------------------------------------------------|
| `google_cancelled` | You cancelled the Google sign-in. Try again or use an email link. |
| `google_failed` | Google sign-in didn't complete. Start again, or use an email link. |
| `google_unverified` | Google hasn't verified that address. Use an email link instead. |
| `google_off` | Sign-in with Google isn't available. Use an email link. |
| `waitlisted` | You're on the waitlist. We'll email you when there's room. |

Each shows the existing "Back to sign in" action. All are English (deckless surface, D490–D502).

## e2e stand-in (`e2e/fake-google/server.mjs`)

| Endpoint | Behaviour |
|----------|-----------|
| `GET /.well-known/openid-configuration` | `issuer`, `authorization_endpoint` (browser-reachable), `token_endpoint` (container-internal) |
| `GET /authorize` | requires `client_id`, `redirect_uri`, `state`, `nonce`, `code_challenge`; redirects to `redirect_uri` with `code` and `state`; `login_hint` picks the account's email and `sub`; query `fail=cancel` returns `error=access_denied`; `unverified=1` sets `email_verified=false` |
| `POST /token` | checks `client_id`, `client_secret`, `redirect_uri`, `code_verifier` against the stored challenge, single-use `code`; returns `{ id_token }` with the claims (unsigned, `alg: none`) |
