#!/usr/bin/env bash
# Applies the alert rules and the page to Grafana: push.sh <grafana-url>, token on standard input.
set -euo pipefail

url=${1:-}
if [[ $url != https://* ]]; then
  echo 'usage: push.sh https://<grafana-url> (token on standard input)' >&2
  exit 2
fi
url=${url%/}
dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

# Both bodies are built first, so a missing file stops the run before anything is sent.
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
# The top key names the Grafana folder.
sed 's/^groups:/Gobbit production:/' "$dir/alerts.yml" >"$tmp/rules.yml"
{
  printf '{"dashboard":'
  cat "$dir/dashboard.json"
  printf ',"overwrite":true}'
} >"$tmp/dashboard.json"

IFS= read -rsp 'Grafana token: ' token || true
[[ -t 0 ]] && echo >&2
if [[ -z $token ]]; then
  echo 'no token' >&2
  exit 2
fi
# Quoted for curl's config syntax.
token=$(printf '%s' "$token" | sed 's/[\\"]/\\&/g')

post() {
  local path=$1 file=$2 response status
  shift 2
  # The token goes through stdin, never the arguments; no -L, so it reaches only this address.
  response=$(printf 'header = "Authorization: Bearer %s"\n' "$token" |
    curl --config - -sS --connect-timeout 10 --max-time 60 -w '\n%{http_code}' \
      "$@" --data-binary "@$file" "$url$path") || exit 1
  status=${response##*$'\n'}
  if [[ $status != 2?? ]]; then
    printf '%s answered %s\n' "$path" "$status" >&2
    # CI logs are public, and the body may name the monitoring address.
    [[ -n ${CI:-} ]] || printf '%s\n' "${response%$'\n'*}" >&2
    exit 1
  fi
  echo "pushed $path"
}

post /api/convert/prometheus/config/v1/rules "$tmp/rules.yml" \
  -H 'Content-Type: application/yaml' \
  -H 'X-Grafana-Alerting-Datasource-UID: grafanacloud-prom' \
  -H 'X-Grafana-Alerting-Exec-Err-State: Error'
post /api/dashboards/db "$tmp/dashboard.json" -H 'Content-Type: application/json'
