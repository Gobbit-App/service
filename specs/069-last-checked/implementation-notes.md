# Implementation notes: 069 Last checked date

## Decisions and assumptions (unattended run)

- `checklists/review.md` has unchecked items. It is reviewer-owned and judges the requirements, not the code, so implementation went ahead and its marks are left for the PR reviewer.
- D687–D695 and migration `0045` re-checked against `main` at the start: still free.

## Deviations

- A bad month is refused by the strict request schema before the import service runs, so it was not counted as `invalid_row`. A validation hook on the import route counts it (`imports.rows_refused`). The hook also counts other schema-refused rows, which were not counted before. A caller who may not import is not counted.
- The month reaches the proposal beside the draft (as `cover` does) in `imports.service`, so `ingest/import-rows.ts` is unchanged.
- An empty or repeated `as-of` field in a sections file uses the parser's existing `empty value` / `repeated` messages.
- The category-visibility case of the to-check list can't be tested: every role with `item.publish` sees private categories. The query still applies the shared filter.
- The in-app reader is still pinned to English (D595), so Hebrew card and action text show only in unit tests; the public page is the Hebrew surface that can be seen.
- `/d/$slug/to-check` is listed in `READER_ROUTES` (its sibling `/links` is English), so the action, messages and empty text follow the deck's language. The view menu name stays English.
- The fixed view names moved to `ui/deck-views-copy.ts` to keep the English-literal ratchet down (baseline lowered).
- Screenshots showed an older layout bug at 360 px (category chips under the card's age). Fixed in this branch: the footer wraps, and age and avatar move together (`docs/bugs/log/2026-12-26-card-footer-chips-under-age.md`). It changes every card's footer on narrow phones.
- The import preview's "Last checked" is wrapped in one span so the flex row doesn't space the month away.

## E2E run (local, full suite)

291 passed, 4 failed. Both `card-actions` contrast tests and the offline-avatar test passed when run again on their own. `post-deploy-probe` times out on this machine alone too: its child process lacks the harness's `.localhost` lookup hook. This branch changes nothing it probes.
