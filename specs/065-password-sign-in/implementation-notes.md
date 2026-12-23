# Implementation notes: 065 Password sign-in

Unattended run. Each line is an assumption or a departure from the plan.

## Assumptions

- `checklists/security.md` has 23 unchecked items. They are reviewer-owned requirement-quality questions, not work items, and `READY.md` records no open findings, so implementation proceeds and the boxes stay unticked.
- plan "Settle before starting": the READY status and this run are taken as the maintainer's agreement that the mail link stays for everyone and stays first.
- 064 merged first with migration `0042`, so this feature takes `0043`. ADR-098 and D646–D658 are still free.
- One draft PR for all phases, not the three in `tasks.md`.

## Deviations

- Delegation: tightly coupled tasks (test tasks and the tasks that turn them green) go to one `speckit-worker` run, not one run per task (as in 064).
- T001: the migration is `0043_password_sign_in` (`data-model.md` says `0042`); the `updated_at` trigger is appended to it by hand. `pnpm add` also deduped unrelated `tldts`/`source-map-js` versions; reverted, so the lockfile diff is additions only.
- T010/T011: tests and implementation were written together, so they were not seen failing first; the `changed` case was checked by removing the hash re-check.
- T014: `users.repo` gains `findForSignIn` (sees closed accounts, so `closed` is recorded by username too) and `lockLive` (share lock on the user row while the session opens).
- T013/T015: a NUL in `identifier` is a 400 (was a 500); a form-encoded post is refused with 415.
- T016: a password sign-in also clears unsaved editor drafts, as sign-out does, so a member who signs in again after an expired session loses them (the mail link keeps them). The earlier member's push subscription is not dropped.
- T016: `routes/join.tsx` passes the clearing helper to `JoinScreen`; on an invite the form closes and the screen asks who is signed in again instead of navigating to the same address.
