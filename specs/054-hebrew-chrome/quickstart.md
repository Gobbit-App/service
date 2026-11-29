# Quickstart: Hebrew chrome, part 1

Validation scenarios for the feature. They cover the contracts in [`contracts/`](./contracts) and the column in [`data-model.md`](./data-model.md).

## Prerequisites

- `pnpm install`, Docker running, a local `.env` (README).
- `pnpm db:migrate` (applies `0032_deck_language`) and `pnpm dev`.
- To see the consent question, analytics on: `ANALYTICS_SITE_ID` set.

## Automated

```sh
pnpm typecheck                     # FR-012: a missing Hebrew string fails here
pnpm test:unit                     # copy tests, frames, formatter, components; English tests unmodified
pnpm test:int                      # PATCH rules, migration round-trip, preview, sign-in mail language
pnpm test:e2e -- --grep hebrew     # @full hebrew-deck.spec.ts
pnpm budget                        # initial bundle still ≤ 150 KB gzip
```

## Manual walkthrough

1. **Owner sets the language** (US3).
   - Expected: as an owner, open a shared deck → Settings → Deck → Language → עברית. The deck answer shows `language: 'he'`.
   - Expected: as a maintainer, the select isn't offered. `PATCH {language}` answers 403.
   - Expected: on the personal deck, there is no select, and the PATCH answers 409.
2. **Invite link** (US1).
   - Create a link, then open `/s/invite?t=…` signed out with redirects off (`curl`).
   - Expected: `<html lang="he" dir="rtl">` and a Hebrew `og:title`.
3. **Join and sign in.**
   - In a fresh browser profile, open the link.
   - Expected: Join is Hebrew and right to left.
   - Enter a new address. Expected: "check your mail" is Hebrew, and the mail in the local mailbox is Hebrew.
4. **Arrival.**
   - Open the mail link.
   - Expected: the consent question is Hebrew, with two equal buttons and no English flash.
   - Answer it. Expected: the welcome is Hebrew, right to left, with the Hebrew role sentence. The reader behind it is English (expected until part 2).
5. **Invite mail** (US1-3).
   - Invite an address to the Hebrew deck from Members.
   - Expected: the mail is Hebrew with the Hebrew role name.
6. **Public pages** (US2).
   - Make the deck public and add an event card. Open `/p/{slug}`, a category page, the card page and `/p/{slug}/c/no-such-category` signed out.
   - Expected: everything is Hebrew and RTL, and the date is written the Hebrew way.
   - Open `/p/no-such-deck` and `/p/{slug}/i/<random-uuid>`. Expected: today's English 404 for both.
7. **English unchanged** (FR-009).
   - Repeat 2–6 on an English deck. Expected: everything is as before.
   - Run the plain `/sign-in` with any browser language. Expected: English.
8. **Switch back.**
   - Set the deck to English. Expected: the invite page follows at once.
   - Public pages follow on a fresh load. A browser that cached the page may show the old language for up to 5 minutes (`max-age=300`).
