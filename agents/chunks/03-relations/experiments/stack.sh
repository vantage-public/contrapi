#!/bin/sh
# Chunk 03 generated-key trial: the CI stack job, locally, on a fresh database (a throwaway
# Postgres on 127.0.0.1:55432 and the branch's image): schema + seed, the admin probe, the
# contract tests. Leaves nothing behind but the logs in this folder.
#   sh agents/chunks/03-relations/experiments/stack.sh
set -eu
cd "$(dirname "$0")/../../../.."
HERE=agents/chunks/03-relations/experiments
PW="trial$(openssl rand -hex 8)"
ADMIN_PW="$(openssl rand -hex 16)"
cleanup() { docker rm -f c03-pg c03-admin c03-strapi >/dev/null 2>&1 || true; }
trap cleanup EXIT
cleanup
docker run -d --name c03-pg -p 127.0.0.1:55432:5432 -e POSTGRES_PASSWORD="$PW" -e POSTGRES_DB=contrapi postgres:17-alpine >/dev/null
for _ in $(seq 60); do docker exec c03-pg pg_isready -U postgres -d contrapi -h 127.0.0.1 >/dev/null 2>&1 && break; sleep 1; done
for f in schema seed; do docker exec -i c03-pg psql -U postgres -d contrapi -q -v ON_ERROR_STOP=1 < "tests/$f.sql"; done
hash="$(CI_ADMIN_PASSWORD="$ADMIN_PW" node tests/hash_password.mjs)"
docker exec -i c03-pg psql -U postgres -d contrapi -q -v ON_ERROR_STOP=1 -v hash="$hash" < tests/probe_people.sql
docker build -q -t contrapi:c03 . > "$HERE/docker-build.log" 2>&1
URL="postgres://postgres:${PW}@host.docker.internal:55432/contrapi"
for api in admin strapi; do
  port=$([ "$api" = admin ] && echo 58090 || echo 58091)
  docker run -d --name "c03-$api" -p "127.0.0.1:$port:8080" -e PORT=8080 -e VANTAGE_API="$api" -e VANTAGE_PROFILE=ci \
    -e SECRET_POSTGRES_URL="$URL" -e MEDIA_BUCKET_URL=https://storage.googleapis.com/contrapi-ci-no-bucket \
    -e IMAGE_BUCKET=https://storage.googleapis.com/contrapi-ci-no-bucket -e IMAGE_URL=https://media.ci.invalid -e MAX_IMAGE=20 \
    contrapi:c03 >/dev/null
  for _ in $(seq 60); do curl -fs "http://127.0.0.1:$port/v1/ready" >/dev/null && break; sleep 1; done
done
echo "== admin probe"
CI_ADMIN_EMAIL=ci-admin@contrapi.invalid CI_AUTHOR_EMAIL=ci-author@contrapi.invalid CI_ADMIN_PASSWORD="$ADMIN_PW" \
  node tests/admin_probe.mjs http://127.0.0.1:58090 > "$HERE/admin-probe.log" 2>&1 && echo pass || { echo FAIL; tail -20 "$HERE/admin-probe.log"; }
echo "== contract"
MEDIA_ADDRESSES=absent node tests/strapi/contract.mjs http://127.0.0.1:58091 > "$HERE/contract.log" 2>&1 || true
tail -3 "$HERE/contract.log"
