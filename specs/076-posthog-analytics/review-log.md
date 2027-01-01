# Review log: 076 PostHog analytics

All stages were done by the same session that wrote the documents. No independent reader has seen them.

## Stage: analyze-and-fix (2 passes)

Pass 1 findings: CRITICAL 0 · HIGH 1 · MEDIUM 3 · LOW 5. All fixed. Pass 2 (script for requirements, field citations, task order and paths) found the last one, I6.

| ID | Sev | Finding | Fix |
|----|-----|---------|-----|
| C1 | HIGH | T005 and T022 cited groups (`CaptureBody`, `Campaign.utm_*`) and not each constrained field | Each field cited with `data-model.md` and `Entity.field` |
| I1 | MEDIUM | T009 left open whether production gets the deletion key only in the worker | Checked: production is layered on the base file, whose worker has its own block. Stated, with a test |
| I2 | MEDIUM | T009 and T017 both seemed to remove the same Umami service | T009 takes the local one, T017 the one of the e2e stack |
| U1 | MEDIUM | Tests that will break were not named (`shell-check.test.ts`, `smoke/web.spec.ts`, five full specs) | Named in T010, T018, T019 |
| U2 | LOW | T017 did not say where the stand-in's port is set | Files named |
| I3 | LOW | T007, T015 and T025 can run in parallel but were not marked | Marked |
| I4 | LOW | The quickstart looked a deck's name up in an admin page that doesn't show it | A query on our own database |
| I5 | LOW | The empty-query form of the proxy rewrite was not tested | Tested with the Caddy we ship; the exact form is in D790 |
| I6 | LOW | T004 was marked parallel but needs T003 of the same phase | Marker removed |

Skipped: none.

## Stage: ponytail-review (1 pass)

Should fix 1 · Nice to have 1. All fixed.

| # | Finding | Fix |
| --- | --- | --- |
| 1 | Missing case: a public page the browser restores after "back" would count time without a page view | It counts as opened again (spec edge case, D794, T013, T014) |
| 2 | Lean: passing the deck to link previews needs extra code for no use | Left out (plan, Pruned); S1 below gives the stronger reason |

## Stage: security-audit (1 pass)

Focused design review of the spec, plan, contract, data model and tasks (guidance mode, no full audit). No code exists yet to test.

| ID | Severity | Finding | Fix |
|----|----------|---------|-----|
| S1 | MEDIUM | A deck id on link previews would tell a private card from a missing one, which are built to look the same | Previews never carry a deck (FR-009, SC-002, contract §2, T011, T018) |
| S2 | MEDIUM | The proxy passed PostHog's answer on, so a page or header from another company could be served from our address | Only the status code is passed on (FR-005, contract §3 and §4, D790, T010). Tried against a server that sets a cookie and answers a script: the browser got an empty body |
| S3 | LOW | After signing out, the member's id stayed in the tab's visit record on a shared device | The record is removed on sign-out (data model, T016) |

Checked and not raised:

- Personal request headers, cookies and the query: none arrived in the local test of the proxy.
- The deletion key: one service, no error or log text, refused if put in the public setting; redirects are not followed.
- The project number in the deletion address: digits only.
- Made-up events through our address: possible directly at PostHog anyway; accepted in the spec.
- Events after the deletion request: the account has been closed and signed out since the start of the waiting period.

Totals: 3 found, 3 fixed, 0 skipped.

## Stage: readiness

Final analyze: no findings. After merging `main` (#330, limits per person): no task or path changes. A question refused by a limit counts as `failed`; a refused search, favorite, reaction or survey answer sends nothing.
