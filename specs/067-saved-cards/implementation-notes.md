# 067 Saved cards — implementation notes

## Assumptions (unattended run)

- `checklists/saved.md` has 26 unticked reviewer questions. READY.md is `STATUS: READY` and merged, so implementation proceeds; the checklist is left unticked for the reviewer.
- D668–D676 re-checked against `origin/main` before starting: reserved for 067, used nowhere else.
- Test tasks written before their code are marked done once the matching implementation turns them green.

## Deviations

## Notes

- The reader language is pinned to English on `main` (D595), so the bottom-bar menu shows "Saved" even in a Hebrew deck today. The Hebrew label is in the copy table and unit tested; it appears when the pin is lifted.
