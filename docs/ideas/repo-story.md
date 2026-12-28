# Idea: repo story

Status: parked, not specified or planned (noted 2026-12-28).

A skill or plugin that tells the story of a repository: what happened to it, in order, with the features, fixes and other key points along the way. Find an existing one first; build it if none fits.

## Wanted

- **Source:** merge commits; where the repo uses spec-kit, its `specs/` folders instead, tidying them up along the way.
- **Timeline:** very visual, mainly a flow like a river with the interesting points marked on it. Also queryable, and usable as text.
- **Enrichment:** where PR artifacts exist, pull their images and summaries into the story.
- **Sharing:** a good way to show it to others, and installable on other projects.
- **First user:** this repo.

## Starting points in this repo

- `specs/NNN-*/` (spec, `READY.md`, `implementation-notes.md`) and `docs/bugs/log/` give features and fixes without reading diffs.
- `scripts/pr-artifacts.ts` (`pnpm pr:artifacts`) publishes spec overviews and screenshots to a PR's Artifacts tab. The local copies are gitignored.

## To settle when picked up

- Which existing tools already do this.
- Whether PR artifacts can be read back from another tool or a script (not checked).
- What "tidying up specs" may change, and whether it needs approval each time.
- Where the story lives: a static page, a hosted page, text output, or several.
