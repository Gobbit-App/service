# Implementation notes: 061 Hebrew reader

## Curator string table

This is the curator batch list of Hebrew strings to review, appended per PR.

| File | Key | English | Hebrew |
| ---- | --- | ------- | ------ |

## Deviations


- T003 (a): the contract lists the personal deck's top-level ids (`/browse`, `/c/$category`, `/favorites`, `/upcoming`, `/archived`, `/search`, `/new`, `/shares`, `/review`, `/import`, `/links`, `/log`), but they are not in `FileRoutesById`; left out of both lists.
- T003 (b): `/account/reopen`, `/admin/decks` and `/settings_/delete` (added by 060) are in `ENGLISH_ROUTES`, since no 061 task gives them Hebrew copy (FR-010).
