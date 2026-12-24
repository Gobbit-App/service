#!/usr/bin/env bash
# Prints the commit each environment serves right now (its /version.json).
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
git fetch --quiet origin main || true

show() {
  local sha
  sha=$(curl -fsS -m 10 "$2/version.json" 2>/dev/null | grep -oE '[0-9a-f]{40}' | head -n 1)
  if [ -z "$sha" ]; then
    printf '%-11s unreachable (%s)\n' "$1" "$2"
  else
    printf '%-11s %s\n' "$1" "$(git log -1 --format='%h  %cs  %s' "$sha" 2>/dev/null || echo "$sha")"
  fi
}

show Staging https://gobbit.niranhome.win
show Production https://thegobbit.app
