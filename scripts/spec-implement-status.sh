#!/usr/bin/env bash
# Read-only report on the automatic implementation loop (spec-implement-poll.sh) on this machine.
# Usage: [--offline]  (skips the timer, git fetch and GitHub)
set -u

offline=false
[ "${1:-}" = "--offline" ] && offline=true

state="${XDG_STATE_HOME:-$HOME/.local/state}/gobbit-spec-implement"
projects="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/projects"
repo=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)

newest_log() { ls -t "$state"/logs/$1-[0-9]*.log 2>/dev/null | head -n 1; }

if ! $offline; then
  echo "== Timer"
  if command -v systemctl >/dev/null 2>&1; then
    echo "timer: $(systemctl --user is-active gobbit-spec-implement.timer 2>/dev/null)"
    systemctl --user list-timers gobbit-spec-implement.timer --no-legend 2>/dev/null
  else
    launchctl print "gui/$(id -u)/app.gobbit.spec-implement" 2>/dev/null |
      grep -E 'state =|last exit code' || echo "timer: not loaded"
  fi
fi

echo "== Run"
running=""
pid=$(cat "$state/lock/pid" 2>/dev/null)
if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
  latest=$(ls -t "$state"/logs/*.log 2>/dev/null | head -n 1)
  # The poller locks on every tick; only a log newer than the lock belongs to this run.
  if [ -n "$latest" ] && [ "$latest" -nt "$state/lock/pid" ]; then
    running=$(basename "$latest" | sed -E 's/-[0-9]{8}-[0-9]{6}\.log$//')
    echo "active (pid $pid)"
  else
    echo "active (pid $pid), no spec started"
  fi
else
  echo "idle"
fi

for wt in "$state"/worktrees/*; do
  [ -d "$wt" ] || continue
  name=$(basename "$wt")
  log=$(newest_log "$name")
  if [ "$name" = "$running" ]; then
    echo "== $name: RUNNING"
  else
    echo "== $name: STOPPED (worktree kept)"
    halted=$([ -n "$log" ] && grep -E '^HALTED:' "$log" | tail -n 1)
    echo "${halted:-no HALTED line: the run ended without a PR or was killed}"
  fi
  tasks="$wt/specs/$name/tasks.md"
  if [ -f "$tasks" ]; then
    echo "tasks: $(grep -ci '^ *- \[x\]' "$tasks") done, $(grep -c '^ *- \[ \]' "$tasks") left"
    next=$(grep -m 1 '^ *- \[ \]' "$tasks" | cut -c1-120)
    [ -n "$next" ] && echo "next: $next"
  fi
  echo "commits ahead of main: $(git -C "$wt" rev-list --count origin/main..HEAD 2>/dev/null || echo '?'), uncommitted files: $(git --no-optional-locks -C "$wt" status --porcelain 2>/dev/null | wc -l | tr -d ' ')"
  git -C "$wt" log -n 3 --format='  %h %cr: %s' origin/main..HEAD 2>/dev/null
  # Claude keys a session's transcripts by its directory, non-alphanumerics replaced by "-".
  dir="$projects/$(printf %s "$wt" | sed 's/[^A-Za-z0-9]/-/g')"
  if [ -d "$dir" ]; then
    last=$(find "$dir" -name '*.jsonl' -exec ls -t {} + | head -n 1)
    if [ -n "$last" ]; then
      echo "last activity: $(date -r "$last" '+%F %T')"
      # Tool names and descriptions only: transcript text may quote anything.
      command -v jq >/dev/null 2>&1 && tail -n 50 "$last" |
        jq -r '.message.content? | arrays | .[] | select(.type == "tool_use") | "  \(.name) \(.input.description // "")"' 2>/dev/null |
        tail -n 3 | cut -c1-120
    fi
  fi
  [ -n "$log" ] && echo "log: $log"
done

if ! $offline; then
  echo "== Queue (READY on origin/main)"
  if git -C "$repo" fetch -q --prune origin 2>/dev/null; then
    for d in $(git -C "$repo" ls-tree -d --name-only origin/main specs/); do
      [ "$(git -C "$repo" show "origin/main:$d/READY.md" 2>/dev/null | head -n 1 | tr -d '\r')" = "STATUS: READY" ] || continue
      name=${d#specs/}
      if git -C "$repo" rev-parse -q --verify "refs/remotes/origin/$name-impl" >/dev/null; then
        echo "$name: claimed"
      else
        echo "$name: waiting"
      fi
    done
  else
    echo "git fetch failed"
  fi
  echo "== Open implementation PRs"
  gh pr list --state open --limit 100 --json url,headRefName,isDraft \
    -q '.[] | select(.headRefName | endswith("-impl")) | "\(.headRefName) \(if .isDraft then "draft" else "ready" end) \(.url)"' ||
    echo "gh failed"
fi

last=$(ls -t "$state"/logs/*.log 2>/dev/null | head -n 1)
if [ -n "$last" ]; then
  echo "== Latest log: $last"
  tail -n 5 "$last" | cut -c1-200
fi
