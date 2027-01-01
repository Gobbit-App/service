# Quickstart: check card locations

## Prerequisites

- `pnpm install`, Docker, `pnpm compose:up` or `pnpm dev` with a migrated database.
- Two people in one deck: an owner or editor, and a reader. A communal deck that is public.
- For real lookups: `GEOCODING_API_KEY` in the local `.env`. Without it, scenario 6 is what you see everywhere.
- `pnpm job:run place-sweep` runs a sweep now instead of within the minute.

States, limits and fields: [data-model.md](data-model.md). Routes: [contracts/card-locations-api.md](contracts/card-locations-api.md).

## Scenarios

1. **Pick a place (US1)**. New text card, Location "gan meir tel aviv", "Find place", pick the first, save. The card, its page and the public page show the text; it opens a maps app. As a reader there is no way to change it.
2. **Only a city (US1)**. New card with "Haifa" as location, no search, save, run the sweep. The text is unchanged and now opens a map. Search the deck for "Haifa": both the text and the city match.
3. **Shares (US2)**. Share a restaurant page with one address in its data, a Google Maps place link, a link with coordinates only, and an event page. Each proposal has a location marked "Found automatically"; the coordinates become an address after the sweep. Share a page with several branches: no location, and review offers the addresses.
4. **Prompt (US4)**. Save a card with "Herzl 10" in a deck without a home area and run the sweep. Its page shows one quiet line to an editor, none to the reader. "Keep as text" removes it for good.
5. **Home area (US5)**. As owner, set the home area to Haifa in the deck's settings. A new card "Herzl 10" is placed in Haifa. A card with a full address abroad is placed abroad. An editor can't change the home area.
6. **No key**. Unset the key and restart. "Find place" says that search isn't available; saving, sharing and importing work; the location stays text. Set the key again: waiting cards are placed within minutes.
7. **Import (US3)**. `pnpm import:notes <file> --deck <slug> --dry-run` with a `location:` field, then import. The preview shows it, the proposals have it. A too long one is marked on its row.
8. **Old cards**. A card from before the migration has no location and gets none after a sweep, also after its title is edited.

## Automated

```bash
pnpm test:unit
pnpm test:int
pnpm test:search
pnpm test:e2e            # the fake geocoder is part of the stack
pnpm typecheck && pnpm lint
pnpm build:web && pnpm budget
```

Matching quality (SC-002), by hand, with a real key: `pnpm --filter @gobbit/api places:probe`. It prints how many of the prepared places were right, wrong and left open.
