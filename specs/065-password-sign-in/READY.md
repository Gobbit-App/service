STATUS: IMPLEMENTED

# 065 Password sign-in — readiness

There are no blocking open questions, no unresolved CRITICAL or HIGH findings and no uncovered constrained fields.

## Blocking open questions

None. The plan's "Settle before starting" asks the maintainer to confirm the first assumption below, because it shapes the whole feature.

## Clarification assumptions (spec.md § Clarifications, all `(assumed)`)

1. The mail link stays for everyone and stays the first form on the sign-in page.
2. Joining, a first password and a reset are one flow: a mailed link that opens a page to choose a password.
3. A new person who chooses a password gets one mail. The go list's "no mail at all" (H12) holds for Google only.
4. A username is optional: offered after joining, and usable in place of the address once set.
5. "Lockout" pauses password tries for one address or username after 10 in an hour. The account is never locked.
6. Length is the only rule: 12 to 128 characters.
7. Setting a password ends all of the person's sessions, on every device and deck domain.
8. Password sign-in is offered on the main address only, not on a deck's own domain.
9. No change by typing the old password, and no way to remove a password.
10. No "your password was changed" mail.

## Constrained-Field Coverage (final analyze)

| Field | Implementing tasks | Result |
|-------|--------------------|--------|
| `password_credentials.user_id`, `.password_hash`, `.created_at`, `.updated_at` | T006 | covered |
| `magic_links.sets_password` | T006 | covered |
| `Input limits.PASSWORD_MIN`, `.PASSWORD_MAX`, `.PASSWORD_RAW_MAX`, `.RATE_PASSWORD_PER_IDENTIFIER` | T005 | covered |

9 of 9 covered. No unresolved citations and no contradictions.

## Review stages (review-log.md)

| Stage | Passes | Found | Fixed | Skipped |
|-------|--------|-------|-------|---------|
| analyze-and-fix | 2 | 5 (0 CRITICAL, 1 HIGH, 3 MEDIUM, 1 LOW) | 5 | 0 |
| ponytail-review | 2 | 4 (2 must-fix, 2 should-fix) | 4 | 0 |
| security-audit | 2 | 2 (1 MEDIUM, 1 LOW) | 2 | 0 |
| readiness (final analyze) | 1 | 0 | 0 | 0 |

No findings were skipped. Accepted: knowing both the address and the username of one person gives 20 tries an hour instead of 10 (D652).

## Next step

`/speckit-implement`, after the two checks under "Settle before starting" in plan.md.
