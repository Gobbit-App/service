# Research: Report a problem (064)

This feature reserves D631–D645 and ADR-097 (`specs/README.md`), after 063's D617–D630 and ADR-096. The plan
left no NEEDS CLARIFICATION. Each decision below gives its outcome, why it was chosen, and the alternatives
that were set aside.

## D631: Own table, one open report per member per card, withdraw deletes

- **Decision**: `card_reports` holds one row per report.
  - A partial unique index on `(item_id, reporter_user_id) WHERE state = 'open' AND reporter_user_id IS NOT NULL` keeps one open report per member per card.
  - Reporting again is an upsert on that index.
  - Withdrawing deletes the row.
  - States are `open`, `fixed`, `dismissed` and `card_removed`. No transition leaves a closed state.
- **Rationale**:
  - A report is about a card, not a change to it, so `item_events` would mix two audiences: its readers (owners and maintainers through `event.list`) are not the reporter.
  - Closing needs its own state and who closed it.
  - A withdrawn report is of no use to anyone. The decision event records that it happened.
- **Alternatives**:
  - A `withdrawn` state (kept rows nobody reads).
  - Rows in `item_events` (wrong audience, and no state).
  - A JSON list on `items` (FR-011 says reports never change the card).

## D632: Who reports, on which decks

- **Decision**:
  - Members in any role can report published cards they can read, on shared and communal decks.
  - Visitors can report only through the public pages of a public communal deck, on the product domain or the deck's own domain.
  - Personal decks have no reporting.
  - Curators may report their own deck's cards.
- **Rationale**:
  - Members of shared (family) decks see stale cards too.
  - Visitors can only read public communal decks, so that is the only place they can report.
  - A personal deck has one reader, who can fix the card themselves.
- **Alternatives**:
  - Communal decks only (leaves out family decks).
  - Readers only (editors see stale cards too).

## D633: Fixed reasons and a plain-text note

- **Decision**:
  - Reasons are the enum `wrong` ("Wrong or outdated"), `broken_link`, `inappropriate` and `other`.
  - The note is trimmed and empty becomes null. It holds at most 500 code points (`REPORT_NOTE_MAX`) and is required for `other`.
  - A longer note is refused (400 `invalid`), never cut.
  - Curators see it only as text: React text nodes in the app, `hono/html` escaping on pages. It is never passed through the rich-text plugins and never linkified.
- **Rationale**:
  - Fixed reasons are countable and translatable.
  - The note carries detail.
  - Keeping it plain text closes off markup injection (spec edge case).
