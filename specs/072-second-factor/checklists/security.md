# Security Requirements Checklist: Second step at sign-in

**Purpose**: Unit tests for the requirements on who is asked, what is withheld, limits, recovery and stored keys
**Created**: 2026-12-31
**Feature**: [spec.md](../spec.md)

**Ownership**: reviewer-owned. `[x]` means the reviewer finds the requirement well written, not that it is built. `/speckit-implement` reads this list and never changes it.

## Requirement Completeness

- [ ] CHK001 Is every way a session can come to exist covered by the rule that it starts unconfirmed? [Completeness, Spec §FR-008, §FR-016]
- [ ] CHK002 Is everything that must stop counting after the second step is turned off or reset named (sessions, moves to deck domains, access tokens)? [Completeness, Spec §FR-006, §FR-016, §FR-024]
- [ ] CHK003 Is every group of people who must have a second step named, and every group who need not? [Completeness, Spec §Clarifications, §FR-017, §FR-020, §FR-021]
- [ ] CHK004 Are requirements defined for each place where a lowered role changes what a person can see, not only what they can do? [Completeness, Spec §FR-017, US3 scenario 3]
- [ ] CHK005 Are requirements defined for keys and codes at rest, in mail, in exports and in records? [Completeness, Spec §FR-007, §FR-027, §FR-028, §FR-031]

## Requirement Clarity

- [ ] CHK006 Is "exactly an editor's abilities" free of exceptions, or are the exceptions listed? [Clarity, Spec §FR-017, §Clarifications]
- [ ] CHK007 Is what an unconfirmed session may do listed in full? [Clarity, Spec §FR-008]
- [ ] CHK008 Is it clear when a confirmed session must be confirmed again, with a time? [Clarity, Spec §FR-005, §FR-024]
- [ ] CHK009 Is the window in which an app code is valid stated in measurable terms? [Clarity, Spec §FR-010]
- [ ] CHK010 Is the difference between the hourly limit and the pause clear, including what lifts each? [Clarity, Spec §FR-013]

## Requirement Consistency

- [ ] CHK011 Do the requirements for shares sent without a session agree with those for signed-in people? [Consistency, Spec §FR-017, §FR-023]
- [ ] CHK012 Do the statements that the stored role is kept agree across invites, promotions, notices and the members list? [Consistency, Spec §FR-018, §Clarifications]
- [ ] CHK013 Does the answer to someone who is not an administrator stay the same as before in every requirement that mentions administration? [Consistency, Spec §FR-021, US3 scenario 8]

## Acceptance Criteria Quality

- [ ] CHK014 Can "zero deck tools" and "zero successful attempts" be measured against a complete list? [Measurability, Spec §SC-003, §SC-004]
- [ ] CHK015 Does the stated chance of guessing follow from the limits given? [Measurability, Spec §SC-008, §FR-013]
- [ ] CHK016 Can the 90% goal be measured from what is recorded? [Measurability, Spec §SC-006, §FR-031]

## Scenario and Edge Case Coverage

- [ ] CHK017 Are requirements defined for losing the device, losing the codes too, and being the last administrator? [Coverage, Spec §US4, §FR-025]
- [ ] CHK018 Are simultaneous use of one code and use of a link prepared earlier addressed? [Coverage, Spec §Edge Cases]
- [ ] CHK019 Is it defined what happens when a stored key can no longer be read? [Coverage, Spec §Edge Cases, §FR-032]
- [ ] CHK020 Is behaviour on deck domains defined for each method, for setup and for the notice? [Coverage, Spec §US5, §FR-026]

## Dependencies & Assumptions

- [ ] CHK021 Is the accepted risk that someone holding the mailbox sets up a second step first written down with its answer? [Assumption, Spec §Assumptions]
- [ ] CHK022 Is it acceptable that checking who a person is before a reset is left to people outside the app? [Assumption, Spec §Assumptions]
- [ ] CHK023 Is the absence of a grace period agreed with those who must tell existing maintainers? [Assumption, Spec §Clarifications, §Assumptions]
- [ ] CHK024 Is the approval of the new server key recorded before implementation? [Dependency, Plan §Needs approval]

## Remembered devices (added 2026-12-31)

- [ ] CHK025 Is it defined for whom, where and how long a device is remembered, and that the first step is still needed? [Clarity, Spec §FR-033]
- [ ] CHK026 Are all events that must forget remembered devices listed, and is it stated which ones do not? [Completeness, Spec §FR-034, §Clarifications]
- [ ] CHK027 Is the accepted risk of a lost remembered device written down with its answer? [Assumption, Spec §Assumptions, §Edge Cases]

## Recent second step for sensitive changes (added 2026-12-31)

- [ ] CHK028 Is the list of sensitive changes closed, and is it stated which settings are not sensitive? [Completeness, Spec §FR-035, §Clarifications]
- [ ] CHK029 Is it defined from when the four hours count, and what happens in sessions that cannot renew them? [Clarity, Spec §Clarifications, §Edge Cases]
- [ ] CHK030 Do the rules for platform administrators separate the administration from the decks they maintain or own? [Consistency, Spec §FR-036]

## Share tokens and notices (added 2026-12-31)

- [ ] CHK031 Is it defined which share tokens and mail addresses count as confirmed, and when they stop counting? [Clarity, Spec §FR-023, §FR-024]
- [ ] CHK032 Is it stated what a lowered person still learns from notices, and what happens when nobody may be notified? [Coverage, Spec §FR-017, §Edge Cases]

## Time for sensitive changes (added 2027-01-01)

- [ ] CHK033 Are the unit, the default, the bounds and the answer to a wrong value defined for the time a server can set? [Clarity, Spec §FR-035, §Clarifications]

## Notes

- `/speckit-implement` reads the state of these boxes and does not change them.
