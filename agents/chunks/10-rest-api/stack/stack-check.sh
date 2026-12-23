#!/usr/bin/env bash
# Chunk 10: the CI `stack` job on this machine, with the Strapi-compatible API on a second
# listener: a scratch Postgres with schema + seed + throwaway people, the project image under
# profile `ci` (VANTAGE_API=admin=…,strapi=…), the page check, tests/admin_probe.mjs and the
# contract tests (tests/strapi/contract.mjs) against the image.
# Passwords are generated per run and never printed. CI's placeholder bucket addresses: no bucket
# is named or reached, so files have no public addresses (MEDIA_ADDRESSES=absent).
# Usage: agents/chunks/10-rest-api/stack/stack-check.sh <image> [keep]
#   keep: leave the containers running afterwards (admin on 58090, strapi on 58091) for timing
#         and the LaunchPad switch test; stop them with
#         `docker rm -f c10-check-postgres c10-check-vantage c10-check-vantage-strapi`.
set -euo pipefail
cd "$(dirname "$0")/../../../.."
export MEDIA_BUCKET_URL=https://storage.googleapis.com/contrapi-ci-no-bucket
export IMAGE_BUCKET=https://storage.googleapis.com/contrapi-ci-no-bucket
export IMAGE_URL=https://media.ci.invalid
export MAX_IMAGE=20
IMAGE="${1:-contrapi:c10}"
# The image's platform: CI's linux/amd64 by default; PLATFORM=linux/arm64 with an image built for
# arm64 runs natively on an arm Mac (emulated amd64 can miss the probe's 5 s run limits on a busy
# machine).
PLATFORM="${PLATFORM:-linux/amd64}"
KEEP="${2:-}"
PG=c10-check-postgres
VS=c10-check-vantage
PG_PORT=55433
API_PORT=58090
STRAPI_PORT=58091
export API="http://127.0.0.1:${API_PORT}"
export STRAPI="http://127.0.0.1:${STRAPI_PORT}"
export CI_ADMIN_EMAIL=ci-admin@contrapi.invalid
export CI_AUTHOR_EMAIL=ci-author@contrapi.invalid
DB_PASSWORD="$(openssl rand -hex 24)"
export CI_ADMIN_PASSWORD="$(openssl rand -hex 24)"
cleanup() { docker rm -f "$PG" "$VS" "$VS-strapi" > /dev/null 2>&1 || true; }
if [ "$KEEP" != keep ]; then trap cleanup EXIT; fi
cleanup

POSTGRES_PASSWORD="$DB_PASSWORD" docker run -d --name "$PG" -p 127.0.0.1:${PG_PORT}:5432 -e POSTGRES_PASSWORD -e POSTGRES_DB=contrapi postgres:17.10-alpine > /dev/null
for _ in $(seq 60); do docker exec "$PG" pg_isready -U postgres -d contrapi -h 127.0.0.1 > /dev/null 2>&1 && break; sleep 1; done
sleep 2
for f in schema seed; do
  docker exec -i "$PG" psql -U postgres -d contrapi -q -v ON_ERROR_STOP=1 < "tests/$f.sql" > /dev/null
done
hash="$(node tests/hash_password.mjs)"
docker exec -i "$PG" psql -U postgres -d contrapi -q -v ON_ERROR_STOP=1 -v hash="$hash" < tests/probe_people.sql > /dev/null
echo "database ready"

# Two containers of the same image: vantage-server serves `--static` only with a single API
# (with VANTAGE_API=admin=…,strapi=… the admin frontend answered 404; FEEDBACK.md), so the
# content API runs as its own process, VANTAGE_API=strapi.
export SECRET_POSTGRES_URL="postgres://postgres:${DB_PASSWORD}@host.docker.internal:${PG_PORT}/contrapi"
docker run -d --name "$VS" --platform "$PLATFORM" -p 127.0.0.1:${API_PORT}:8090 \
  --add-host host.docker.internal:host-gateway \
  -e PORT=8090 -e VANTAGE_PROFILE=ci -e SECRET_POSTGRES_URL \
  -e MEDIA_BUCKET_URL -e IMAGE_BUCKET -e IMAGE_URL -e MAX_IMAGE "$IMAGE" > /dev/null
ready=0
for _ in $(seq 90); do curl -fs "$API/v1/ready" > /dev/null && { ready=1; break; }; sleep 1; done
if [ "$ready" != 1 ]; then echo "vantage-server not ready; last lines:"; docker logs --tail 30 "$VS" 2>&1 | grep -vF "$DB_PASSWORD"; exit 1; fi
echo "server ready"
curl -fsS "$API/" | grep -q '<title>Contrapi admin</title>' && echo "page served"
status=0
# The admin probe first, alone: on an arm Mac both containers run emulated (amd64) and the
# probe's 5 s run limits don't hold with a second server busy beside it.
node tests/admin_probe.mjs "$API" > agents/chunks/10-rest-api/stack/admin-probe.log 2>&1 || status=$?
tail -1 agents/chunks/10-rest-api/stack/admin-probe.log
docker run -d --name "$VS-strapi" --platform "$PLATFORM" -p 127.0.0.1:${STRAPI_PORT}:8090 \
  --add-host host.docker.internal:host-gateway \
  -e PORT=8090 -e VANTAGE_API=strapi -e VANTAGE_PROFILE=ci -e SECRET_POSTGRES_URL \
  -e MEDIA_BUCKET_URL -e IMAGE_BUCKET -e IMAGE_URL -e MAX_IMAGE "$IMAGE" > /dev/null
ready=0
for _ in $(seq 90); do curl -fs "$STRAPI/v1/ready" > /dev/null && { ready=1; break; }; sleep 1; done
if [ "$ready" != 1 ]; then echo "strapi server not ready; last lines:"; docker logs --tail 30 "$VS-strapi" 2>&1 | grep -vF "$DB_PASSWORD"; exit 1; fi
echo "strapi server ready"
MEDIA_ADDRESSES=absent node tests/strapi/contract.mjs "$STRAPI" > agents/chunks/10-rest-api/stack/contract-image.log 2>&1 || status=$?
tail -2 agents/chunks/10-rest-api/stack/contract-image.log
found="$(docker run --rm --platform "$PLATFORM" --entrypoint sh "$IMAGE" -c 'find / -xdev -name ".env*" 2>/dev/null; true')"
if [ -n "$found" ]; then echo "env files in the image: $found"; status=1; fi
for c in "$VS" "$VS-strapi"; do
  if docker logs "$c" 2>&1 | grep -qF -- "$DB_PASSWORD"; then echo "DB password in $c log"; status=1; fi
  if docker logs "$c" 2>&1 | grep -qF -- "$CI_ADMIN_PASSWORD"; then echo "admin password in $c log"; status=1; fi
done
echo "stack-check exit $status"
exit $status
