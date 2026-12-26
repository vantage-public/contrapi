#!/bin/sh
# Chunk 11: the preview against a real site, on throwaway data: a fresh Postgres, this checkout's
# image as the admin (127.0.0.1:58090) and the content API (127.0.0.1:58091), with
# preview_settings naming a LaunchPad Next site on 127.0.0.1:3000 (started separately with
# NEXT_PUBLIC_API_URL=http://127.0.0.1:58091 PREVIEW_SECRET=preview_secret, LaunchPad's own
# example value). The site must be on 127.0.0.1, not localhost: browsers treat them as different
# sites and would keep the draft-mode cookie from the frame.
# People: ci-<role>@contrapi.invalid (tests/probe_people.sql), password from CI_ADMIN_PASSWORD.
#   CI_ADMIN_PASSWORD=… sh agents/chunks/11-preview/experiments/stack.sh up
#   sh agents/chunks/11-preview/experiments/stack.sh down
set -eu
cd "$(dirname "$0")/../../../.."
down() { docker rm -f c11-pg c11-admin c11-strapi >/dev/null 2>&1 || true; }
down
[ "${1:-}" = up ] || exit 0
PREVIEW="http://127.0.0.1:3000/api/preview?secret=preview_secret"
PW="c11$(openssl rand -hex 8)"
docker run -d --name c11-pg -p 127.0.0.1:55433:5432 -e POSTGRES_PASSWORD="$PW" -e POSTGRES_DB=contrapi postgres:17-alpine >/dev/null
for _ in $(seq 60); do docker exec c11-pg pg_isready -U postgres -d contrapi -h 127.0.0.1 >/dev/null 2>&1 && break; sleep 1; done
for f in schema seed; do docker exec -i c11-pg psql -U postgres -d contrapi -q -v ON_ERROR_STOP=1 < "tests/$f.sql"; done
hash="$(node tests/hash_password.mjs)"
docker exec -i c11-pg psql -U postgres -d contrapi -q -v ON_ERROR_STOP=1 -v hash="$hash" < tests/probe_people.sql
docker exec c11-pg psql -U postgres -d contrapi -q -c "UPDATE preview_settings SET site_url = '$PREVIEW'"
docker build -q -t contrapi:c11 .
URL="postgres://postgres:${PW}@host.docker.internal:55433/contrapi"
for api in admin strapi; do
  port=$([ "$api" = admin ] && echo 58090 || echo 58091)
  set -- -e PORT=8080 -e VANTAGE_API="$api" -e VANTAGE_PROFILE=ci -e SECRET_POSTGRES_URL="$URL" \
    -e MEDIA_BUCKET_URL=https://storage.googleapis.com/contrapi-ci-no-bucket \
    -e IMAGE_BUCKET=https://storage.googleapis.com/contrapi-ci-no-bucket -e IMAGE_URL=https://media.ci.invalid -e MAX_IMAGE=20
  if [ "$api" = admin ]; then
    docker run -d --name c11-admin -p "127.0.0.1:$port:8080" "$@" contrapi:c11 --static /app/web >/dev/null
  else
    docker run -d --name c11-strapi -p "127.0.0.1:$port:8080" "$@" contrapi:c11 >/dev/null
  fi
  for _ in $(seq 60); do curl -fs "http://127.0.0.1:$port/v1/ready" >/dev/null && break; sleep 1; done
  curl -fs "http://127.0.0.1:$port/v1/ready" >/dev/null && echo "$api ready" || { echo "$api not ready"; docker logs --tail 20 "c11-$api"; }
done
