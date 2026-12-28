# Monitoring Requirements Checklist: Jobs dashboard

**Purpose**: Requirements quality for job state, alerts and the automatic push (reviewer, at PR)
**Created**: 2026-12-27 · **Feature**: [spec.md](../spec.md)

Reviewer-owned: `[x]` means the requirement is well written, not that it is built.

- [ ] CHK001 Is every queue covered, on-demand ones included? [Completeness, FR-001]
- [ ] CHK002 Is each status column's meaning defined, including retrying runs? [Clarity, Edge Cases]
- [ ] CHK003 Is every scheduled job's allowed time quantified? [Measurability, FR-003]
- [ ] CHK004 Are never-run and switched-off jobs defined? [Edge Case, FR-008]
- [ ] CHK005 Are alert thresholds and channel stated, and consistent with 068? [Consistency, FR-006, FR-007]
- [ ] CHK006 Is behaviour defined when production is older than `main`? [Coverage, Edge Cases]
- [ ] CHK007 Are the limits on what leaves the server stated? [Privacy, FR-009]
- [ ] CHK008 Are missing, partial and refused push settings each defined? [Coverage, FR-010]
- [ ] CHK009 Is the credential's exposure and rotation covered? [Security, FR-011, FR-012]
- [ ] CHK010 Are the dependencies on 068 setup documented? [Assumption]
