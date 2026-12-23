# Implementation notes: 064 Report a problem

Unattended run. Each line is an assumption or a departure from the plan.

## Assumptions

- `checklists/report-flow.md` has 36 unchecked items. They are reviewer-owned requirement-quality questions, not work items, and `READY.md` records no open findings, so implementation proceeds and the boxes stay unticked.
- 063 is not merged, so the migration takes the next free number after 0041 (not the plan's expected 0043). 063 has to renumber when it lands. ADR-097 and D631+ stay as reserved.
- T004 runs before T001, so the DB enums can take their values from `@gobbit/shared/reports`.
- T046: community-go-list E3b is not ticked here ("on merge"); only its tracking and deviations are recorded.
- FR-013 removal paths follow research D636 and T023 (four paths), which `contracts/curator-api.md` lists only in part.

## Deviations
- T007: `report.submit` accepted carries `reason: new | updated` (no "changed" value, following T011 and the contract); the card's report reason is logged as `reportReason` so it does not collide with the decision `reason`; refused `daily_limit`, `per_ip` and `deck_ceiling` are `warn`, the rest `info`.
- T004: tab and carriage return are removed from notes with the other control characters.
- T009: `listFixedForMember` also takes the caller's decks with roles (`decksIn`); the repo is constructed by its first consumers, not ahead of them.
- Delegation: tightly coupled tasks (a test task and the tasks that turn it green) went to one `speckit-worker` run, not one run per task.
- T012/T013: a 400 uses the house problem type `/problems/validation` (`invalid` is the event reason). `report.submit` refused · not_found omits `itemId` (client-supplied text). A withdraw with nothing open answers the card's 404 and records no event. A body that is not JSON is refused before the route and records no event. Concurrent submits can pass the daily cap by a few (`shortcut:` comment).
- T016/T017 (D644): the sheet takes its language from the deck passed to `CardActionBar`, because `useDeckLanguage()` returns `en` on `/i/$itemId`; the menu label follows the card frame language like the rest of the menu. Without a deck (deleted-cards list) and on unrevealed reminders the action is not offered.
- T016: a note over 500 code points is refused (error, Send disabled), never cut. Reasons are a stacked `.segmented`. The report query is not persisted offline. New `flag` icon.
- T016: the Hebrew copy has not had a native review.
- Local e2e/screenshot runs here need gitignored overrides in `e2e/.stack/` (host networking for builds, a fixed subnet); this is a machine limit, not a repo change.
- D636: a fifth removal path exists, `PATCH` of a published card back to `proposed`; it also closes the reports as `card_removed`.
- D636: a submit racing a removal can leave an open report behind, so the curators' list and count include live published cards only.
- Curator list: `item.href` is `/i/{id}` (the app has no `/d/<slug>/i/<id>` route). `report.close` for `card_removed` is recorded only when something closed.
- T021/T026: the Reports section renders nothing when no card has an open report; with reports and no proposals the queue says "No proposals to review". It also shows under `?source=`. Curator copy is English, like the review queue.
- T026: "Reports · N" (cards) heads the section and "Proposals" heads the queue only while reports sit above it. "Open card" is an icon link in the row's action bar, like Edit on a proposal.
- T026: Fixed and Dismissed keep their labels on phones (`.report-card__close`), unlike other row buttons.
- T025: publish, discard and import actions leave the reports query alone; archive, restore, delete, undelete and reminder dismiss refetch it (`item-lifecycle.ts`), as do the member's own submit and withdraw.
- T027: a `shared` deck flagged public has card pages, but FR-002 names public communal decks, so it gets no link and its report form is 404.
- T027: a cross-site post of the visitor form is refused 403 by the existing CSRF middleware; the spec edge case expects it to count as a visitor report. The stricter behaviour is kept.
- T028/T030: `visitorForm(itemId)` returns the card; slug handling and the member redirect live in `public-pages.service` (`reportForm`, `reportRefused`) with the card page's. A stale slug is a 301 on GET (404 on a deck host); a POST on the main host is accepted by card id.
- T030: for a deck with its own domain the card page on the main host redirects, but `…/report` is served there too (the contract allows either host).
- T030: Caddy needed a rule of its own: a deck host's `/i/{id}/report` goes to the API with or without a cookie. `session-auth` ignores credentials on the POST and a stale cookie on the GET; the SW never answers the path with the shell.
- T030: analytics has a new public screen, `/p/:deck/i/:item/report`, so form views are not counted as card views.
- T031: the Hebrew copy of the public form has not had a native review.
- T034: `report.notice` skipped is `former_member` for an erased reporter (as the curator list uses it), and `no_access` for one who left the deck or can't read the card. A lookup error after the close is not swallowed (the close stays; the curator sees an error).
- T035: the contract's row has only `deckSlug`, so the web reads the deck's name and language from the deck list. The heading "Your reports" is English like the rest of Notifications; the row follows the deck's language. The Hebrew copy has not had a native review.
- T035: the rows live in `notifications/ReportsFixed.tsx` (sibling of `ComingUp.tsx`), their copy in `cards/report-copy.ts`. A card fixed twice within 14 days shows two rows.
- T042: run with Playwright against a kept e2e stack (`pnpm test:e2e` cannot build on this machine). On the same stack `@smoke` had 83 passes and 1 failure, `decks.spec.ts` "DELETE /decks/:id hides the deck", which times out; this feature changes no code on that path and the containers here cannot reach Cloudinary (likely cause, not proven).
- T047: the quickstart scenarios were not walked by hand. They are covered by the integration tests, the `@full` spec and the screenshot runs on the local stack.
