---
name: "spec-to-ready"
description: "Take a feature from a description to ready for /speckit-implement in this session: specify, auto-clarify, plan, checklist, tasks, analyze-and-fix, ponytail review, optional security review, READY.md. Use when asked to spec a feature end to end, run the spec-to-implement flow, or get a spec ready to implement."
argument-hint: "<feature description> [--security | --no-security]"
user-invocable: true
disable-model-invocation: false
---

# Spec to ready

Runs the `spec-to-implement` workflow in this session instead of through `specify workflow run`. The stages and their instructions live in `.specify/workflows/spec-to-implement/workflow.yml`; that file is the source of truth, so read it now and follow its steps in order. Do not copy its prompts into this skill.

## Input

`$ARGUMENTS` is the feature description (the workflow's `inputs.spec`). `--security` / `--no-security` sets `inputs.security_audit`. If neither flag is present, ask that one question with AskUserQuestion before starting. It is the only question this skill asks.

## Before the first step

- Read `.specify/workflows/spec-to-implement/workflow.yml`.
- Run `git fetch origin`. If the tree is dirty, stop and say so. If you are on `main`, you will branch after specify (see below). On any other branch, ask whether to continue there.

## Running the steps

Go through `steps` in order and give a one-line status after each one:

- **`shell` steps**: run `run` with Bash. A non-zero exit stops the flow; report the output.
- **`command` steps**: invoke the matching skill with the Skill tool (`speckit.plan` → `speckit-plan`, and so on). Pass `input.args` as the args, with `{{ inputs.spec }}` replaced by the feature description.
- **`prompt` steps**: carry out the step's `prompt` text as your own instructions. Ignore `timeout` and `integration`; they only apply to headless runs. Map the names it uses to skills: `/speckit.analyze` → `speckit-analyze`, "ponytail-review" → `ponytail:ponytail-review`, "security-audit" → `security-audit`.
- **`if` steps**: run `then` only when the condition is true, i.e. when security is on.

After `check-spec` passes and you are on `main`, create the feature branch with the same name as the feature directory: `git switch -c <NNN-name>`. This carries the new files across.

## Rules for the whole run

- Never stop to ask. The stage prompts say how to settle open points: record them as `(assumed)` under Clarifications, or as `## Open Questions (BLOCKING)` in spec.md. When a skill would ask you a question (for example checklist or specify clarifications), answer it yourself from the constitution, the codebase and earlier specs, and log the answer the way the stage asks.
- Follow `CLAUDE.md` as you would in any planning session (D-number reservations, E2E tier, prune the plan, nothing private in the public specs).
- Commit, push and open a PR only through the `commit`, `sync-main` and `publish` steps. They run only when `ready-gate` passes, so a BLOCKED run stays local.

## Finish

Report:

- the feature directory and branch;
- the first line of `READY.md` (`STATUS: READY` or `STATUS: BLOCKED`);
- if READY: the draft PR URL from `publish`; the next step is to review it, then `/speckit-implement`;
- what `sync-main` resolved or renumbered, and any conflict warning from `publish`;
- if BLOCKED: the blocking open questions and what needs a decision. Nothing was committed;
- any findings that were skipped, and why.

The token-ledger hook updates the spec's `token-usage.json` when this turn ends, after `publish`. On the next turn, commit and push it to the same branch.
