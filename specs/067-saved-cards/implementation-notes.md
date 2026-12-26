# 067 Saved cards — implementation notes

## Assumptions (unattended run)

- `checklists/saved.md` has 26 unticked reviewer questions. READY.md is `STATUS: READY` and merged, so implementation proceeds; the checklist is left unticked for the reviewer.
- D668–D676 re-checked against `origin/main` before starting: reserved for 067, used nowhere else.
- Test tasks written before their code are marked done once the matching implementation turns them green.

## Deviations

None.

## Notes

- Saved asks for no next page while any fetch is running or paused (`ItemList` only waits for its own next page), so a next-page request can't cancel the refetch on open.
- The filter chips are 44 px (`--tap`), against 36 px in the waitlist sibling.
- `GET /me/saved` refuses unknown query parameters with a 400 (the query schema is strict, per T001).
- One `test:int` run had one failure in `google-sign-in.invites.int.test.ts` (code this branch doesn't touch); the file and a second full run passed.
- The `full` tier can fail a custom-domain sign-in under parallel workers: `adminApi` signs in as one shared address per worker (not changed here).

- The reader language is pinned to English on `main` (D595), so the bottom-bar menu shows "Saved" even in a Hebrew deck today. The Hebrew label is in the copy table and unit tested; it appears when the pin is lifted.
- Access tests (T018): there is no "leave deck" action (a member cannot remove themselves), so removal by the owner covers both; deck deletion has no restore, so only disappearance is tested.
- A change that settles while Saved is still on its very first load can leave that one answer stale (TanStack Query restarts an in-flight fetch only when it has data); the next opening refetches.

## Measure (SC-002, T025)

Throwaway e2e stack (production images, localhost, no network latency). One member, 10 decks (personal + 9 shared), 1,000 marked cards (1,000 favorites, 500 liked, 330 useful) out of 3,000 published. Goals met: first row under 1 s, API under 200 ms.

| Measure | Median | Max |
|---------|--------|-----|
| `GET /me/saved?limit=50`, All, warm (10 runs) | 24 ms | 25 ms |
| `GET /me/saved?limit=50&label=useful`, warm (10 runs) | 25 ms | 29 ms |
| Open `/saved` to first row, fresh browser context (no persisted cache, 10 runs, Pixel 7 emulation) | 379 ms | 501 ms |
| Reload in the same context, assets and persisted query cache warm (10 runs) | 215 ms | 233 ms |

First row is its insertion into the DOM, timed from navigation start by a `MutationObserver`, not paint.

`EXPLAIN (ANALYZE, BUFFERS)` of the statement the API ran (from the server log):

- All: execution 7.6 ms, planning 6.5 ms. Filter Useful: execution 5.1 ms, planning 3.8 ms.
- Plan: seq scans of `favorites` and `item_reactions` for the caller, `HashAggregate` per card, hash join to the visible-category set (a `HashAggregate` over all of `item_categories`), `items_pkey` lookup per marked card, top-N heapsort of 51.
- The seq scans reflect this dataset (one member owns every mark, small tables); the `favorites` primary key (user_id, item_id) and `item_reactions_user_idx` are available when other members' marks are present. The `item_categories` aggregate reads the whole table here; the plan at larger sizes was not measured. Nothing was tuned.

## End-to-end runs

- On `main` as it is, the whole `full` tier (and both tiers in one run) stops passing part way through: `/host` counts page loads in the anonymous per-IP limit (600 an hour), and every test shares one address. PR #281 removes that; this branch neither includes nor depends on it.
- With #281's change applied locally (not committed), the `full` tier gave 202 passed and 5 failed under 4 workers; the 4 files holding those 5 passed 36/36 with one worker.
- The `smoke` tier without #281 and with 2 workers gave 83 passed and 2 failed; both files passed 7/7 with one worker.

## PR review changes

- Row labels are icons only (star, thumb, bulb, as on the card), named for screen readers and in the `data-tip` tooltip.
- Filters show icon and text; below 480 px only the icon, the `Button` breakpoint. Their tooltip shows below, at every width.
