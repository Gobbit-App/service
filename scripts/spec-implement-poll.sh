#!/usr/bin/env bash
# Implements the oldest spec whose READY.md on origin/main says `STATUS: READY`, then exits.
# Run on a timer from a dedicated clone (see the spec-implement-setup skill). Usage: [--dry-run]
#
# The claim is the branch `<spec>-impl`: it is created with a push that succeeds only if the branch
# does not exist yet, so of several machines exactly one gets each spec. The implementation PR sets
# READY.md to `STATUS: IMPLEMENTED`, so a merged spec is not picked again once its branch is gone.
set -euo pipefail

main() {
  local dry_run=false
  [ "${1:-}" = "--dry-run" ] && dry_run=true

  local repo state
  repo=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
  state="${XDG_STATE_HOME:-$HOME/.local/state}/gobbit-spec-implement"
  mkdir -p "$state/logs" "$state/worktrees"
  cd "$repo"

  # One run per machine; a lock left by a killed run is taken over.
  if ! mkdir "$state/lock" 2>/dev/null; then
    if kill -0 "$(cat "$state/lock/pid" 2>/dev/null || echo 0)" 2>/dev/null; then
      echo "another run is active"
      return 0
    fi
  fi
  echo $$ >"$state/lock/pid"
  trap "rm -rf '$state/lock'" EXIT

  git fetch -q --prune origin

  local dir name branch
  for dir in $(git ls-tree -d --name-only origin/main specs/); do
    name=$(basename "$dir")
    branch="$name-impl"
    [ "$(git show "origin/main:$dir/READY.md" 2>/dev/null | head -n 1 | tr -d '\r')" = "STATUS: READY" ] || continue
    git rev-parse -q --verify "refs/remotes/origin/$branch" >/dev/null && continue

    if $dry_run; then
      echo "would claim $name"
      continue
    fi
    if claim "$name" "$branch" "$state/worktrees/$name"; then
      implement "$name" "$branch" "$state/worktrees/$name" "$state/logs/$name-$(date +%Y%m%d-%H%M%S).log"
      return
    fi
  done
  $dry_run || echo "nothing to implement"
}

claim() {
  local name=$1 branch=$2 wt=$3
  rm -rf "$wt"
  git worktree prune
  git worktree add -q --detach "$wt" origin/main
  # The random id keeps two machines' claim commits distinct; identical ones would both "win".
  git -C "$wt" commit -q --allow-empty --no-verify -m "chore(specs): start implementing $name" \
    -m "Claim-Id: $(od -An -N8 -tx8 /dev/urandom | tr -d ' ')"
  # Empty lease value = "only if the branch does not exist": the server decides, atomically.
  # --no-verify: the claim is an empty commit on main, nothing for the pre-push checks to see.
  if ! git -C "$wt" push -q --no-verify origin "HEAD:refs/heads/$branch" --force-with-lease="refs/heads/$branch:" 2>/dev/null; then
    echo "$name was claimed elsewhere"
    git worktree remove --force "$wt"
    return 1
  fi
  # Called as an `if` condition, so set -e is off here: check by hand. -C: a local branch may
  # remain from an earlier claim of the same spec.
  git -C "$wt" switch -q -C "$branch" --track "origin/$branch" || return 1
  echo "claimed $name"
}

implement() {
  local name=$1 branch=$2 wt=$3 log=$4 last
  printf '{"feature_directory":"specs/%s"}\n' "$name" >"$wt/.specify/feature.json"
  echo "implementing $name, log: $log"
  (
    cd "$wt"
    pnpm install --frozen-lockfile
    claude -p --permission-mode auto "$(prompt "$name" "$branch")"
  ) >"$log" 2>&1 || true
  last=$(grep -E '^(PR|HALTED):' "$log" | tail -n 1 || true)
  echo "${last:-HALTED: run ended without a result line}"

  case "$last" in
    PR:*)
      git worktree remove --force "$wt"
      ;;
    *)
      # Keep the branch (the claim) and the worktree for inspection; tell the spec PR why.
      local pr
      pr=$(gh pr list --state merged --base main --search "$name in:title" --json number -q '.[0].number' || true)
      if [ -n "$pr" ]; then gh pr comment "$pr" --body "Automatic implementation of \`specs/$name\` stopped on branch \`$branch\`: ${last:-the run ended without a result}. Delete the branch to let it be picked up again." >/dev/null; fi
      ;;
  esac
}

prompt() {
  local name=$1 branch=$2
  cat <<EOF
Unattended run: implement the feature in specs/$name. .specify/feature.json points to it and you are on branch $branch, already pushed. Never stop to ask. Follow CLAUDE.md, including its rule for unattended runs: take the most conservative option and record each assumption in specs/$name/implementation-notes.md.

1. Run /speckit-implement, then /speckit-converge; repeat implement and converge until converge reports Converged.
2. Run /ponytail:ponytail-review and fix what it finds.
3. Change the first line of specs/$name/READY.md to \`STATUS: IMPLEMENTED\`.
4. Commit, push to $branch, and open a draft PR against main. The body follows .github/pull_request_template.md and links specs/$name.

If you must halt (a task fails or is blocked, an env var needs the maintainer's approval, or the spec has a gap or contradiction), commit and push the finished work, open no PR, and end with a line \`HALTED: <reason>\`. On success end with a line \`PR: <url>\`.
EOF
}

main "$@"
