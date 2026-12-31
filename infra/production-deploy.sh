#!/usr/bin/env bash
# Deploys one commit of main on the production server (ADR-099). Installed as
# /usr/local/sbin/gobbit-deploy and run as root by the CI deploy key's forced command:
#   gobbit-deploy <40-character commit>   (stdin: a GHCR token, used for this pull only)
#   gobbit-deploy reload                  (re-applies .env to the running commit, pulls nothing)
set -euo pipefail

GOBBIT_HOME=${GOBBIT_HOME:-/opt/gobbit}
sha=${1:-}
[[ $sha == reload || $sha =~ ^[0-9a-f]{40}$ ]] ||
  { echo 'usage: gobbit-deploy <40-character commit> | reload' >&2; exit 2; }

exec 9>"$GOBBIT_HOME/deploy.lock"
flock -n 9 || { echo 'another deploy is running' >&2; exit 1; }

cd "$GOBBIT_HOME/repo"
reload=
if [[ $sha == reload ]]; then
  # The running container names the commit; it can be read even when the app is down.
  reload=1
  image=$(docker inspect --format '{{.Config.Image}}' gobbit-api-1) || image=
  sha=${image##*:}
  [[ $sha =~ ^[0-9a-f]{40}$ ]] || { echo 'nothing to reload: deploy a commit first' >&2; exit 1; }
else
  git fetch --quiet origin main
fi
# The key may only ship what was merged: a compose file from elsewhere could mount the host.
git merge-base --is-ancestor "$sha" origin/main || { echo "$sha is not on main" >&2; exit 1; }
git checkout --quiet --force --detach "$sha"

export API_IMAGE_TAG=$sha WEB_IMAGE_TAG=$sha
compose() {
  # `timeout` cannot run a shell function, so a time limit goes in here.
  ${limit:-} docker compose --env-file "$GOBBIT_HOME/.env" \
    -f infra/docker-compose.yml -f infra/docker-compose.production.yml "$@"
}
if [[ -z $reload ]]; then
  DOCKER_CONFIG=$(mktemp -d)
  export DOCKER_CONFIG
  trap 'rm -rf "$DOCKER_CONFIG"' EXIT
  docker login ghcr.io --username gobbit-deploy --password-stdin >/dev/null
  compose pull --quiet
fi
compose up -d --remove-orphans --wait --wait-timeout 240 || {
  compose ps -a >&2
  echo "deploy of $sha failed; on the server: docker logs gobbit-api-1" >&2
  exit 1
}
# Its own step, so a broken collector can never fail a deploy.
if grep -Eq "^GRAFANA_CLOUD_TOKEN=[\"']?[^\"'[:space:]]" "$GOBBIT_HOME/.env"; then
  limit='timeout 120' compose --profile monitoring up -d --no-deps --force-recreate alloy ||
    echo 'warning: monitoring did not start' >&2
fi
docker image prune -af --filter until=48h >/dev/null
echo "deployed $sha"
