#!/usr/bin/env bash
# Capture golden request/response pairs from the reference Strapi (read-only GETs, plus two
# refused writes that change nothing). Usage:
#   agents/chunks/10-rest-api/fixtures/capture.sh [base-url]   (default http://localhost:1337)
# Each line of requests.txt is `<name> <METHOD> <path-and-query>`; the answer goes to
# <name>.json as { request, status, headers, body }. Re-run after a reseed; the reference
# Strapi must be up (refs/launchpad-run.sh dev, its Postgres container started).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
base="${1:-http://localhost:1337}"
tmp="$here/.capture-tmp"
mkdir -p "$tmp"
while read -r name method path extra; do
  [[ -z "${name}" || "${name}" == \#* ]] && continue
  hdr="$tmp/$name.h"; body="$tmp/$name.b"
  status=$(curl -s -g -X "$method" -D "$hdr" -o "$body" -w '%{http_code}' \
    -H 'Content-Type: application/json' \
    ${extra:+-H "Authorization: Bearer ${extra#bearer=}"} \
    ${DATA:+--data "$DATA"} "$base$path")
  ctype=$(grep -i '^content-type:' "$hdr" | tail -1 | cut -d' ' -f2- | tr -d '\r' || true)
  if jq -e . "$body" >/dev/null 2>&1; then
    jq --arg m "$method" --arg p "$path" --argjson s "$status" --arg ct "$ctype" \
      '{request: {method: $m, path: $p}, status: $s, headers: {"content-type": $ct}, body: .}' \
      "$body" > "$here/$name.json"
  else
    jq -n --arg m "$method" --arg p "$path" --argjson s "$status" --arg ct "$ctype" \
      --rawfile b "$body" \
      '{request: {method: $m, path: $p}, status: $s, headers: {"content-type": $ct}, body_text: $b}' \
      > "$here/$name.json"
  fi
  printf '%-40s %s %s\n' "$name" "$status" "$path"
done < "$here/requests.txt"
rm -rf "$tmp"
