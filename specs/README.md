# Specs

Feature specifications, plans and task lists, written with [spec-kit](https://github.com/github/spec-kit)
(pinned to 1.2.2, see `.specify/init-options.json`). The rules every spec must satisfy are in
[`.specify/memory/constitution.md`](../.specify/memory/constitution.md); the roadmap is [`PLAN.md`](../PLAN.md).

## Layout

```text
specs/NNN-short-name/
├── spec.md                  # what and why (/speckit-specify, /speckit-clarify)
├── plan.md                  # how (/speckit-plan), plus research.md, data-model.md, contracts/, quickstart.md
├── tasks.md                 # ordered tasks (/speckit-tasks), checked off by /speckit-implement
├── checklists/              # optional (/speckit-checklist)
└── implementation-notes.md  # decisions the plan didn't make and deviations, logged while implementing
```

## Conventions

- **Numbering**: sequential, three digits. Phases 0–5 predate spec-kit and are recorded in
  [`005-phases-0-5`](./005-phases-0-5/README.md), so the first spec-kit feature is `006`. Numbers no
  longer track phases: a phase can take several features (e.g. Phase 6 → `006-…`, `007-…`).
- **Scope**: one bounded, shippable change per feature, usually one PR. Name the roadmap phase in
  the plan header.
- **Branches**: spec-kit's git extension is not installed; branch as usual (`feat/006-…` or a
  worktree). The active feature is tracked in `.specify/feature.json` (local only).
- **Decision IDs**: decisions in `research.md` continue the project-wide `D` numbering used in
  `docs/`: take the next free number across `docs/` and
  `specs/*/research.md` (Phase 6 reserves D129–D147; `010-e2e-journeys` uses D148–D155; Phase 7 reserves D156–D173; Phase 8 reserves D174–D191; `022-share-status` uses D192–D199; the Usability pass uses D200–D204 for `022-editor-navigation`, D205–D209 for `023-editor-inputs` and D210–D216 for `024-card-actions`; Phase 9 uses D217–D243; `034-browse-redesign` uses D244–D251; `033-app-analytics` uses D252–D258; `035-analytics-consent` uses D259–D266; `036-bottom-bar` uses D274–D280; `038-rich-text-body` starts at D281; `039-editor-experience` reserves D300–D319; `040-browse-swipe-categories` reserves D324–D339; `042-events` reserves D356–D379; `043-deck-header` uses D380–D382; `045-media-cards` uses D386–D400; the UI system, `docs/design/ui-system.md`, uses D416; `046-user-profile` uses D417–D429; `047-e2e-isolation` uses D430–D442; `049-import-v2` reserves D443–D451 and ADR-082; `050-model-spend-guard` uses D452–D458 and ADR-083; `051-member-email-privacy` uses D459–D465 and ADR-084; `052-invite-by-link` uses D466–D477 and ADR-085; `053-invited-first-run` uses D478–D489 and ADR-086; `054-hebrew-chrome` uses D490–D502 and ADR-087; `055-one-registration-flow` uses D503–D517, D531–D533 and ADR-088; `056-survey-cards` reserves D518–D530 and ADR-090; `057-full-user-onboarding` uses D534–D543; `058-google-sign-in` reserves D544–D555 and ADR-091; `059-app-metrics` reserves D561–D569 and ADR-092; `060-export-and-delete` reserves D570–D584 and ADR-093; `061-hebrew-reader` reserves D585–D596 and ADR-094; `062-custom-deck-domains` reserves D597–D616 and ADR-095; `063-communal-suggestions` reserves D617–D630 and ADR-096; `064-report-a-problem` reserves D631–D645 and ADR-097; `065-password-sign-in` reserves D646–D658 and ADR-098; `066-like-and-useful` reserves D659–D667 and ADR-100; `067-saved-cards` reserves D668–D676; `068-production-monitoring` reserves D677–D686 and ADR-101; `069-last-checked` reserves D687–D695; `071-jobs-dashboard` reserves D699–D707 and ADR-103; `070-native-mobile-framework` uses D696–D698, D708–D716 and ADR-102; the deck, app and profile settings split, `docs/design/web-pwa.md`, uses D717; `072-second-factor` reserves D718–D734 and ADR-104; `073-card-locations` reserves D735–D760 and ADR-105; `074-deck-branding` reserves D761–D775 and ADR-106). Decisions that outlive the feature become
  the next ADR in `docs/adr.md` (ADR-049 records the spec-kit adoption itself).
