# Quickstart: validating survey cards

Shapes and rules are in [data-model.md](data-model.md), [contracts/api.md](contracts/api.md) and
[contracts/web-ui.md](contracts/web-ui.md). Decisions are in [research.md](research.md).

## Setup

```bash
pnpm install && pnpm db:migrate && pnpm dev
# no new required env; SURVEY_* limits are optional (defaults in @gobbit/shared/surveys)
```

## Automated

```bash
pnpm test:unit     # payload schema + limits, surveyResultsVisible, checkSurvey (editor), picker gate,
                   # SurveyCard states (open/closed/answered/hidden/named/no username/offline/preview),
                   # diffFields groups, public payload allow-list, survey dedup verdict, extract-validate
pnpm test:int -- surveys                # create/edit/lock/reveal/lifecycle by role, responses (once,
                   # concurrent, closed, username, invalid), results visibility, results detail ordering,
                   # visitor predicate on list/permalink/search/sitemap/counts, deck flag, purge, down file
pnpm test:int -- ingest-surveys         # share → survey proposal (maintainer), fallback (editor/personal),
                   # dropped deadline, held_survey, publish refused without deadline, dedup
pnpm test:e2e -- --grep @smoke editor   # maintainer creates a survey → reader answers it
pnpm test:e2e -- --grep @full surveys   # editor disabled tile, closed results + reveal, named survey,
                   # visitor page, review a proposed survey
pnpm typecheck && pnpm lint && pnpm build:web && pnpm budget   # initial bundle stays ≤ 150 KB gzip
```

## Manual

1. **Create** (maintainer, shared deck):
   - Add a Survey: "Which weekend works?", 3 answers, single choice, a deadline tomorrow at 18:00,
     Closed results.
   - The card shows the answers and "Closes …".
   - Try 1 answer, a duplicate answer, or a past deadline: each is refused with a field message.
   - Tick No deadline: the deadline is cleared and disabled, and Results is set to Open and locked.
2. **Editor**:
   - As an editor, open the type picker. Survey is greyed out, and hover, tap and Tab focus show
     "Only deck admins…".
   - `?type=survey` returns to the chooser.
   - `curl -X POST …/decks/{id}/items` with `type: survey` as the editor answers 403.
3. **Answer** (reader):
   - Pick an answer and send. The card shows "You answered: …" and no form.
   - A second POST answers 409 `survey-already-answered`.
   - Go offline: "Send answer" is disabled with "needs a connection", and the picks stay.
4. **Results**:
   - As the reader, the card shows "Results show when the survey closes" and no numbers. The DTO
     has `total: null` and `results: null`.
   - As the maintainer, bars and counts show. Use Show results now, then confirm: the reader now
     sees results.
   - Results can't be closed again (409 `survey-locked`).
5. **Locks**:
   - After a response, editing the answers or Anonymous is disabled, and a PATCH answers 409
     `survey-locked`.
   - The description and categories still save.
6. **Named survey**:
   - Turn Anonymous answers off on a new survey. The bold notice shows.
   - A member without a username sees the form disabled, with a link to the profile.
   - After a member with a username answers, "See who answered" lists their username under the
     answer.
7. **Visitors** (owner, public communal deck):
   - In deck settings, turn on "Surveys can be shown to visitors". Then turn on Show to visitors on
     the survey.
   - `/p/{slug}` lists it with no form and "Join the deck to take part". Counts appear only once
     results are visible to members, and Other texts never appear.
   - Turn the deck switch off: the survey disappears from the public page, public search and the
     sitemap.
8. **Share** (maintainer, smart share on):
   - Paste "Which day for the clean-up? Saturday / Sunday". Review shows a proposed survey with no
     deadline.
   - Publishing is refused until a deadline or No deadline is chosen.
   - The same paste by an editor becomes a text proposal.
