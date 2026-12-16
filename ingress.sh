#!/bin/sh
# ingress.sh <compose project> [seed]: load tests/schema.sql into the local composer Postgres,
# and tests/seed.sql when asked. The seed replaces every row (admin passwords included).
# The compose project name: services_status, stack.compose_project.
# tests/seed.sql is generated from the chunk seed JSON by tests/make_seed.py.
set -eu
cd "$(dirname "$0")"
P="${1:?compose project name: services_status, stack.compose_project}"
Q() { docker compose -p "$P" -f composer.yaml exec -T postgres psql -U postgres -d contrapi -q -v ON_ERROR_STOP=1; }
Q < tests/schema.sql
if [ "${2:-}" = seed ]; then Q < tests/seed.sql; fi
