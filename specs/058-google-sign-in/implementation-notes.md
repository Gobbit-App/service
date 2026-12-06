# Implementation notes: 058 Sign in with Google

Decisions the plan did not make, and deviations. Copied into `docs/design/auth.md` "Deviations from the plan" at close-out.

- **Identity mismatch is a field, not a level.** `lib/decision-event.ts` levels key only on `event:outcome[:reason]`, so the plan's "warn on `identity = mismatch`" is recorded as `identity: 'mismatch'` on the info-level `auth.google_callback signed_in` line. Alerting greps the field.
- **`replayed` covers unknown, used and expired attempts.** `consumeAttempt` returns null for all three; telling them apart would need an extra lookup for no user-visible difference (all end on `google_failed`).
- **Attempt clock.** `createAttempt`/`consumeAttempt` use a real `new Date()` (the `used_at >= created_at` CHECK compares with the database's `created_at`).
- **Extra callback reasons** `per_ip` and `off` added to `GOOGLE_CALLBACK_REASONS` so callback refusals have a decision event.
- **Link race** (two callbacks linking one user to two subjects) hits `google_identities_user_uq`; mapped to `identity_conflict` in the failures work (T047/T050).
- **Service worker denylist** moved from an inline array in `sw.ts` to an exported `NAVIGATION_DENYLIST` in `sw-routes.ts` so it can be tested (T032).
- **Migration test.** `packages/db/test/migrations.int.test.ts` hardcodes the rollback order; each older chain gained a `0038_google_sign_in` step.
- **Callback refusals use `failed`.** `auth.google_callback` has no `refused` outcome, so per-IP and Google-off refusals on the callback are `failed · per_ip` and `failed · off`; only `auth.google_start` records `refused`.
- **Cancelled vs denied.** `error=access_denied` records `denied`; a callback with no `code` records `cancelled`; both show `google_cancelled`.
- **Waitlisted screen** reuses the single "Try again" action (contract: existing action only); a "Join the waitlist"-style action was not added.
- **Issuer passed to the claim check.** `finishGoogle` passes `GOOGLE_ISSUER_URL` (trailing slash trimmed) to `checkIdToken`; found by the smoke e2e, where the stand-in issues tokens for its in-network URL.
- **E2E runs are sequential.** Two `pnpm test:e2e` runs in one worktree clobber the shared `e2e/test-results` directory (Playwright ENOENT on traces); the stacks themselves use their own ports and project names.
- **E2E baseline.** Four `@full` specs fail identically on `main` @ 28b376a and are not caused by this feature: both `waitlist-admin.spec.ts` invite specs (invite answers 201, spec expects 200), `card-actions.spec.ts` (light contrast) and `composer.spec.ts` (chooser by keyboard). `own-deck-note`, `about`, `app-analytics` and `profile` failed only under the parallel full run and pass alone.
- **No waitlist e2e.** The plan row for FR-007 mentions a full e2e; the e2e stack runs open registration (tasks.md header), so the waitlist gate is proven at integration tier only (`google-sign-in.waitlist.int.test.ts`, `google-sign-in.invites.int.test.ts`).
- **Extras beyond the plan** (harmless, listed for the PR): `prompt=select_account` on the authorize URL, `NAVIGATION_DENYLIST` exported from `sw-routes.ts`, callback reasons `per_ip` and `off`.
