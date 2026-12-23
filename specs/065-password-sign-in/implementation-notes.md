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
