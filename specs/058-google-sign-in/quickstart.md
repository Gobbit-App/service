# Quickstart: validating Sign in with Google

Runnable checks that prove the feature end to end. Contracts: [contracts/google-sign-in.md](contracts/google-sign-in.md); tables: [data-model.md](data-model.md).

## Prerequisites

- Docker + Compose ≥ 2.24 (the e2e stack), pnpm, Node ≥ 22.
- For the local app against the stand-in: `GOOGLE_CLIENT_ID=fake`, `GOOGLE_CLIENT_SECRET=fake`, `GOOGLE_ISSUER_URL=http://localhost:4010` and `node e2e/fake-google/server.mjs` (port 4010). Without these three variables the app behaves as before (scenario 8).

## Automated

```bash
pnpm typecheck && pnpm lint
pnpm test:unit        # claims, PKCE, config flag, SignInForm, sign-in copy
pnpm test:int         # google-sign-in.*.int.test.ts, waitlist, users.register
pnpm api:openapi      # no drift after the route and config change
pnpm test:e2e         # smoke: google-sign-in*.spec.ts; full (google-sign-in-*.spec.ts) runs nightly
```

## Manual scenarios (map to the spec)

1. **Existing member, no mail** (story 1): sign up `ana@example.test` by mail link; sign out; on `/sign-in` choose Continue with Google with that address at the stand-in. Signed in as Ana, no new mail in the mailbox, `google_identities` has one row.
2. **Same account either way** (story 1.2): sign out, sign in by mail link, then by Google: one user row for the address.
3. **New person, registration open** (story 2.1): `REGISTRATION_MODE=open`; a fresh address through Google gives a user with `registered_via = open_sign_in`, a personal deck, the consent question, and no mail.
4. **Waiting invite is the door, nothing accepted** (story 2.2, FR-010): have an owner invite `noa@example.test` to a deck, do **not** open the mail, sign in with Google as Noa. The user's `registered_via` is `deck_invite`, the deck invite is a pending membership, Noa lands on the personal deck.
5. **Waitlist-only** (story 3): `REGISTRATION_MODE=waitlist`; a fresh address through Google ends on `/auth/error?reason=waitlisted`; no user, no session; a confirmed waitlist entry exists, no mail sent; repeat: still one entry.
6. **Link invite** (story 4.1): open `/join?t=<token>` signed out, choose Google with a fresh address: registered with door `link_invite` and a member of the deck in the same step. Repeat with a second fresh address on the same single-use link: not admitted (waitlist mode: the waitlist answer).
7. **Different address than the invite** (story 4.2): invite `a@example.test` by mail, sign in with Google as `b@example.test`: `b` has an account, `a`'s invite is unchanged and no `a` user exists.
8. **Off** (story 5.1): unset the variables and restart; `/sign-in` shows no Google button; `GET /api/auth/google/start` lands on `/auth/error?reason=google_off`.
9. **Failure paths** (story 5): at the stand-in choose cancel → `google_cancelled`; reuse a returned URL → `google_failed`; open the returned URL in a second browser → `google_failed`; choose unverified → `google_unverified`. Each leaves no new row in `users` or `google_identities`.
10. **Records** (SC-007): `docker compose logs api | jq -c 'select(.event|startswith("auth.google"))' | jq -c '[.event,.outcome,.reason]' | sort | uniq -c` shows a start and a finish for each trip, by hash only (no address).

11. **Deleted account** (FR-003): soft-delete a user that signed in with Google (`deleted_at` set in SQL), then sign in with Google again with the same Google account: a new user is created (waitlist rules permitting), no error, and the old identity row now points at the new user.
12. **Recycled address** (FR-003): with an account linked to Google account A, sign in at the stand-in as a different `sub` with the same address: `/auth/error?reason=google_failed`, nothing changes, and an `identity_conflict` record exists.

## Before first production use

- [ ] Maintainer approved `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_ISSUER_URL`.
- [ ] Privacy notice names Google (E7a).
- [ ] Real Google client created; redirect URI is `${API_URL}/auth/google/callback`; consent screen published.
- [ ] One manual sign-in by Google on the deployed host, then SC-004/SC-006 checks from the records.
