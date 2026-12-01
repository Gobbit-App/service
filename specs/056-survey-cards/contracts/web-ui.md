# Web UI contract: Survey cards

All actions render through `ui/buttons`, with icons from `ui/icons`; the new icon is `survey` (a
checklist glyph drawn in the house SVG style). Every new screen copies the sibling named here
(constitution X, `docs/design/ui-system.md`).

## Composer: type picker

- **Tile**: `Survey` goes after `Event` in `CREATABLE_TYPES`. Hint: "Ask the deck a question".
- **Personal decks**: the tile is not listed (`deckKind === 'personal'`).
- **Roles without `survey.manage`** (editors). The sibling is the Media tile when images are off:
  - the tile has `aria-disabled="true"` and ignores clicks;
  - its hint line, which is also its `aria-describedby`, reads "Only deck admins (owners and
    maintainers) can create surveys";
  - the tile carries `data-tip` and `data-tip-tap` with the same text, so hover, keyboard focus and
    tap all show it;
  - screen readers announce it as unavailable, with the reason.
- **Deep links**: `?type=survey` for a role that can't create a survey, or in a personal deck,
  returns to the chooser (`pick-start-type.ts`).

## Composer: Survey fields

The fields are lazy, from `fields/registry.ts`.

| Field | Control | Sibling |
|-------|---------|---------|
| Question | the title field (required) | text card title |
| Description (optional) | the body editor | text card body |
| Cover (optional) | the cover field | other cover types |
| Answers | one row per answer: a text input with a `LimitMeter` at 100, then move up, move down and remove (`IconButton`). "Add answer" is a ghost `Button`, disabled at the max. Remove is disabled at the min. It starts with 2 empty rows | `CalcFields` rows |
| Allow more than one answer | checkbox in `label.card-editor__choice` | `EventFields` "All day" |
| Allow Other | checkbox | same |
| Deadline | `datetime-local` in the device zone, with the zone shown as a hint | `EventFields` Starts |
| No deadline | checkbox; when on, the Deadline input is disabled and cleared | same |
| Results | fieldset with Open / Closed radios (Closed by default). With No deadline it is set to Open and disabled, with the hint "Surveys without a deadline always show results" | `ReminderFields` "Who can dismiss" |
| Anonymous answers | checkbox, on by default. When off, the hint reads "Answers will show each member's username" | `EventFields` checkbox |
| Show to visitors | checkbox, shown only when `deck.surveysPublic` | same |

- **Validation** (zod-free, `editor/survey-draft.ts` `checkSurvey`) mirrors the server, with errors
  keyed `payload.answers.N`, `payload.deadline` and so on.
- **Locks**: once the survey has responses, the locked fields are disabled with the hint "Locked:
  people have answered". The deadline input's `min` is the current deadline.

## Card: `SurveyCard`

The card is lazy behind `Suspense`, as `CalcCard`. Its sections, top to bottom:

1. **Cover, question (title), description**: as other cards.
2. **Named notice**, shown when `anonymous === false`. A bold `p` using the sibling
   `.reminder-status--warning`: "Not anonymous: your username shows with your answer".
3. **Status line**, which reuses `.event-status`:
   - "Closes Fri 5 Dec, 18:00";
   - "Closed";
   - "No deadline".

   It is driven by `useMinuteClock`. When the clock crosses the deadline, the item query is
   invalidated once.
4. **Answer form**, shown when `open && !mine`:
   - a fieldset with radios (single) or checkboxes (multi), one per answer;
   - "Other", which reveals a text input with a `LimitMeter` at 200;
   - "Send answer" as the primary `Button`.

   The form's states:
   - **Offline**: the button gets `disabledReason={OFFLINE_REASON}` and the picks stay.
   - **No username on a named survey**: the fieldset is disabled, with "Set a username in your
     profile to answer" and a link to `/settings/profile`.
   - **Errors**: problem types map to copy: "This survey has closed", "You've already answered",
     "Check your connection".
   - **Preview**: inert when `preview` is set (`EditorPreview`, `ReviewCard`).
5. **Your answer**, when `mine` is set: "You answered: A, B · Other: …".
6. **Results**, when `resultsVisible`:
   - Each answer is a row with the text, the count and the percentage as text, and a bar. The bar
     is the `.browse-top__progress` track and fill pattern; it is `aria-hidden` and has the RTL
     origin rule.
   - "Other: N".
   - "N people answered".
   - "See Other answers" (if `other > 0`) or "See who answered" (named surveys) is a ghost button
     that loads `GET /items/{id}/survey-results` and lists the texts, then the usernames per answer.
   - When results are hidden, a muted line reads "Results show when the survey closes".

## Card actions

`CardActionBar` gets **Show results now**, shown when `can(role, 'survey.manage')` and
`!payload.resultsOpen` and the deadline is in the future.

- It opens a confirm dialog that copies `DismissDialog`: "Show results to everyone now? This can't
  be undone."
- It PATCHes `resultsOpen: true`.
- Offline, it is disabled with `OFFLINE_REASON`.

## Deck settings

In `DeckSection`, on communal decks only, add a switch: **Surveys can be shown to visitors**. The
sibling is `AutoPublishSwitch`:

- `input[type=checkbox][role=switch]` with a help line linked by `aria-describedby`: "Each survey
  still chooses whether visitors see it";
- disabled for non-owners and offline;
- saved through `useUpdateDeck`.

## Public page (server HTML)

`render-item.ts` gets a `survey` case:

- the question, description and cover, as other cards;
- the answers as a `ul`;
- the open or closed line with the absolute deadline;
- bars and numbers when results are present;
- a closing line, "Join the deck to take part". It is not a form.

Styles live in `public/styles.ts`. Other texts and usernames never appear.

## Share and review

- The share result reads "Proposed survey".
- The review queue renders a survey proposal through `SurveyCard` (preview) and `SurveyFields`.
- A proposal without a deadline shows the deadline error once Publish is pressed
  (`survey-deadline-required`).