- **Alternatives**:
  - Free text only (can't be counted).
  - Rich-text notes (an injection surface for no benefit).

## D634: Routing into the review area

- **Decision**:
  - `GET /decks/{id}/reports` lists open reports grouped by card, newest report first within a card, and cards ordered by their latest report.
  - It requires `item.publish`. Each card shows its title, type and link; each report shows its reason, note, time and reporter label (member name through `displayNameSql`, "Former member" when unlinked, "Visitor").
  - `GET /decks/{id}/review/count` returns `{ count, reports }`, where `reports` is the number of distinct cards with open reports.
  - `ReviewPill` shows `count + reports`, and the review screen shows a Reports section above the proposals.
- **Rationale**:
  - Curators already look at the review area, and one count is better than two (spec Clarifications).
  - A separate field in the count lets the screen label the two parts.
- **Alternatives**:
  - A separate inbox and pill (a second place to check).
  - Mixing reports into the proposal list (they are not proposals and can't be published).

## D635: Closing per card

- **Decision**:
  - `POST /items/{id}/reports/close` with `{ outcome: 'fixed' | 'dismissed' }` runs one `UPDATE … WHERE item_id = $1 AND state = 'open'`. It sets `state`, `closed_by_user_id`, `closed_at` and `updated_at`, and returns the count.
  - It requires `item.publish` on the card's deck. A card the caller can't see gives 404 as usual.
  - If no report is open, it answers 409 `no-open-reports`, so a stale screen learns about it.
- **Rationale**: one fix answers every report about the card (spec Clarifications).
- **Alternatives**: closing each report on its own (slower, with no use asked for).

## D636: Removal closes in the same transaction

- **Decision**:
  - Every write that takes a published card out of reading closes its open reports inside its own transaction through `reportsRepo.closeOpenForItem(tx, itemId, 'card_removed', actorId)`. There are four such writes today:
    - `items.service.archive`;
    - `items.service.update` with a `status: 'archived'` patch;
    - `items.service.remove`;
    - `reminders.repo.dismiss`, which archives the card itself.
  - The `items.service` paths pass an `inTx` hook, combined with any existing hook through `composeInTx`. `items.repo.softDelete` gains the optional `inTx` parameter that `update` already has, and `reminders.repo.dismiss` gains one too.
  - A deck soft delete leaves its reports in place: the deck can't be read, and its hard delete cascades them (FR-026).
  - Restore and undelete don't touch reports.
  - Hard deletes (prune, deck delete) cascade through the FK.
  - System archives (no user actor) set `closed_by_user_id = null`.
- **Rationale**: FR-013 needs the close to be atomic with the removal. The hook pattern already exists.
- **Alternatives**:
  - A DB trigger on `items.status` (it can't know the actor, and hides a rule from the service).
  - A sweep job (leaves open reports on removed cards in the meantime).

## D637: Member daily cap from the rows

- **Decision**:
  - Before inserting a new report, the service counts `card_reports` rows where `reporter_user_id = me AND created_at > now() - 24h`.
  - At or over `REPORT_DAILY_CAP` (20, a code constant) it answers 429 problem `report-limit`, with `Retry-After` set from the oldest counted row plus 24 h.
  - Updating an open report doesn't count.
  - An index on `(reporter_user_id, created_at)` backs the count.
- **Rationale**:
  - `rate-limit.service` has hourly windows only.
  - The rows are already the record, so a rolling count needs no new window or table.
  - A withdraw-and-resubmit loop reaches nobody, because the withdrawn row is gone from the curators' list.
- **Alternatives**:
  - A new daily window in `rate-window.ts` (more code for one caller).
  - An hourly limit (not what FR-018 says).

## D638: Visitor form pages

- **Decision**:
  - Pages: `GET /p/{slug}/i/{itemId}/report` renders the form; `POST` to the same path takes `application/x-www-form-urlencoded` with `reason`, `note` and `website`. The deck-host pair is `GET`/`POST /i/{itemId}/report`. Every route is class `anon` in `route-scope.ts`.
  - Visibility: the handler loads the card through `public-deck.service` with `role = null`, so a card the page wouldn't show gets the card page's 404.
  - Members: a member with a session who opens GET gets the 302 to the app, as the card page does.
  - POST order:
    1. honeypot non-empty → 303 to thank-you, nothing stored, `dropped · honeypot`;
    2. per-IP anon limiter bucket `report` (`REPORT_VISITOR_PER_IP_PER_HOUR`, 5/h, a code constant) → 429 page with `Retry-After`, `recordIpRefusal`;
    3. card visibility → 404;
    4. validation → 400 re-render with the input kept;
    5. per-deck visitor count over 24 h (default 50) → 429 page;
    6. insert with `from_visitor = true`, `reporter_user_id = null` → 303 to `…/report?sent=1`.
  - Every form and result page sends `Cache-Control: no-store` and never enters `page-cache`.
  - The `/p/*` read limiter also counts these requests, which is fine.
  - Session credentials are never read on these routes.
  - The public card page gains a plain "Report a problem" link. Its cache is unaffected, as the link is static.
- **Rationale**:
  - This mirrors the landing form (PRG, honeypot, `clientIp`, limiter, no-store), and the pages work with no JavaScript (SC-002).
  - The honeypot runs first, so bots learn nothing.
  - The per-IP check runs before any DB read.
- **Alternatives**:
  - A JSON endpoint for visitors (public pages have no JS).
  - A CAPTCHA (a new dependency, hostile to readers).
  - Storing an IP hash on the row (FR-022 forbids it; the limiter's in-memory state is enough).

## D639: Fixed notice derived in pending

- **Decision**:
  - `pendingListSchema` gains `reportsFixed: { itemId, deckSlug, title, closedAt }[]`. These are the caller's reports closed `fixed` within `REPORT_NOTICE_DAYS = 14`, only where the card is still published and readable by the caller (membership, `itemRevealedWhere`, `visibleCategoriesWhere`).
  - The list is capped by `PENDING_LIST_MAX`.
  - The bell keeps counting `items` only.
  - At close, the service records `report.notice` as `created` for each linked member reporter, or `skipped` (visitor, former_member, no_access).
- **Rationale**: this is the same pattern as 063 (D626), with no table and no seen marker. The row ages out on its own.
- **Alternatives**:
  - Push or mail (the spec rules them out for curators, and the reporter doesn't need them).
  - A notices table (more state for a 14-day hint).

## D640: Retention through the existing prune

- **Decision**: the weekly `prune-deleted-items` job also runs `DELETE FROM card_reports WHERE state <> 'open' AND closed_at < now() - 90 days` (`REPORT_RETENTION_DAYS = 90`), and logs `reportsPruned`.
- **Rationale**:
  - FR-015 fixes the period, so it is a constant, not an env var.
  - A weekly run keeps rows at most 97 days.
  - One more statement is better than a new job.
- **Alternatives**: a new daily job (another queue for one delete).

## D641: Privacy

- **Decision**:
  - In `personal-data.ts`, `card_reports` gets `{ fate: ['export', 'unlink'], why: 'reports a member made; kept for curators without the name' }`.
  - The account export gains `reportsMade[]`, with `itemId`, `deckSlug`, `reason`, `note`, `state`, `createdAt` and `closedAt`.
  - Account erasure deletes the user, and the FK `ON DELETE SET NULL` unlinks both `reporter_user_id` and `closed_by_user_id`.
  - Reports never appear in deck exports, search, Ask or public DTOs.
- **Rationale**: FR-025 and the existing survey-responses precedent.
- **Alternatives**: deleting reports on erasure (curators lose the signal about the card).

## D642: Events, metrics, alerts

- **Decision**:
  - `reports.events.ts` defines typed `report.submit`, `report.withdraw`, `report.close` and `report.notice` through `decisionLogger('report', …)`.
  - `LIMITERS` gains `report`.
  - Alerts: ≥ 5 `report.submit` accepted on one `itemId` within 1 h, and > 50 visitor refusals per hour.
  - The note is never logged.
- **Rationale**: `decisionLogger.record` already counts every decision event (ADR-092), so no new counter is needed.

## D643: Web placement

- **Decision**:
  - `CardActionBar` adds "Report a problem" to its `MoreMenu` actions when the deck isn't personal and the card is published. Offline it is disabled, with the existing offline hint.
  - `ReportSheet` (a native `<dialog>` like `DismissDialog`) fetches `GET /items/{id}/report` on open.
    - It shows reason radios and a note with a 500-character counter, plus Send (or Update) and Withdraw when a report is open.
    - On success, a toast says the report went to the deck's curators only.
  - `ReportsSection` renders in `d.$slug.review.tsx` for curators. Each row has an "Open card" link and Fixed/Dismissed buttons.
  - The notifications list renders `reportsFixed` rows like the 063 `published` rows.
- **Rationale**: every piece reuses an existing sibling (constitution X).

## D644: Language

- **Decision**:
  - `cards/report-copy.ts` is a `Record<Language, ReportCopy>` chosen by `useDeckLanguage()`.
  - The public form and thank-you copy goes in `PAGE_COPY` (EN/HE), and the pages render RTL for `he` decks.
  - The curator Reports section uses the review screen's existing copy approach.
  - Member names render inside `<bdi>`.
- **Rationale**: ADR-087. The surface follows the deck.

## D645: E3a overlap

- **Decision**: the About sheet link stays. When E3a is built, its per-card mail link is left out where the report action exists, and the go-list notes it.
- **Rationale**: the spec Assumptions. It avoids two "report" actions on a card.
