# API contract: Survey cards

All member routes use session auth and problem+json errors. They answer 404 for anything the caller
can't see. After the route changes, run `pnpm api:openapi`. Shapes are in
[data-model.md](../data-model.md); decisions are in [research.md](../research.md).

## Items

- **`POST /decks/{id}/items`** accepts `type: 'survey'`. Checks:
  - Requires `survey.manage` (owner or maintainer) in addition to `item.create`; otherwise 403
    (D520).
  - In a personal deck: 422 `/problems/survey-personal-deck`.
  - 422 with a field for each rule:
    - `title`: empty question;
    - `payload.answers`: too few or too many, empty, too long, or duplicates ignoring case;
    - `payload.deadline`:
      - missing without No deadline on a published survey;
      - in the past;
      - more than `SURVEY_DEADLINE_MAX_DAYS` ahead;
      - set together with No deadline;
    - `payload.resultsOpen`: closed with No deadline.
  - A proposal (`status: 'proposed'`) may have neither a deadline nor No deadline.
- **`PATCH /items/{id}`** on a survey. Checks:
  - Requires `survey.manage`; otherwise 403.
  - The deadline is checked only when it changes.
  - When the survey has a response, these refuse with 409 `/problems/survey-locked`, naming the
    field, and apply nothing:
    - a change to `answers`, `multi`, `allowOther`, `anonymous` or `noDeadline`;
    - a deadline moved earlier, or moved at all once it has passed;
    - `resultsOpen` from true to false.
  - `resultsOpen` from false to true is a **reveal**. It writes `item_events` with
    `changes ∋ results` and the `survey.reveal` decision event.
  - Proposed → published:
    - with neither a deadline nor No deadline: 422 `/problems/survey-deadline-required`;
    - with a deadline that has passed: 422 `/problems/survey-deadline-past`.
  - A change of `type` to or from survey: 409 `/problems/type-change-not-supported` (existing).
- **Lifecycle routes** (archive, restore, delete, undelete) on a survey require `survey.manage`;
  otherwise 403.
- **Review**:
  - `POST /review/{id}/publish` and publish-many apply the same deadline checks per proposal.
    Publish-many reports refused surveys in its per-item results, with the same reasons.
  - Merging where either side is a survey: 409 `/problems/survey-merge`.
- **`Item.survey`** is present only for surveys, on member paths only (D523):

```ts
{
  open: boolean;            // published, not deleted, and (noDeadline or deadline in the future)
  resultsVisible: boolean;  // surveyResultsVisible for the caller
  total: number | null;     // respondents; null while results are hidden
  results: { counts: number[]; other: number } | null; // counts per answer index
  mine: { choices: number[]; other: string | null } | null; // the caller's own response
}
```

## Answering

**`POST /items/{id}/survey-response`** (D524)

- **Request**: `{ choices: number[], other?: string }`. Access is `item.read` plus category
  visibility.
- **Success**: 201 with the updated `Item` (`survey.mine` set).
- **Refusals**, checked under `SELECT … FOR SHARE` on the item, using the DB clock:

| Status | Problem type | When |
|--------|--------------|------|
| 404 | (normal hidden-card answer) | the card is hidden or missing |
| 409 | `/problems/survey-not-published` | the survey is proposed, archived or deleted |
| 409 | `/problems/survey-closed` | the deadline is at or before `now()` |
| 409 | `/problems/survey-already-answered` | the unique key on `(item_id, user_id)` (concurrent double submit included) |
| 422 | `/problems/survey-username-required` | `anonymous = false` and the caller has no username |
| 422 | `/problems/survey-invalid-response`, field `choices` | single choice with ≠ 1 pick; multi with 0 picks and no Other; an index out of range or repeated |
| 422 | `/problems/survey-invalid-response`, field `other` | Other not allowed, empty, or longer than `SURVEY_OTHER_MAX` |

- **Afterwards**: when the survey is visible to visitors, `purgeDeck(deckId)` runs after commit.

## Results detail

**`GET /items/{id}/survey-results`** (D523)

- Access is `item.read` plus visibility.
- 403 `/problems/survey-results-hidden` when results aren't visible to the caller.

```ts
{
  otherTexts: string[];                       // ordered by text, never by time
  named: null | {                             // only when anonymous = false
    byAnswer: (string | null)[][];            // usernames per answer index; null = no username / removed member
    other: { username: string | null; text: string }[];
  };
}
```

- No email, profile name or user id appears.
- A removed or deleted member shows as `null`, which the web renders as "Member".

## Decks

- **`PATCH /decks/{id}`** accepts `surveysPublic: boolean`.
  - Owner-only: otherwise 403 (`ownerRequired`).
  - On a non-communal deck: 422 `/problems/surveys-public-communal-only`.
  - It purges the deck's public pages (existing).
- **`Deck.surveysPublic`** appears on the deck DTO.

## Public (anonymous)

The following read through `itemRevealedWhere(null)` (D525):

- `GET /public/{slug}` and its item reads;
- public search;
- the sitemap;
- `/p/{slug}…`.

`/s/{itemId}` share previews and OG images apply the same rule through `shareMode()`.

A survey appears only when the deck is communal, `surveysPublic` is on and the survey has
`showToVisitors`, in addition to the existing public rules. Otherwise it is absent from all of them,
with no placeholder.

`PublicItem.survey`:

```ts
{ open: boolean; deadline: string | null;
  results: { counts: number[]; other: number; total: number } | null } // only when visible to every member
```

- `PublicItem.payload` for surveys holds only `answers`, `multi`, `allowOther`, `deadline` and
  `noDeadline`.
- An anonymous `POST /items/{id}/survey-response` gets 401, as every member route.

## Ingestion

- `POST /ingest` and its channels are unchanged.
- The `propose_card` tool gains the `survey` type: `{ question, answers[], multi?, deadline? }`.
- The proposal stays a survey only for sharers with `survey.manage` in a non-personal deck (D529).
- Proposed surveys never auto-publish: `ingest_jobs.auto_publish = 'held_survey'`.
- The share result names the type: "Proposed survey".
