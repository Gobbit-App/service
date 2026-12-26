# Research: Last checked date

Decision numbers continue the `D` series (reserved in [`specs/README.md`](../README.md)). None needs an ADR: one nullable column, one route and one more view of the card list, all in shapes the project already has.

## D687: One nullable column on the card

- **Decision**: `items.last_checked_at`, empty by default, with no backfill and no index. The trigger that maintains `updated_at` names its columns, and this one is not added to it.
- **Rationale**: The date belongs to the card and is read with it everywhere. Leaving it out of the trigger is what keeps a mark from reading as "Edited" (FR-006). A deck has hundreds to low thousands of cards, and the list query already narrows by deck.
- **Alternatives**: A side table like `link_checks` (there is no job state to keep, and every read would need a join). Reusing `verified_at` (it is the publish date, and the request keeps it so). A history of checks (the activity log has it).

## D688: Shown as a month, read in UTC

- **Decision**: "Still correct" stores the moment, an import stores the first day of its month at 00:00 UTC, and every surface shows month and year in UTC through one shared formatter.
- **Rationale**: An import knows only the month. One format is honest for both sources, and UTC gives every reader the same month (SC-004).
- **Alternatives**: "3 months ago" (goes stale in stored public pages and hides the month). A day for marks and a month for imports (needs a second column to tell them apart).

## D689: One shared module says what is due

- **Decision**: `@gobbit/shared/last-checked`, without zod, holds the six months, the types left out, the month rule, the cut-off for a given moment, and the formatter. The API passes the cut-off to the query; the web uses the same function to decide where the button goes.
- **Rationale**: Working out "six months ago" in SQL and again in the browser would disagree at month ends (31 August minus six months). One function, clamped to the last day of a shorter month, can't.
- **Alternatives**: `now() - interval '6 months'` in SQL plus a copy in the web. A `checkDue` field on the card (would have to be kept off public answers, and goes stale in the offline cache).

## D690: "Still correct" is its own route

- **Decision**: `POST /items/{id}/still-correct`, for the existing `item.publish` right, answering the card. A repeat on the same UTC day answers the card as it is and writes nothing. State and day are decided on the locked row, inside the transaction that writes. No rate limit.
- **Rationale**: Editing accepts text and needs a lesser right; the date must not travel with it (FR-003). The server picks the moment, so nobody can claim another. A repeat costs one read, and at most one write per card and day is possible. Without the lock, two presses at once would both write and log, and a card archived in between would still be marked; `lockProposal` already solves the same race for publishing.
- **Alternatives**: A field on the edit route (mixes two rights). A date in the request (out of scope and open to false claims). A new permission (the request names `item.publish`).
- **Accepted edge**: on the first day of a month, a card imported as of that month already carries today's date, so a press that day changes nothing.

## D691: Logged as an edit of one field

- **Decision**: The mark writes the existing `updated` activity row with the changed field `lastCheckedAt`, labelled "last checked date", in the same transaction.
- **Rationale**: It gives who, when and which card with no database enum change. The log already names changed fields, and a merge that brings a date is reported the same way.
- **Alternatives**: A new event kind (a migration of the enum and its check, a new sentence and a filter value, to say the same thing).

## D692: The list is another flag of the card list

- **Decision**: `flag=to-check` on the existing deck card list, beside `flag=link`. It needs `item.publish`, keeps published, not deleted cards of allowed types whose `coalesce(last checked, published)` is before the cut-off, and pages by that date and the card id, ascending.
- **Rationale**: Same filters, visibility rules, answer shape and web view as "Links to check". Paging by position in the order, not by number, means a card leaving the list can't make another one be skipped or repeated (FR-014).
- **Alternatives**: A route of its own (a second copy of the filters). A stored queue filled by a daily job (state that can drift; the request excludes notifications).

## D693: Import takes a month and the server makes the date

- **Decision**: A field `as-of` in sections files and a column `as-of` in CSV, also written "as of", in any letter case. The row keeps the month as written and the check of the card limits also checks it, so a bad one stays marked when the row is edited in the preview. The request carries the month as text; the server checks it again and stores the date on the proposal. Applying the proposal to an existing card copies its date when it has one and the card is of a type that can be checked: a text proposal can update an event, which nobody could then renew.
- **Rationale**: The same path covers, which are also set by an import and copied by a merge, already take. Sending the month and not a date leaves no way to send a day or a time zone. The "as of" spelling is what people write, and would otherwise end up in the card's text unnoticed.
- **Alternatives**: One month for the whole import (the request asks per card, and a file may mix ages). Accepting "May 2024" or `2024-05-17` (guessing formats and languages).

## D694: Six months is a constant in code

- **Decision**: `LastChecked.staleMonths` is fixed in the shared module.
- **Rationale**: The request says so. It decides what a list shows, not who may do what. This departs from constitution VIII, which asks for limits that can be tuned by environment, as reports and surveys did before (D631–D645, ADR-090).
- **Alternatives**: An environment variable (excluded by the request). A setting per deck (out of scope).

## D695: Where it sits in the app

- **Decision**: The date is its own line on the card, above the footer, and one more line in the full view's dates. "Still correct" is on the card's bar only when the card is due and nothing else has that place; otherwise in "More actions".
- **Rationale**: The footer row does not wrap and is already full at phone width. The bar place follows "Check again" for a flagged link, and makes the list one press per card (SC-001).
- **Alternatives**: A chip in the footer (overflows at 360 px, worse in Hebrew). The button always on the bar (one more button on every card for something done twice a year).
