# Review log: Jobs dashboard

## analyze-and-fix (2 passes)

7 findings: 1 HIGH (status fields cited only by entity name), 3 MEDIUM (on-demand and switched-off rows looked the same; "waiting" undefined; cancelled push not covered), 3 LOW (CLAUDE.md line, heartbeat citation, turn-off wording). All fixed; second pass clean. None skipped.

## ponytail-review (1 pass)

The `ponytail:ponytail-review` skill is not installed in this session; reviewed by hand against constitution IX. 1 finding (job-level concurrency duplicated the workflow's): fixed. None skipped.

## security-audit (1 pass)

The `security-audit` skill is not installed in this session; reviewed by hand, limited to the three spec files and their design documents. 5 findings: 1 MEDIUM (write token can also read logs and numbers: environment secret, expiry, documented), 4 LOW (third-party code in the token's job; address in connection errors; branch limit set after the secrets; merge rights imply token use, recorded). All fixed or recorded. None skipped.

## readiness (final analyze)

No new findings.

## checklist review (maintainer, 2026-12-28)

3 changes: a job and its retries count as one failure (CHK005); the page and rules ship with the production deploy instead of every merge (CHK006); no token expiry or rotation for now (CHK009). The failed column's 7 days are now stated (CHK002).