- **Ageing**: a feature folder is a working contract until its PR merges, then a historical record.
  Later changes get a new feature, not edits to a merged spec. Durable truth lives in
  `docs/architecture.md` (compact map), `docs/design/`, `docs/adr.md`, `README.md` and the constitution.
- **E2E tier**: every plan records "E2E tier: smoke | full | none — reason" (constitution V,
  ADR-053) and tags e2e tasks `[e2e:smoke]` or `[e2e:full]`.
- **Public**: this repository is public. Write specs for outside readers: no personal data, private
  notes, costs or credentials (ADR-023, ADR-049).

## Workflow

| Step | Command | Output |
|------|---------|--------|
| 1 | `/speckit-specify <outcome>` | `specs/NNN-name/spec.md` |
| 2 | `/speckit-clarify` | open questions resolved in `spec.md` |
| 3 | `/speckit-plan` | `plan.md`, `research.md`, `data-model.md`, `contracts/`, `quickstart.md` |
| 4 | `/speckit-tasks` | `tasks.md` |
| 5 | `/speckit-analyze` | consistency report (read-only) |
| 6 | `/speckit-implement` | code, tests, `implementation-notes.md` |
| 7 | `/speckit-converge` | remaining work appended to `tasks.md`; repeat 6–7 until Converged |

Small fixes with no new behaviour can skip the workflow.

Steps 1–5 can run unattended. In Claude Code, run `/spec-to-ready <outcome> [--security|--no-security]`
from `main`: it runs the same steps in the chat and creates the feature branch itself. Headless, start on a
fresh branch off `main` and run
`pnpm spec:auto -i spec="<outcome>" -i security_audit=yes|no`. It runs the spec-kit workflow
`.specify/workflows/spec-to-implement/` (specify → auto-clarify → plan → checklist → tasks →
analyze-and-fix → ponytail review → optional security review), with one headless
`claude -p --permission-mode auto` per step. Decisions it makes itself are marked
`(assumed)` under Clarifications, and anything only a person can decide goes under
`## Open Questions (BLOCKING)` in `spec.md`. Each review stage logs to `review-log.md`, and
`READY.md` starts with `STATUS: READY` or `STATUS: BLOCKED`. A BLOCKED run stops there with
nothing committed. A READY run commits everything, merges `main` in with `/sync-main` (conflicts resolved,
colliding ADR and D numbers moved), pushes and opens a draft PR, so the run
needs a clean tree and `gh` signed in as an account that can push here (export `GH_TOKEN` if you
have several). Review the PR and `READY.md` before running `/speckit-implement`. `specify workflow resume <run-id>`
continues a run that failed.

Merging a READY spec PR can start the implementation by itself. A machine set up with
`/spec-implement-setup` (Ubuntu or macOS) runs `scripts/spec-implement-poll.sh` every 15 minutes. Each
run takes the oldest spec whose `READY.md` on `main` says `STATUS: READY`. It claims the branch
`NNN-name-impl` with a create-only push, so with several machines each spec is taken once, then runs
implement → converge → ponytail review in a headless `claude -p` and opens a draft PR. If `main` moved
meanwhile and the PR conflicts, a second `claude -p` runs `/sync-main` and the result is pushed. That PR sets
`READY.md` to `STATUS: IMPLEMENTED`. A run that halts comments the reason on the spec PR and keeps the
branch; delete the branch to have the spec picked up again.

On that machine, `/spec-implement-status` (`scripts/spec-implement-status.sh`) reports the running spec,
task progress, the queue, halts and open implementation PRs.

## PR artifacts

`pnpm pr:artifacts` publishes to the PR's Artifacts tab: Spec overview (also published by the spec flow's
`publish` step; written for a product manager: decisions and deviations first, then why, what and how, delivery
last; it opens with `## Decisions to check` and `## Deviations` from `READY.md`, plus `## Deviations` from
`implementation-notes.md`), Feature status (once a task is checked or implementation notes exist) and UI walkthrough
(screenshots, split into `UI walkthrough 2`, … past 50 files). Implementation PRs run it after each push. If
the polling machine cannot publish, it saves `.artifacts/` under its state folder (`artifacts/`). Screenshots go in
`specs/NNN-name/.artifacts/screenshots/<screen>--<variant>.png` with an optional `<screen>.md` note; `.artifacts/`
is gitignored and screenshots use throwaway test data only (the repo is public). One-time setup:
`gh extension install github/gh-pr-artifact`; each reviewer enables Feature preview → Pull Request Artifacts.
