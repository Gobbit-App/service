---
name: "spec-implement-setup"
description: "Set up a machine (Ubuntu or macOS) to implement READY specs automatically: checks the tools and logins, makes a dedicated clone and installs a timer that runs scripts/spec-implement-poll.sh. Use when asked to set up, check, pause or remove automatic spec implementation on a machine."
argument-hint: "[status | pause | resume | uninstall]"
user-invocable: true
disable-model-invocation: false
---

# Spec implement setup

`scripts/spec-implement-poll.sh` runs on a timer. Each run takes the oldest spec whose `READY.md` on `origin/main` says `STATUS: READY` and has no `<spec>-impl` branch. It claims that branch with a create-only push, so across machines each spec is taken once. It then runs `claude -p` in a worktree (implement → converge → ponytail review → draft PR), runs `/sync-main` if the PR conflicts with `main`, and exits. Success means an open PR on that branch. A run that halts comments on the spec PR and keeps the branch; deleting the branch lets a machine pick the spec up again. A run that pushed nothing and gave no reason (login, usage limit, network) releases the claim and exits non-zero, so the next run retries. Read the script before setting up.

You are running on the machine being set up. Everything here changes this machine outside the repo. Show the plan (clone path, timer, interval) and ask once before the first change.

## With an argument

- `status`: run `scripts/spec-implement-status.sh` (see `/spec-implement-status`).
- `pause` / `resume`: stop or start the timer (Linux `systemctl --user stop|start gobbit-spec-implement.timer`; macOS `launchctl bootout|bootstrap`).
- `uninstall`: disable and remove the units (or plist). Leave the clone, logs and worktrees, and say where they are.

## Setup

1. **Check prerequisites.** Report each line as ok or missing, and fix only with the user's go-ahead:
   - `git` ≥ 2.38 (`merge-tree --write-tree`) with `user.name`/`user.email`; Node ≥ 22; `pnpm`.
   - `gh auth status`, and `gh api repos/Gobbit-App/service -q .permissions.push` is `true`. If not signed in, ask the user to run `! gh auth login`. Also `gh extension install github/gh-pr-artifact` (needed by `pnpm pr:artifacts`).
   - Docker usable without sudo: `docker info`.
   - `claude` on PATH and signed in: `claude -p "reply OK"`. On a machine without a browser, ask the user to run `! claude setup-token`, then store the token as `CLAUDE_CODE_OAUTH_TOKEN=…` in `~/.config/gobbit-spec-implement.env` (mode 600). Never print the token or put it in a command line.
   - User-level Claude setup the run relies on: the ponytail plugin (`/ponytail:ponytail-review`), the speckit-token-ledger plugin (the repo enables it, its marketplace must be added) and the `speckit-worker` agent in `~/.claude/agents/` (CLAUDE.md delegates every task to it; it is not in the repo). Copy what is missing from the user's other machine.
   - Playwright Chromium for UI screenshots (`pnpm exec playwright install --with-deps chromium` in the clone; `--with-deps` needs sudo on Linux).
2. **Clone.** Make a dedicated clone (default `~/gobbit-implement`) on `main` and run `pnpm install`, then `pnpm typecheck && pnpm test:unit`: the pre-push hook runs these on every push the run makes, so they must pass on this machine (some unit tests fail under non-English locales). Never use a working copy someone edits: each run fast-forwards it.
3. **Dry run.** `scripts/spec-implement-poll.sh --dry-run` in the clone lists what it would claim without claiming.
4. **Install the timer** (default every 15 minutes). Use the PATH of the current shell so `claude`, `pnpm`, `node` and `gh` resolve.
   - **Linux** (systemd user units in `~/.config/systemd/user/`):

     `gobbit-spec-implement.service`
     ```ini
     [Unit]
     Description=Gobbit: implement READY specs
     After=network-online.target

     [Service]
     Type=oneshot
     WorkingDirectory=<clone>
     Environment=PATH=<PATH>
     EnvironmentFile=-%h/.config/gobbit-spec-implement.env
     ExecStartPre=/usr/bin/git pull -q --ff-only
     ExecStart=<clone>/scripts/spec-implement-poll.sh
     TimeoutStartSec=infinity
     ```
     `gobbit-spec-implement.timer`
     ```ini
     [Unit]
     Description=Gobbit: look for READY specs

     [Timer]
     OnCalendar=*:0/15
     Persistent=true

     [Install]
     WantedBy=timers.target
     ```
     Then `systemctl --user daemon-reload && systemctl --user enable --now gobbit-spec-implement.timer`, and `loginctl enable-linger "$USER"` so it runs while the user is logged out. Logs: `journalctl --user -u gobbit-spec-implement`.
   - **macOS**: a LaunchAgent `~/Library/LaunchAgents/app.gobbit.spec-implement.plist` with `StartInterval` 900, `WorkingDirectory` the clone, `EnvironmentVariables` PATH, `ProgramArguments` `/bin/sh -c "git pull -q --ff-only && scripts/spec-implement-poll.sh"`, and `StandardOutPath`/`StandardErrorPath` in the state directory. Load it with `launchctl bootstrap gui/$(id -u) <plist>`.
5. **Verify.** Start one run now (`systemctl --user start gobbit-spec-implement.service`, or `launchctl kickstart gui/$(id -u)/app.gobbit.spec-implement`) and show its output. With nothing READY it prints `nothing to implement`.

## Finish

Report the clone path, the timer and its interval, where logs go, and how to pause it (`/spec-implement-setup pause`). A run uses this machine's Claude subscription and holds the machine for as long as the implementation takes. One run at a time per machine.
