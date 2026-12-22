# Security Requirements Checklist: Password sign-in

**Purpose**: Unit tests for the requirements on credentials, enumeration, limits and session lifetime
**Created**: 2026-12-22
**Feature**: [spec.md](../spec.md)

**Ownership**: reviewer-owned. `[x]` means the reviewer finds the requirement well written, not that it is built. `/speckit-implement` reads this list and never changes it.

## Requirement Completeness

- [ ] CHK001 Is every way a password can come to be stored listed, and is each tied to proof of the address? [Completeness, Spec §FR-002]
- [ ] CHK002 Is everything that must stop working after a password change named (sessions, passes to deck domains, other links), and everything that deliberately keeps working? [Completeness, Spec §FR-008, §Assumptions]
- [ ] CHK003 Are all places where a password must never appear listed? [Completeness, Spec §FR-016]
- [ ] CHK004 Are requirements defined for the credential when an account is closed, reopened and erased? [Completeness, Spec §FR-018, Edge Cases]
- [ ] CHK005 Does every refusal have a reason the operator can see and a stated answer the person sees? [Completeness, Spec §Accountability]

## Requirement Clarity

- [ ] CHK006 Is "the same answer" defined for message as well as effort, and for each of the four failure cases? [Clarity, Spec §FR-012]
- [ ] CHK007 Are password length bounds stated with the unit in which characters are counted? [Clarity, Spec §FR-005]
- [ ] CHK008 Is "lockout" defined so it cannot be read as locking the account? [Clarity, Spec §Clarifications, §FR-013]
- [ ] CHK009 Is it clear which surfaces offer the password form and which do not? [Clarity, Spec §FR-019]

## Requirement Consistency

- [ ] CHK010 Do the limits on asking for password links agree with those of sign-in links? [Consistency, Spec §FR-001]
- [ ] CHK011 Are the registration rules for a password link the same as for a sign-in link in every gate mode? [Consistency, Spec §FR-006]
- [ ] CHK012 Is the conflict between the go list's H12 ("no mail at all") and L4 resolved in writing? [Conflict, Spec §Clarifications]

## Acceptance Criteria Quality

- [ ] CHK013 Can uniform refusal be measured without relying on wall-clock timing? [Measurability, Spec §SC-003]
- [ ] CHK014 Is the number of tries, its window and what counts as a try specified? [Measurability, Spec §FR-013, §SC-004]
- [ ] CHK015 Is the end of earlier sessions bounded in time? [Measurability, Spec §SC-005]

## Scenario Coverage

- [ ] CHK016 Are requirements defined for a link opened by a mail scanner before the person? [Coverage, Spec §FR-003]
- [ ] CHK017 Are requirements defined for a doctored link that shows one address and belongs to another? [Coverage, Spec §FR-004]
- [ ] CHK018 Are requirements defined for using each kind of link in place of the other? [Coverage, Spec §FR-009]
- [ ] CHK019 Are concurrent cases covered: one link in two tabs, a sign-in racing a password change? [Coverage, Spec §FR-008, Edge Cases]
- [ ] CHK020 Are requirements defined for requests coming from another site? [Coverage, Spec §FR-017]

## Dependencies & Assumptions

- [ ] CHK021 Are accepted risks written down with their reason (two budgets of tries, ingest tokens unaffected)? [Assumption, Spec §Assumptions]
- [ ] CHK022 Is the new dependency justified against what the platform already has? [Dependency, research D649]
- [ ] CHK023 Is what is out of scope explicit enough to refuse scope creep (two-step verification, leak checks)? [Scope, Spec §Assumptions]
