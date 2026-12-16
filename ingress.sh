#!/bin/sh
# Build data/contrapi.sqlite when it is missing or empty. A file with content is left alone.
# tests/seed.sql is generated from the chunk seed JSON by tests/make_seed.py.
set -eu
cd "$(dirname "$0")"
mkdir -p data
if [ ! -s data/contrapi.sqlite ]; then
  sqlite3 data/contrapi.sqlite < tests/schema.sql
  sqlite3 data/contrapi.sqlite < tests/seed.sql
  echo "data/contrapi.sqlite built"
fi
