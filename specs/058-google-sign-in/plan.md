# Implementation Plan: Sign in with Google

**Branch**: `058-google-sign-in` | **Date**: 2026-12-04 | **Spec**: [spec.md](spec.md) | **Roadmap**: `PLAN.md` § Phase 16 (stage 4), [`community-go-list.md`](../../community-go-list.md) L4 part 1

**Input**: Feature specification from `/specs/058-google-sign-in/spec.md`

**Note**: Project override of the core template (`.specify/templates/overrides/`). Written for outside readers: the repository is public.

## Summary

Add "Continue with Google" as a second way to prove an address. The browser leaves for Google through an API route, comes back to a second API route, and the API then does what the magic-link callback already does: find or register the person through the 055 registration (`signInUser`: waiting invite is the door, nothing is accepted, the gate holds), ensure the personal deck and open the same cookie session. Google adds three things only: an authorization-code exchange with PKCE (`state`, `nonce`), a `google_identities` table that recognises a returning person by Google's stable `sub`, and a short-lived `google_sign_ins` row that makes each trip single-use. No dependency is added, no profile data is copied, and mail sign-in is untouched.

## Starting point

`main` @ `98a75cd` (057 spec merged). Latest migration `0036_surveys`; 057's plan is expected to add the next one (`own_deck_note_done_at`), so this feature's migration takes the next free number when implemented (written here as `0038_google_sign_in`; renumber then). Builds on [`055`](../055-one-registration-flow/spec.md) (`signInUser`, `register`, address lock D505), [`052`](../052-invite-by-link/spec.md) (link invites, `/join?t=`) and `docs/design/auth.md` (magic links D22–D26, registration gate D222–D224, sessions D27–D31). Nothing deployed yet for this feature; MCP's `/connect` (Phase 13) does not exist in the API, so nothing here depends on it.

## Technical Context

**Language/Version**: TypeScript (strict, ESM, no build step) on Node ≥ 22

**Primary Dependencies**: Hono + `@hono/zod-openapi` (API), Drizzle (DB), React + Vite + TanStack Router/Query (web). **No new dependency** (D545): Node's `fetch`, `crypto` and `Buffer` cover the code exchange, PKCE and claim checks.

**Storage**: PostgreSQL 17. Two new tables, `google_identities` and `google_sign_ins` → [data-model.md](data-model.md).

**Testing**: Vitest (unit for claim checks and PKCE; integration for the callback against a stand-in Google client, Testcontainers), Playwright `@smoke` / `@full` with a stand-in Google service in the throwaway stack.

**E2E tier**: **smoke** for sign-in and registration through Google (sign-in is a critical journey and it crosses a deployment boundary: a third-party call, new env and secret, a redirect through another origin; constitution V). **Full** for the failure paths (cancelled, replayed, other browser, unverified), the waitlist and invite cases.

