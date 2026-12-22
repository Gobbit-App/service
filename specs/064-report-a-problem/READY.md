STATUS: IMPLEMENTED

# 064 Report a problem — readiness

There are no blocking open questions, no unresolved CRITICAL or HIGH findings and no uncovered constrained fields.

## Blocking open questions

None. **OQ-1** (env-var approval for the report limits) was resolved by the maintainer on 2026-12-21. The three limits are code constants in `@gobbit/shared/reports`: `REPORT_DAILY_CAP` 20, `REPORT_VISITOR_PER_IP_PER_HOUR` 5 and `REPORT_VISITOR_DECK_DAILY_CAP` 50. FR-021 is reworded, T006 is removed, and no env var, README env row, Compose change or CHANGELOG entry is needed. plan.md records this as a constitution VIII exception, following the 056 survey limits and `PUBLIC_READ_PER_HOUR`.

## Clarification assumptions (spec.md § Clarifications, all `(assumed)`)

1. Members report on shared and communal decks. Visitors report only on public communal decks. Personal decks never take reports.
2. Any member who can see the published card can report, in any role. So can visitors with no session.
3. A fixed reason (wrong or outdated, broken link, inappropriate, other), plus an optional plain-text note of at most 500 characters. The note is required for "other".
4. Reports go to owners and maintainers only.
5. Reports appear in a Reports section of the existing review area, with its own count. The Review entry counts proposals plus cards with open reports.
6. A curator closes all of a card's open reports at once, as Fixed or Dismissed. Archiving or deleting the card closes them as "Card removed". A reporter can withdraw their own report. A closed report never reopens.
7. A member sees a Notifications notice for "Fixed" for 14 days, not counted on the bell. Other outcomes and visitors get no notice.
8. Curators get no push or mail for new reports (FR-017).
9. Closed reports are kept 90 days, then deleted. Open reports stay until closed (FR-015).
10. Reports have their own store, not the card activity log.
11. Limits are code constants, not env vars. This was a maintainer decision, no longer an assumption.
12. A member's reports are in their export. Erasure keeps the reports, with the reporter removed ("Former member").

## Constrained-Field Coverage (final analyze)

| Field | Implementing tasks | Result |
|-------|--------------------|--------|
| `card_reports.id`, `.deck_id`, `.item_id`, `.closed_at`, `.updated_at` | T001 | covered |
| `card_reports.created_at` | T001, T012 | covered |
| `card_reports.from_visitor` | T001, T027 | covered |
| `card_reports.reporter_user_id` | T001, T003, T027 | covered |
| `card_reports.reason` | T001, T004, T010 | covered, consistent |
| `card_reports.note` | T001, T003, T004, T010, T016 | covered, consistent; T004/T005 add the control/bidi rule from the security audit |
| `card_reports.state` | T001, T019 | covered |
| `card_reports.closed_by_user_id` | T001, T003, T038 | covered |

12 of 12 fields covered. No unresolved citations and no contradictions.

## Review stages (review-log.md)

| Stage | Passes | Found | Fixed | Skipped |
|-------|--------|-------|-------|---------|
| analyze-and-fix | 2 | 8 (0 CRITICAL, 1 HIGH, 4 MEDIUM, 3 LOW) | 8 | 0 |
| ponytail-review | 2 | 2 (should-fix) | 2 | 0 |
| security-audit | 2 | 2 (1 LOW, 1 INFO) | 2 | 0 |
| readiness (final analyze) | 1 | 1 LOW (the spec edge case did not mention the note character stripping) | 1 | 0 |

No findings were skipped. Noted but not raised: the race on the member daily cap (a check followed by an insert) can overshoot by one or two reports under concurrent requests. At community scale that is accepted.

## Next step

`/speckit-implement`.
