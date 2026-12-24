# Review log: 066 Like and useful

## Stage: analyze-and-fix (2 passes)

Pass 1 findings: CRITICAL 0 · HIGH 0 · MEDIUM 5 · LOW 4. All fixed. Pass 2: no findings.

| ID | Sev | Finding | Fix |
|----|-----|---------|-----|
| E1 | MEDIUM | FR-009 and SC-003 name link previews, but no task checked them. | T021 covers the preview tags and the private-card share page. |
| E2 | MEDIUM | FR-012 also promises no effect on search order and no notification; T009 checked neither. | Both added to T009. |
| F1 | MEDIUM | T006 was marked parallel, but it needs the table from T003, and `personal-data.test.ts` fails in between. | T006 depends on T003 and says so. |
| F2 | MEDIUM | US3 was said to need only Phase 1. Its erasure test reads totals through the card answer (T014). | Dependency on T014 stated; order text corrected. |
| F3 | MEDIUM | T016 and T026 both regenerate the API client and were listed as parallel. | T026 follows T016. |
| F4 | LOW | T002 marked parallel to T001, which it tests; T018 said to depend on T017, which it doesn't. | Markers and order corrected. |
| C1 | LOW | "The same 404 as `GET /items/{id}`" was unclear for an archived card, which `GET` answers with 200. | Contract: the same as for an unknown card. |
| E3 | LOW | SC-001 had no task. | T012 asserts the change shows before the request settles. |
| C2 | LOW | T019 did not say to cancel in-flight reads, so an older answer could overwrite the press; the plan's file list omitted `app.ts`. | Both added. |

Also checked: no member answer is cached by edit time (no ETag or Last-Modified on items), so a reaction that leaves `updated_at` alone can't be hidden by a cache.

Skipped: none.

## Stage: ponytail-review (2 passes)

Pass 1 findings: Must fix 0 · Should fix 1 · Nice to have 1. Both fixed. Pass 2: no findings.

| ID | Sev | Finding | Fix |
|----|-----|---------|-----|
| P1 | Should fix | The item mapper is built in two places. With an optional reactions dependency, forgetting one would silently drop the buttons from some answers. | T014: the dependency is required, so typecheck catches it. |
| P2 | Nice to have | The same card can be on screen twice. An add and a remove sent from both could arrive out of order and leave the wrong state stored. | D666, T019: one mutation `scope` per card and kind; T012 tests it. |

Nothing to cut: the plan's Pruned table already removed the counters, permission, limit, second button component and curator view.

Skipped: none.

## Stage: security-audit (2 passes, spec.md, plan.md and tasks.md only)

Pass 1 findings: CRITICAL 0 · HIGH 0 · MEDIUM 0 · LOW 2. Both fixed. Pass 2: no findings. These are gaps in the plan's tests and validation, not flaws in running code.

| ID | Sev | Finding | Fix |
|----|-----|---------|-----|
| S1 | LOW | No test proved that a session of one deck's own domain can't write to another deck's card. The shared `authorize()` check refuses it today. | T009 covers both directions (D599); contract and plan say so. |
| S2 | LOW | `id` had no stated format. Sibling routes accept any non-empty text, which would reach the database and the decision log. | `id` must be a uuid (400 otherwise): contract, plan, T009, T016. |

Checked, no finding: cross-site requests (the app-wide CSRF check covers `PUT` and `DELETE`), public answers (allow-list), identities in answers (strict schema), account export (only cards readable now).

Skipped: none. Accepted by the spec or plan, not counted as findings: in a two-member deck a total reveals who reacted; a member can toggle without limit, which is watched, not blocked (D664).

## Stage: readiness (final analyze, 1 pass)

CRITICAL 0 · HIGH 0 · MEDIUM 0 · LOW 0. Every FR and SC has a task, the four constrained fields are cited in T003, and the review edits contradict nothing in the spec, plan, contract or data model.

## Stage: re-read after publishing

A second read of the edited tasks, contract and quickstart against the code found two gaps, both fixed.

| ID | Sev | Finding | Fix |
|----|-----|---------|-----|
| R1 | LOW | The required mapper dependency (P1) breaks the fakes of two existing test files, which T014 did not name. | T014 names both. |
| R2 | LOW | T009 tested only refusals for deck-domain sessions. A wrong route class would turn reactions off on a deck's own domain and still pass. | T009 also covers the success case. |

Skipped: none.
