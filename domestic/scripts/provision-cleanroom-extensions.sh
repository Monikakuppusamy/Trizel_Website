#!/bin/bash
# Install the clean room's two host prerequisites into the Postgres the clean room runs against.
#
#   bash scripts/provision-cleanroom-extensions.sh
#
# RUN THIS ONCE PER CONTAINER, AND AGAIN AFTER ANY RECREATE.
#
# Why this exists. The clean room needs two things from the SERVER that no migration can supply,
# because CREATE EXTENSION reads a control file off the server's filesystem:
#
#   1. basejump-supabase_test_helpers, which step 5 asserts by name and every step-6b suite opens
#      by creating. It provides tests.create_supabase_user and tests.authenticate_as, which the
#      seed scripts, rls-coverage-audit.sql and the packages/domain integration suites all call.
#   2. a pgTAP new enough for migrations/shim/supabase-shim.sql, which GRANTs on 1096 function
#      signatures. supabase/postgres:15.8.1.060 ships pgTAP 1.2.0, which resolves 1080 of them.
#
# Both had been established BY HAND on a container that was replaced on 17-Sep-2026, and existed
# in no repository and no compose file, so the replacement took both with it. From 09-Oct-2026 the
# clean room reported FAIL on 17 consecutive runs with tsc at 0 errors throughout, first at
# createdb and then at step 1, on code that was not broken. Nothing ran between 06-Sep and 09-Oct,
# so a break introduced on 17-Sep stayed invisible for three weeks. Vendoring the files here and
# resolving them from the repo is what makes the clean room's fresh-clone claim true of its
# prerequisites too, which was the one part of the harness that a fresh clone could not reproduce.
#
# The extension directory is resolved through pg_config at run time rather than written out,
# because in this image /usr/share/postgresql/extension is a symlink into a hash-pinned
# /nix/store path. A compose bind mount onto that path would break on any image change.
set -euo pipefail

CONTAINER=${TRIZEL_PG_CONTAINER:-trizel-pg}
EXT_SRC="$(cd "$(dirname "$0")/../migrations/testlib/ext" && pwd)"
EXT_NAME=basejump-supabase_test_helpers
BASEJUMP_VERSION=0.0.6
PGTAP_VERSION=1.3.5

command -v docker >/dev/null || { echo "FAIL: docker not on PATH"; exit 1; }
docker inspect "$CONTAINER" >/dev/null 2>&1 \
  || { echo "FAIL: container $CONTAINER not found (set TRIZEL_PG_CONTAINER)"; exit 1; }

EXTDIR=$(docker exec "$CONTAINER" bash -lc 'dirname $(ls $(pg_config --sharedir)/extension/pgtap.control)')
[ -n "$EXTDIR" ] || { echo "FAIL: could not resolve the container's extension directory"; exit 1; }
echo "container=$CONTAINER  extension dir=$EXTDIR"
echo "vendored from=$EXT_SRC"

for f in "$EXT_NAME.control" "$EXT_NAME--$BASEJUMP_VERSION.sql"; do
  [ -r "$EXT_SRC/$f" ] || { echo "FAIL: missing vendored file $EXT_SRC/$f"; exit 1; }
  docker cp "$EXT_SRC/$f" "$CONTAINER:$EXTDIR/" >/dev/null
  echo "  installed $f"
done

# Upstream's own generated upgrade scripts, so PostgreSQL walks 1.2.0 -> 1.3.5 itself and the
# image's base pgtap--1.2.0.sql is never modified. pgTAP is pure SQL here, so none of this needs
# a shared library; the one LANGUAGE C function in the 1.3.1 step is guarded upstream by
# `EXCEPTION WHEN undefined_file`. The 1.3.5 step carries ONE local addition, documented in that
# file: a plan(integer) overload delegating to plan(bigint), because the shim is a dump of a
# database whose pgTAP predates upstream's widening and still GRANTs on plan(integer).
ls "$EXT_SRC"/pgtap--1.*.sql >/dev/null 2>&1 || { echo "FAIL: no pgtap upgrade scripts in $EXT_SRC"; exit 1; }
for f in "$EXT_SRC"/pgtap--1.*.sql; do
  docker cp "$f" "$CONTAINER:$EXTDIR/" >/dev/null
  echo "  installed $(basename "$f")"
done
docker exec "$CONTAINER" bash -lc \
  "sed -i -E \"s/^default_version = '1\\.[0-9.]+'/default_version = '$PGTAP_VERSION'/\" $EXTDIR/pgtap.control"

# Assert POSITIVE evidence. Files landing in a directory prove neither extension creates, and a
# gate that reports success off a copy rather than off the server is the failure this repo keeps
# catching in its own verification. Needs PGHOST/PGPORT/PGUSER/PGPASSWORD, as every other step does.
: "${PGHOST:?set PGHOST}" "${PGPORT:?set PGPORT}" "${PGUSER:?set PGUSER}" "${PGPASSWORD:?set PGPASSWORD}"
DB="trizel_extprovision_$(date +%Y%m%d%H%M%S)"
createdb "$DB"
trap 'dropdb --force "$DB" >/dev/null 2>&1 || true' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$DB" \
  -c "create extension pgtap with schema public;" \
  -c "create extension \"$EXT_NAME\" version '$BASEJUMP_VERSION';" >/dev/null

got=$(psql -At -d "$DB" -c "select extversion from pg_extension where extname='pgtap'")
[ "$got" = "$PGTAP_VERSION" ] || { echo "FAIL: pgtap reports $got, expected $PGTAP_VERSION"; exit 1; }
helpers=$(psql -At -d "$DB" -c "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='tests'")
[ "${helpers:-0}" -ge 9 ] || { echo "FAIL: $EXT_NAME created but schema tests holds only ${helpers:-0} functions"; exit 1; }
for fn in _retval _typename has_check hasnt_pk; do
  psql -At -d "$DB" -c "select 1 from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname='$fn' limit 1" | grep -q 1 \
    || { echo "FAIL: pgtap $PGTAP_VERSION installed but $fn is absent"; exit 1; }
done
psql -At -d "$DB" -c "select 1 from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname='plan' and pg_get_function_identity_arguments(p.oid)='integer'" | grep -q 1 \
  || { echo "FAIL: the plan(integer) compatibility overload is missing"; exit 1; }

echo "PROVISION OK: pgtap $got incl. plan(integer), $EXT_NAME $BASEJUMP_VERSION, $helpers helpers in schema tests"
