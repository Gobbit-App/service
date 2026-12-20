# Implementation notes: 062 Custom deck domains

## Decisions

Decisions the plan did not make, appended per task.

- T011: added `tldts` (^7.6.7) to `apps/api` for public-suffix-aware hostname validation of custom domains.

## Deviations

Deviations from the plan or spec, appended per task. Copy them into `docs/design/` at close-out.

- T024: `cloudflare.ts` answers `{ ok: false, error: 'not_found' }` for an HTTP 404 (every other failure stays `provider_error`), so the status rule (active → failed on a 404 for the id) and restore (re-create on 404) can tell a gone hostname from a flaky provider. The plan listed a single `provider_error` result.
- T024: `sweep` reads the zone with one `list()` call and does not page; Cloudflare returns 20 hostnames per page by default, so a zone past that leaves orphans for a later run (fine at the expected volume; add paging if the zone grows).
