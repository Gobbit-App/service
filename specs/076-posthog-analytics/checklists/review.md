# Review Checklist: PostHog analytics for both sites

**Purpose**: Judge whether the requirements are complete, clear and consistent before implementation, with a focus on privacy, deletion and the truth of the consent text
**Created**: 2027-01-01
**Feature**: [spec.md](../spec.md)
**Audience and depth**: PR reviewer, standard depth

**Note**: Reviewer-owned. `[x]` means the reviewer finds the requirement well written; it says nothing about the implementation. `/speckit-implement` reads this file and does not change its marks.

## Requirement Completeness

- [ ] CHK001 Is every kind of event listed, and everything else excluded? [Completeness, Spec §FR-008, §FR-015, §FR-016]
- [ ] CHK002 Is every field of an event defined, with what happens to an invalid value? [Completeness, data-model `CaptureBody`]
- [ ] CHK003 Are all places with text about analytics covered: question, settings, privacy page, landing page, credits, documents? [Completeness, Spec §FR-025, §FR-027]
- [ ] CHK004 Are the requirements for a server that ran the old tool stated? [Completeness, Spec §FR-029, §FR-030]

## Requirement Clarity

- [ ] CHK005 Is the start and end of a visit exact? [Clarity, data-model `Visit`]
- [ ] CHK006 Is "visible time" exact for hidden tabs, long stretches and closing the page? [Clarity, Spec §FR-014]
- [ ] CHK007 Is "ever allowed" defined by a record that exists? [Clarity, data-model `DeletionRequest`]
- [ ] CHK008 Is it clear what counts as one search, and what "found nothing" means? [Clarity, data-model `FeatureEvent`]

## Requirement Consistency

- [ ] CHK009 Does each claim in the consent text match an event or field? [Consistency, Spec §SC-008]
- [ ] CHK010 Is counting visitors per visit consistent with what the maintainer wants to learn? [Consistency, Spec §Clarifications, §SC-001]
- [ ] CHK011 Is keeping data after "off" consistent with the privacy text? [Consistency, Spec §FR-025]
- [ ] CHK012 Are languages consistent: question and settings in two, privacy page in one? [Consistency, Spec §FR-025]

## Acceptance Criteria Quality

- [ ] CHK013 Can "no event contains a sensitive input" be checked with a fixed set? [Measurability, Spec §SC-003]
- [ ] CHK014 Is the accuracy of time on screen measurable? [Measurability, Spec §SC-006]

## Scenario and Edge Case Coverage

- [ ] CHK015 Are requirements defined for PostHog being down, both for sending and for deleting? [Coverage, Spec §FR-007, §FR-019]
- [ ] CHK016 Is analytics switched off after use addressed for deletion? [Coverage, Spec §FR-022]
- [ ] CHK017 Are signing in and out, two tabs and a duplicated tab addressed? [Edge Case, Spec §Edge Cases]
- [ ] CHK018 Are made-up events addressed, or their acceptance justified? [Edge Case, Spec §Edge Cases]

## Security, Privacy and Accountability

- [ ] CHK019 Is it stated what PostHog must never receive, in the body and in the headers? [Completeness, Spec §FR-004, §FR-017]
- [ ] CHK020 Is the handling of the deletion key stated? [Completeness, Spec §FR-023]
- [ ] CHK021 Is each erasure's outcome at PostHog recorded? [Completeness, Spec §FR-024]
- [ ] CHK022 Is the delay that an outage can add to an erasure acceptable and stated? [Assumption, Spec §Clarifications]

## Dependencies and Assumptions

- [ ] CHK023 Are the facts about PostHog's service marked as unproven until tried? [Assumption, research § top]
- [ ] CHK024 Are the steps only the maintainer can do listed? [Dependency, Spec §Assumptions, quickstart]
