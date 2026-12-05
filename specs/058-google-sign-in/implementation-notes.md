# Implementation notes: 058 Sign in with Google

Decisions the plan did not make, and deviations. Copied into `docs/design/auth.md` "Deviations from the plan" at close-out.

- **Identity mismatch is a field, not a level.** `lib/decision-event.ts` levels key only on `event:outcome[:reason]`, so the plan's "warn on `identity = mismatch`" is recorded as `identity: 'mismatch'` on the info-level `auth.google_callback signed_in` line. Alerting greps the field.
- **`replayed` covers unknown, used and expired attempts.** `consumeAttempt` returns null for all three; telling them apart would need an extra lookup for no user-visible difference (all end on `google_failed`).
- **Attempt clock.** `createAttempt`/`consumeAttempt` use a real `new Date()` (the `used_at >= created_at` CHECK compares with the database's `created_at`).
- **Extra callback reasons** `per_ip` and `off` added to `GOOGLE_CALLBACK_REASONS` so callback refusals have a decision event.
- **Link race** (two callbacks linking one user to two subjects) hits `google_identities_user_uq`; mapped to `identity_conflict` in the failures work (T047/T050).
- **Service worker denylist** moved from an inline array in `sw.ts` to an exported `NAVIGATION_DENYLIST` in `sw-routes.ts` so it can be tested (T032).
- **Migration test.** `packages/db/test/migrations.int.test.ts` hardcodes the rollback order; each older chain gained a `0038_google_sign_in` step.
