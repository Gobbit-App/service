# Review log: 068 Production monitoring

How it was done: pass 1 of each stage checked spec, plan, tasks and contracts together, by hand against each review's list of checks. Pass 2 ran after the fixes with the review skills loaded, over the same files. Fixes from pass 2 were re-checked on the lines they touched.

## Stage: analyze-and-fix (2 passes)

Pass 1 findings: CRITICAL 0 · HIGH 0 · MEDIUM 3 · LOW 4. All fixed. Pass 2: MEDIUM 2 · LOW 2, listed under readiness.

| ID | Sev | Finding | Fix |
|----|-----|---------|-----|
| E1 | MEDIUM | `docs/design/metrics.md` shortens one metric name, so the planned test that ties the rules to that file would fail. | A task writes the name in full. |
| F1 | MEDIUM | FR-014 said one command also applies the collector's configuration; a deploy does that. | FR-014 reworded. |
| E2 | MEDIUM | CI pulls test images before the tests; the two new images were not in the list. | Added to T004 and the plan. |
| B1 | LOW | FR-003 limited memory to a "fixed share". | 256 MB. |
| B2 | LOW | "Failed request" was not defined in FR-009. | 5xx, not 4xx. |
| E3 | LOW | `docs/design/api-conventions.md` says "until a monitoring backend exists", which this feature makes untrue. | Added to T017 and the plan. |
| C1 | LOW | Going back to a commit from before this feature removes the collector; nothing said so. | Row in the plan's risks. |

Skipped: none.

## Stage: ponytail-review (2 passes)

Pass 1 findings: Must fix 0 · Should fix 0 · Nice to have 1. Fixed. Pass 2: no findings.

| ID | Sev | Finding | Fix |
|----|-----|---------|-----|
| P1 | Nice to have | The push script had a condition for a missing page file, needed only while the feature is being built. | Condition removed; the test uses a stand-in until T014. |

The plan's Pruned list names what was considered and left out.

Skipped: none.

## Stage: security-audit (2 passes, spec.md, plan.md, tasks.md and the contracts they cite)

Pass 1 findings: CRITICAL 0 · HIGH 0 · MEDIUM 1 · LOW 5. All fixed. Pass 2: no findings. These are gaps in the plan, not flaws in running code.

| ID | Sev | Finding | Fix |
|----|-----|---------|-----|
| S1 | MEDIUM | A caller can choose the request id (`X-Request-Id`), so it could carry an address or a link into a line that leaves. | The filter keeps only letters, digits and `-`, at most 64; tested with a planted value. Letters a caller chose can still pass. |
| S2 | LOW | The push script could follow a redirect and hand its token to another host. | No redirect is followed; tested in T011. |
| S3 | LOW | The push token had no lifetime. | It expires within a day. |
| S4 | LOW | Nothing said the two sending addresses must be encrypted. | Setup step B3 requires `https://`. |
| S5 | LOW | The runbook had no step for a leaked token. | Added to T012. |
| S6 | LOW | The collector can read the server's whole journal, not only the app's lines; the plan did not say so. | Stated in D686: only the allow-list limits what leaves. |

Skipped: none.

## Stage: readiness (final analyze)

Findings: CRITICAL 0 · HIGH 0 · MEDIUM 2 · LOW 2. All fixed.

| ID | Sev | Finding | Fix |
|----|-----|---------|-----|
| E4 | MEDIUM | Nothing proved that a log line reaches the service, so SC-003 would pass with no lines at all. | Quickstart B4 sends a test line for each process; the check in D counts only if lines arrived. |
| F2 | MEDIUM | The fix for E1 sat in T015, but T011 already runs that check, so T011 would fail. | Moved to T011; T017 follows T011. |
| F3 | LOW | US3 was said to need only Phase 1; its test also reads the alert rules. | Order text corrected. |
| D1 | LOW | An assumption about the mail test mode was not needed: that mode logs below the level that leaves. | Removed. |

Coverage: 17 of 17 functional requirements have a task. 16 of 16 constrained fields are cited. No constitution conflict except the approval under VII, which is the blocking question.