**UI reference**: "Continue with Google" → `ButtonLink document variant="ghost"` (ADR-063's landing-link pattern) in a row under `SignInForm`'s form, spaced like the `.sign-in__join` paragraph under it on `/sign-in`; the same component is used by `JoinScreen`, so both screens get it from one place. Copy is in `ui/sign-in-copy.ts` (`Record<Language, SignInCopy>`: the invite's language on `JoinScreen`, English on `/sign-in`, 054). Failure and waitlist messages are new reasons on the existing `/auth/error` screen, no new screen. No new colour, breakpoint or layout pattern; no Google logo glyph (no-glyphs rule, ADR-059): a text button, see Risks.

**Target Platform**: Docker Compose on Dokploy; PWA on Android Chrome and iOS Safari (top-level redirect, no popup, no third-party script).

**Project Type**: pnpm monorepo — API, PWA, shared packages, db.

**Performance Goals**: one Google round trip (token exchange) per sign-in, under the 10 s timeout; nothing on the request path of other routes; discovery document cached in process.

**Constraints**: web initial bundle ≤ 150 KB gzip (one anchor and a few strings); same origin everywhere (the redirect to Google is top-level navigation, so no CORS and no CSP change: `form-action` is not set and `connect-src` is not used); AI keys irrelevant.

**Scale/Scope**: a cohort of tens of people per day; hundreds of sign-ins per day at most.

## Constitution Check

| Principle | How this plan complies |
|-----------|------------------------|
| I. Layered API | Routes (`routes/auth-google.ts`) parse and redirect; rules live in `auth.service.ts` (`startGoogle`, `finishGoogle`, next to the magic-link code it reuses); SQL only in `repositories/google-sign-in.repo.ts`. The Google HTTP client is a small injected interface (`google/client.ts`) so services never touch `fetch`. |
| II. One source of truth for contracts | Query schemas and the `auth.google` config flag are Zod in `@gobbit/shared` (`auth` and `appConfigSchema`); both routes are in OpenAPI; `pnpm api:openapi` regenerates the client (flag only; the browser follows redirects, not fetches). |
| III. Invariants live in the database | `google_identities.subject` unique (one Google identity, one account); `google_sign_ins.state_hash` unique and consumed by one atomic `UPDATE … WHERE used_at IS NULL AND expires_at > now()`; FK cascade from users. Migration plus hand-written down file, round-trip tested. |
| IV. Private by default | No member data is read or shown. Tokens: the attempt cookie is HttpOnly, `SameSite=Lax`, ten minutes, useless without its server row. Outbound HTTP goes to the operator-configured issuer only (D546): ADR-048 guards URLs members share; this is a fixed host like the Resend and dead-man calls. Records hold hashes only. |
| V. Tests at the right tier | Unit, integration and e2e per the traceability table; e2e tier smoke + full as above; third party replaced at the network edge only (stand-in service), nothing inside Gobbit faked. |
| VI. Lean, offline-first web | One anchor in an existing component; no persisted query; config flag via the existing `/config` query; value imports from `@gobbit/shared` subpaths. Sign-in is online by nature. |
| VII. Simple, optional, deployable | No dependency. Google is off unless both settings are present. **Three new env vars need the maintainer's approval first** (see Needs approval); the plan stops there. `main` stays deployable: with the vars unset nothing changes. |
| VIII. Accountable by default | Every start, finish, refusal, link and silent fallback has a named event (Accountability table); hashes and ids only; limits reuse the existing env-tunable per-IP settings. |
| IX. Reuse before writing | Checked in order. Repo: `signInUser` (door, waiting invites, gate), `ensureOnboarding`, `openSessionWith`, `lockAddress`, `waitlist.join`, `safeNextPath`, `callbackSuccessLocation` / `callbackFailureLocation`, `/auth/error`, `rateLimits`, `generateToken` / `hashToken`, `GET /config`, `SignInForm`, `ButtonLink`. Stdlib: `crypto` (PKCE, random), `fetch`, `AbortSignal.timeout`. Platform: PostgreSQL unique index and atomic update for single use. Installed deps: none needed (no JWT library: the ID token comes straight from Google's token endpoint over TLS, so its signature check is optional by OIDC Core §3.1.3.7; claims are still validated). New code only for the OAuth specifics. |
| X. One UI system | UI reference line filled; existing primitives and tokens only; phone + desktop screenshots of `/sign-in`, the invite page and `/auth/error` (new reasons) in the task. |

No violations; Complexity Tracking is empty.

## Decisions this plan pins down

Reserved: D544–D555 and ADR-091 (add to `specs/README.md` at merge; 057's branch edits the same line). Reasoning in [research.md](research.md).

| ID | Decision | ADR? |
|----|----------|------|
| D544 | Authorization-code flow with PKCE (S256), `state` and `nonce`; a `google_sign_ins` row per trip, single use, ten minutes; an HttpOnly cookie holding the state ties the return to the browser that left | yes → ADR-091 |
| D545 | No new dependency and no signature check on the ID token: it arrives from the token endpoint over TLS (OIDC Core §3.1.3.7); `iss`, `aud`, `exp`, `nonce`, `sub`, `email`, `email_verified === true` are checked | yes → ADR-091 |
| D546 | Plain `fetch` with a 10 s timeout to the operator-configured issuer (default Google), not `safe-fetch`; discovery document cached in process for a day | no |
| D547 | Recognise by `sub` first (deleted users ignored), then by verified email, which links the identity only when the account has none (`identity_conflict` otherwise); `google_identities(subject unique, user_id)`; no email, name or photo stored | yes → ADR-091 |
| D548 | Unknown address: reuse `signInUser` (waiting invite is the door, nothing accepted, gate applied); a waiting link invite goes through the existing `inviteLinkUser` (locks the link, registers only if it still waits, joins in the same transaction, as the mail does, D472); `register()` takes `method: 'mail' \| 'google'` for the record only | yes → ADR-091 |
| D549 | Waitlist-only mode: `waitlist.join` with a `proven` flag (entry counts as confirmed, no confirm mail); the answer is `/auth/error?reason=waitlisted` | no |
| D550 | Landing and return use the existing `next` rules (`safeNextPath`, `callbackSuccessLocation`); `invite=<token>` becomes `next=/join?t=` as for existing accounts (D472) | no |
| D551 | Per-IP limits reuse `MAGIC_LINK_PER_IP_PER_HOUR` (start) and `CALLBACK_PER_IP_PER_HOUR` (return) with their own keys; no new limit variable | no |
| D552 | The web learns Google is on from `GET /config` (`auth.google`); the button is a document anchor to `/api/auth/google/start`, never a fetch | no |
| D553 | Failures reuse `/auth/error` with new reasons (`google_cancelled`, `google_failed`, `google_unverified`, `google_off`, `waitlisted`); the records keep the finer reason | no |
| D554 | E2E: a `fake-google` service in the e2e Compose overlay answers discovery, authorize, token; `GOOGLE_ISSUER_URL` points the API at it. Only third-party hosts are replaced | no |
| D555 | Mail stays for everyone; no unlink; no profile data (spec Clarifications, FR-005, FR-012) | no |

## Project Structure

### Documentation (this feature)

```text
specs/058-google-sign-in/
├── spec.md
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   └── google-sign-in.md  # routes, config flag, error reasons, stand-in
├── checklists/requirements.md
├── tasks.md             # /speckit-tasks
└── implementation-notes.md  # during /speckit-implement
```

### Source Code (repository root)

```text
apps/api/src/
├── env.ts                         # GOOGLE_CLIENT_ID / _SECRET / GOOGLE_ISSUER_URL (after approval)
├── google/
│   ├── client.ts                  # discovery, authorize URL, code exchange (injected interface)
│   ├── claims.ts                  # ID-token claim checks; PKCE helpers (+ *.test.ts)
├── routes/auth-google.ts          # GET /auth/google/start, /auth/google/callback
├── routes/config.ts               # auth.google flag
├── services/auth.service.ts       # startGoogle / finishGoogle beside consume(); reuses signInUser
├── services/auth.events.ts        # auth.google_* events
├── services/users.service.ts      # register(…, { method }) for the record
├── services/waitlist.service.ts   # join({ proven })
├── repositories/google-sign-in.repo.ts  # attempts + identities
├── lib/rate-window.ts             # googleStartIp / googleCallbackIp keys
└── lib/cookies.ts                 # attempt cookie
apps/api/test/                     # google-sign-in.{repo,existing,register,waitlist,invites,failures}.int.test.ts

apps/web/src/
├── ui/SignInForm.tsx, ui/sign-in-copy.ts   # the button + copy (en, he)
├── routes/sign-in.tsx, invites/JoinScreen.tsx  # pass config flag and href
└── routes/auth.error.tsx          # new reasons

packages/shared/src/               # appConfigSchema.auth, google query schemas, error reasons
packages/db/
├── src/schema/google-sign-in.ts
└── migrations/0038_google_sign_in.sql + down/
e2e/
├── fake-google/server.mjs         # stand-in (discovery, authorize, token)
├── tests/smoke/google-sign-in.spec.ts, google-sign-in-register.spec.ts
└── tests/full/google-sign-in-{link-invite,address-invite,failures}.spec.ts
infra/docker-compose.e2e.yml       # fake-google service + GOOGLE_* overlay
docs/design/auth.md, docs/adr.md (ADR-091), docs/architecture.md (row), README.md, CHANGELOG.md, infra/README.md
```

**Structure Decision**: the trip is two API routes plus rules inside `auth.service.ts`, because `signInUser`, `ensureOnboarding` and `openSessionWith` are closure-private there and moving them would be a refactor with no feature value; only the pure parts (client, claims, PKCE) are separate files so they test without a database. The web change is one component.

## Invariant → test traceability

| Invariant / rule (spec FR or D-number) | Enforced in | Test (file, tier) |
|----------------------------------------|-------------|-------------------|
| FR-017: Google only on the main host | none yet: no other host exists until Track J, so it holds trivially; J5 must keep it and adds the test there | none (vacuous until Track J) |
| FR-001, FR-016: button only when configured; off refuses | `/config` flag; route checks env; web renders flag | `config.test.ts` (unit), `auth-google.int.test.ts` (int), `SignInForm.test.tsx` (unit) |
| FR-002, FR-003: existing account by verified address; by `sub` after an address change | service + `google_identities.subject` unique | `google-sign-in.int.test.ts` (int); smoke e2e for the happy path |
| FR-004: unverified address does nothing | `claims.ts` + service | `claims.test.ts` (unit), int |
| FR-005, FR-018: mail unchanged | no change to `consume`/`requestMagicLink` | existing `auth.service.test.ts` + `sign-in.spec.ts` stay green |
| FR-006: one account, one deck, door recorded, method in the record | `register()` + `ensureOnboarding`, one transaction | int |
| FR-007: gate holds, waitlist-only → waitlist, no account or session | `signInUser` `RegistrationClosed` → `waitlist.join` | int; full e2e |
| FR-008, FR-010: waiting invites are the door, none accepted, other-address invite untouched | `signInUser` (D512) | int (counts invites and memberships before and after) |
| FR-009: Google-proven entry confirmed, invited entry marked registered | `waitlist.join({ proven })`, `markRegistered` | `waitlist.service.test.ts` (unit), int |
| FR-009, SC-003: a `pending` entry confirmed by Google gets no confirm mail | `proven` branch runs before the resend-the-confirm-mail path | `waitlist.service.test.ts` (unit), int (mailbox stays empty) |
| FR-003: a soft-deleted user's identity is ignored and replaced; an account that already has an identity is never linked to a second `sub` by address | lookups join `users.deleted_at IS NULL`; link only when the user has none; `google_identities_user_uq` | int |
| D544: the Google call runs outside any database transaction | service order: cookie check, consume attempt, exchange, claims, then one transaction | unit (fake client asserts no transaction is open during the exchange) |
| FR-011: link invite through Google registers and joins once; a used or revoked link admits nobody | `inviteLinkUser` (link row locked) | int (two strangers, one link, waitlist mode); full e2e |
| FR-012, FR-013: only `sub` and verified address kept; no credentials | schema (no email/name column), client discards tokens | schema test in `enums.test.ts` style + int asserting stored columns |
| FR-014: cancelled, denied, stale, replayed, forged, other-browser end on `/auth/error`, nothing created | atomic attempt consume + cookie compare + claim checks | int per reason; full e2e (cancel, replay) |
| FR-015: rate limits and recorded refusals | `rateLimits` keys | int |
| D544 single use / ten minutes | `google_sign_ins` atomic update | `google-sign-in.repo.int.test.ts` (int) |
| Migration reversible | down file | existing migration round-trip test |

## Accountability

| Decision | Event / audit row | Outcomes · reasons | Fields (ids/hashes only) | Level | Watched | Alert threshold (default) | Test |
|----------|-------------------|--------------------|--------------------------|-------|---------|---------------------------|------|
| Google trip started or refused | `auth.google_start` | `started`; `refused` · `per_ip`, `off` | requestId, ipHash, surface (`sign_in`, `invite`), linkId | info / warn on refused | aggregate by outcome; rate | `refused · per_ip` > 20/h | `auth.service.test.ts`, int |
| Return handled | `auth.google_callback` | `signed_in`, `registered`, `waitlisted`; `failed` · `cancelled`, `denied`, `state_mismatch`, `replayed`, `expired`, `provider_error`, `claims_invalid`, `unverified`, `closed`, `onboarding`, `identity_conflict` | requestId, ipHash, userId, created, via (door), identity (`linked`, `matched`, `mismatch`) | info; warn on `failed` and on `mismatch` | aggregate by reason; finished ÷ started per hour; instance for `mismatch` | `failed · state_mismatch` + `replayed` > 20/h (probes); `provider_error` > 10/h; finished ÷ started < 50% over 1 h with ≥ 10 starts; any `identity = mismatch` or `failed · identity_conflict` | int per reason |
| Registration through Google | `users.register` (existing) with `method: 'google'` | `created`, `existing`, `refused · registration_closed` | via, actorId, emailHash, requestId | info | existing alerts | existing | `users.service.test.ts` |
| Waitlist entry proven by Google | `waitlist.join` (existing) with `proven: true` | `accepted`, `confirmed` | entryId, emailHash | info | existing | existing | `waitlist.service.test.ts` |
| Attempt cleanup | none: expired `google_sign_ins` rows are deleted at the next start, no person is affected | n/a | n/a | n/a | n/a | n/a | repo int |

**Operator controls**: `MAGIC_LINK_PER_IP_PER_HOUR` and `CALLBACK_PER_IP_PER_HOUR` (existing, defaults 20 and 30) bound start and return; unsetting `GOOGLE_CLIENT_ID` turns Google off without a code change. Runbook: a new "Google sign-in (058)" table in `infra/README.md` § Registration with the `jq` queries and thresholds above.

## Rollout

- **Migrations**: `0038_google_sign_in` (two new tables, no backfill, reversible by its down file).
- **Env / config**: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_ISSUER_URL` (all optional, none a deploy blocker) → README env table, `x-api-env` in `infra/docker-compose.yml`, the e2e overlay, `CHANGELOG.md` (**Action required** only for the operator who turns Google on: create the client, set the two secrets).
- **API client**: `pnpm api:openapi` needed (config flag, two route entries).
- **Deploy order / flags**: ship dark (vars unset, no button). Then: privacy notice names Google (E7a) → register the OAuth client (consent screen "External", published to production, scopes `openid email` only, redirect URI `${API_URL}/auth/google/callback`, privacy-policy link) → set the two vars in Dokploy → redeploy → smoke by hand → tell the cohort.

## Risks

| Risk | Likelihood / impact | Mitigation |
|------|---------------------|------------|
| Account takeover through an unverified or recycled Google address | L / H | `email_verified === true` required (FR-004); match by `sub` first; link by address only to an account with no identity yet, so a recycled address never reaches a linked account (`identity_conflict`); `mismatch` and `conflict` alerts; the same trust level as a mail link, which also proves only control of an address |
| Sign-in CSRF / login mix-up (attacker's Google account signed into the victim's browser) | M / M | `state` bound to the browser by cookie and to a single-use row; `nonce` and PKCE; attempt expires in ten minutes |
| No ID-token signature check looks like a shortcut | M / L | It is the spec's allowed path for a token received straight from the token endpoint over TLS; the issuer host is operator configuration (like `API_URL`); there is no https check because the e2e stack runs the production image against an http stand-in; the premise is recorded in ADR-091. If a later feature accepts tokens from the browser, a JWKS check is required then |
| The e2e stand-in drifts from Google | M / L | It implements only discovery, authorize and token with the same claims; one manual smoke against real Google is in the rollout |
| Brand rules: Google's guidelines ask for the Google "G" on a sign-in button; our UI rule forbids logo glyphs | M / L | Ship a text button; revisit by amending ADR-059 if Google requires the mark (settle before starting) |
| Service-worker navigation fallback swallows `/api/auth/google/*` | L / H | Check `sw-routes.ts` denylist covers `/api/`; add a case to `sw-routes.test.ts` |
| Migration number clashes with 057's | M / L | Take the next free number at implementation |
| A stale `google_sign_ins` row set grows | L / L | Expired rows deleted on each start; a single indexed delete |

## Needs approval

Constitution VII: no new environment variable without the maintainer's approval first. **Approved by the maintainer on 2026-12-04**; the implementation PR links the approval.

| Name | Purpose | Default | Optional / required |
|------|---------|---------|---------------------|
| `GOOGLE_CLIENT_ID` | OAuth client id; Google is on only when both id and secret are set | unset (Google off) | optional |
| `GOOGLE_CLIENT_SECRET` | OAuth client secret (server side only, never in `/config`, logs or the repo) | unset | optional; required when the id is set (env validation) |
| `GOOGLE_ISSUER_URL` | Where discovery, authorize and token live; only the e2e overlay changes it | `https://accounts.google.com` | optional |

No other variable is added: the per-IP limits reuse `MAGIC_LINK_PER_IP_PER_HOUR` and `CALLBACK_PER_IP_PER_HOUR`.

## Settle before starting

- [x] Maintainer approved the three variables above (2026-12-04).
- [ ] A Google Cloud project and an OAuth client for production (and one for any staging host), consent screen published, redirect URI registered per host (Track J custom hosts are out of scope).
- [ ] E7a's privacy notice names Google as the sign-in provider before Google is turned on in production.
- [ ] Brand call: text-only button, or amend ADR-059 for the Google mark.

## Pruned after review

Removed from the first draft (ponytail review, 2026-12-04): the separate `auth.google_identity` event (now a field on the callback event); the `invitesWaiting` count (an extra query for a log field; the existing `deck_invite.convert` records already show it); the stale-copy fallback for the discovery cache; the https-only check on the issuer; the "return to `/join` and tap Join" step for strangers on a link invite (the existing `inviteLinkUser` already registers and joins in one locked step); the `login_hint` parameter.

## Complexity Tracking

None: no principle is broken.
