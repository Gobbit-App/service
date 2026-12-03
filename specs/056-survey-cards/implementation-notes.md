# 056 implementation notes

- Migration number is 0033_surveys (0032 is deck_language, from 054).
- Shape rules (answer count/length/duplicates, noDeadline combos) answer 400 via the shared zod validation hook, not 422 as tasks.md T017 says; service rules (personal deck, deadline past/too far, locks) are 422/409.
- T052 (named-survey API) landed inside T037/T046; verified by T049.
- PR2: survey cards clamp like any card; in a clamped list card the form is replaced by a "Take survey" link to the full card (/i/:id), and the form shows in the full view and Browse (user decision after review); labels stay visible on phone inside .survey-form/.survey-notice/.survey-results/.dismiss-dialog (Button hides labels below 480px by design); the disabled Survey tile shows its reason in place of its description (as the Image tile does), no tooltip.
- T055 only exercises pickStartType(surveyOff); the role/personal rule lives in d.$slug.new.tsx.
- PR3: the `deck.survey_visitors` decision event carries `from` and `enabled` (not `to`): the decision logger forbids a `to` key (found by the T059 integration test).
- PR3: visitor survey pages show the deadline in UTC with its zone name (a card has no time zone); visitors see the respondent total only together with results.
- The fewest answers is fixed at 2 (`SURVEY_ANSWERS_MIN` in `@gobbit/shared/survey-constants`), not an env var: the DB CHECK requires 2 and nothing sensible raises it; only the other four limits are tunable. FR-035 and T013 say four, not five.
- ADR-089 went to the 055 waitlist-invite decision on main, so surveys is ADR-090 (specs/README.md, PLAN.md, CLAUDE.md, docs/adr.md, docs/architecture.md).
