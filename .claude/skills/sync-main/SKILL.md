---
name: "sync-main"
description: "Merge origin/main into the current spec or feature branch and resolve the conflicts by this repo's rules (ADR, D and migration numbers, append-only logs, generated files). Use when a branch or PR conflicts with main; the spec-to-ready and automatic implementation flows call it before they finish."
argument-hint: ""
user-invocable: true
disable-model-invocation: false
---

# Sync main

Bring the current branch up to date with `main` so its PR merges cleanly. Merge, never rebase or force-push. Commit only; the caller pushes (when the user runs this directly, push the branch yourself, unless it is `main`).

1. Stop if you are on `main` or the tree is dirty (a changed `token-usage.json` alone is fine: commit it first). Run `git fetch origin`. If `origin/main` is already an ancestor of `HEAD`, skip to step 4.
2. Run `git merge --no-commit --no-ff origin/main`. Read what `main` brought (`git log -p HEAD..origin/main` on the conflicting files) before resolving.
3. Resolve by meaning, keeping the intent of both sides:
   - **Logs, lists, index tables, reservations** (`community-go-list.md`, `CHANGELOG.md`, the lists in `specs/README.md`, `docs/architecture.md`): keep both sides, `main`'s entries first. Keep one row when both sides edited the same row.
   - **Code and prose**: combine both changes. Never drop a change from `main` to make a conflict go away.
   - **Generated files** (`pnpm-lock.yaml`, `packages/api-client/openapi.json`, `packages/api-client/src/schema.d.ts`, route tree): take `main`'s, then regenerate (`pnpm install`, `pnpm api:openapi`, `pnpm build:web`).
   - **Migrations**: never hand-merge `packages/db/migrations/meta/`, and never edit a migration that is on `main`. Take `main`'s journal and snapshots, delete the branch's own migration, snapshot and down file after saving their SQL, then run `pnpm db:generate` for the next number and put the hand-written SQL and the down file back under it. Run `pnpm test:int`.
   - **`token-usage.json`**: keep the branch's for its own spec, `main`'s for any other.
4. Check the numbers even when nothing conflicted: two branches can take the same number in different files. Compare the ADR numbers, `D` numbers and migration numbers this branch adds (`git diff origin/main`) with those on `origin/main`, in `docs/adr.md` as well as the reservations in `specs/README.md`. `main` keeps its number; the branch moves to the next free one, everywhere it is cited (spec folder, `docs/`, `CLAUDE.md`, code comments, tests). Change only this branch's references, not `main`'s to the same number.
5. If what `main` brought changes something this feature's spec, plan or tasks rely on, update them. If that needs a product decision, record it under `## Decisions to check` in the feature's `READY.md` instead of asking.
6. Verify: `git diff --check` finds no conflict markers, and, if code changed on either side, `pnpm install --frozen-lockfile`, `pnpm typecheck` and `LC_ALL=en_US.UTF-8 pnpm test:unit` pass. Run `pnpm exec prettier --check` on the files you resolved.
7. Commit as `chore: merge main into <branch>` (a separate `docs:` commit when only step 4 or 5 changed something). If the branch has an open PR whose title or body cites a number you changed, fix it with `gh pr edit`.

If a conflict cannot be resolved without guessing at intent, run `git merge --abort` and say which file and why. Never commit a half-resolved merge.

Finish with the files that conflicted, how each was resolved, and any numbers that moved (old → new).
