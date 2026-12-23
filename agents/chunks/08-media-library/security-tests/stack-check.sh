#!/usr/bin/env bash
# The CI `stack` job on this machine: a scratch Postgres with schema + seed + throwaway people,
# the project image under profile `ci`, the page check and tests/admin_probe.mjs.
# Passwords are generated per run and never printed. Usage: agents/vantage-1-21/stack-check.sh <image>
set -euo pipefail
# (Copy of agents/vantage-1-21/stack-check.sh with chunk 08's placeholder media variables, as
# .github/workflows/checks.yaml passes them: no bucket is named or reached.)
cd "$(dirname "$0")/../../../.."
export MEDIA_BUCKET_URL=https://storage.googleapis.com/contrapi-ci-no-bucket
export IMAGE_BUCKET=https://storage.googleapis.com/contrapi-ci-no-bucket
export IMAGE_URL=https://media.ci.invalid
export MAX_IMAGE=20
IMAGE="${1:-contrapi:v121}"
PG=v121-check-postgres
VS=v121-check-vantage
PG_PORT=55432
API_PORT=58090
export API="http://127.0.0.1:${API_PORT}"
export CI_ADMIN_EMAIL=ci-admin@contrapi.invalid
export CI_AUTHOR_EMAIL=ci-author@contrapi.invalid
DB_PASSWORD="$(openssl rand -hex 24)"
export CI_ADMIN_PASSWORD="$(openssl rand -hex 24)"
cleanup() { docker rm -f "$PG" "$VS" > /dev/null 2>&1 || true; }
trap cleanup EXIT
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

# The container reaches Postgres through the host (Docker Desktop / Colima: host.docker.internal).
SECRET_POSTGRES_URL="postgres://postgres:${DB_PASSWORD}@host.docker.internal:${PG_PORT}/contrapi" \
  docker run -d --name "$VS" --platform linux/amd64 -p 127.0.0.1:${API_PORT}:8090 \
  --add-host host.docker.internal:host-gateway \
  -e PORT=8090 -e VANTAGE_PROFILE=ci -e SECRET_POSTGRES_URL \
  -e MEDIA_BUCKET_URL -e IMAGE_BUCKET -e IMAGE_URL -e MAX_IMAGE "$IMAGE" > /dev/null
ready=0
for _ in $(seq 90); do curl -fs "$API/v1/ready" > /dev/null && { ready=1; break; }; sleep 1; done
if [ "$ready" != 1 ]; then echo "vantage-server not ready; last lines:"; docker logs --tail 30 "$VS" 2>&1 | grep -vF "$DB_PASSWORD"; exit 1; fi
echo "server ready"
curl -fsS "$API/" | grep -q '<title>Contrapi admin</title>' && echo "page served"
status=0
node tests/admin_probe.mjs "$API" || status=$?
found="$(docker run --rm --platform linux/amd64 --entrypoint sh "$IMAGE" -c 'find / -xdev -name ".env*" 2>/dev/null; true')"
if [ -n "$found" ]; then echo "env files in the image: $found"; status=1; fi
if docker logs "$VS" 2>&1 | grep -qF -- "$DB_PASSWORD"; then echo "DB password in server log"; status=1; fi
if docker logs "$VS" 2>&1 | grep -qF -- "$CI_ADMIN_PASSWORD"; then echo "admin password in server log"; status=1; fi
echo "stack-check exit $status"
exit $status
