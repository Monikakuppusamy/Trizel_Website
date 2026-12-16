#!/bin/bash
# DEMO DATABASE · the clean room's schema steps and the demo seed, and nothing after them.
#
#   bash domestic/scripts/build-demo-db.sh            # name chosen for you, written to /tmp/demo_db
#   bash domestic/scripts/build-demo-db.sh my_demo    # or name it
#
# Why this is not `CLEANROOM_KEEP_DB=1 cleanroom-verify.sh`. The database that run keeps is the one
# every suite has just run against, and the suites move the demo's own fixtures: the ops suite
# departs and arrives AI-505 (ATD and ATA land on 22 Aug), the MAS suite leaves flights MAS-901,
# MAS-902 and SI-* on the board, and several suites leave draft LRs and converted or declined
# bookings in the inbox. Measured on 19 Oct 2026 against a kept clean-room database. A walkthrough
# that types a MAWB on AI-505 needs AI-505 as the seed left it, so this script stops at the seed.
#
# It runs the same commands as cleanroom-verify.sh steps 1, 2, 4 and 5, in the same order, then
# scripts/seed-demo.sql. It VERIFIES NOTHING: run cleanroom-verify.sh for the verdict. A platform
# migration that fails for want of pg_cron or pgsodium is tolerated exactly as the clean room
# tolerates it; any other failure stops the build.
#
# "Flights today" on the board counts from the moment the seed runs, so build on the day you show it.
set -u
cd "$(dirname "$0")/.."
REPO="${TRIZEL_REPO:-$(cd .. && pwd)}"
MIG="$REPO/apps/web/supabase/migrations"
SHIM=/tmp/trizmig/shim4.sql
[ -f "$SHIM" ] || SHIM="$PWD/migrations/shim/supabase-shim.sql"
[ -f "$SHIM" ] || { echo "shim not found"; exit 1; }
DB="${1:-trizel_demo_$(date +%Y%m%d%H%M%S)}"

echo "═══ demo database $DB ═══"
createdb "$DB" || { echo "createdb failed"; exit 1; }
psql -q -v ON_ERROR_STOP=1 -d "$DB" -c "alter database \"$DB\" set search_path to public, extensions;" \
  || { echo "FAIL: could not set search_path"; exit 1; }

echo "── shim"
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$SHIM" >/dev/null 2>&1 || { echo "FAIL: shim"; exit 1; }

echo "── migrations"
ok=0; envfail=0
while IFS= read -r f; do
  out=$(psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f" 2>&1); rc=$?
  if [ "$rc" -eq 0 ]; then ok=$((ok+1))
  elif [[ "$(basename "$f")" != *_dom[0-9][0-9][0-9]_* ]] && echo "$out" | grep -qE "pg_cron|pgsodium|revoke_nonce|public.nonces"; then
    envfail=$((envfail+1))
  else
    echo "FAIL: $(basename "$f")"; echo "$out" | grep ERROR | head -2; exit 1
  fi
done < <(find "$MIG" -name "*.sql" | sort)
echo "  applied=$ok env-only-fail=$envfail"

echo "── grant bridge"
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f migrations/grants/GRANT-BRIDGE.sql >/dev/null 2>&1 || { echo "FAIL: grant bridge"; exit 1; }

echo "── test helpers (the seed calls tests.create_supabase_user)"
psql -q -d "$DB" -c "do \$\$ begin if not exists (select 1 from pg_type t join pg_namespace n on n.oid=t.typnamespace where t.typname='aal_level' and n.nspname='auth') then create type auth.aal_level as enum ('aal1','aal2','aal3'); end if; end \$\$;" >/dev/null 2>&1
# not_after is the session expiry Supabase Auth keeps on auth.sessions, which public.is_super_admin() reads (dom176). Added
# here as well as in the committed shim for the same reason as the mfa_factors columns: /tmp may hold an older cached shim.
psql -q -d "$DB" -c "alter table auth.sessions add column if not exists aal auth.aal_level, add column if not exists not_after timestamptz;" >/dev/null 2>&1
psql -q -d "$DB" -c "create table if not exists auth.mfa_factors (id uuid primary key default extensions.uuid_generate_v4(), user_id uuid references auth.users(id) on delete cascade, status text, factor_type text, created_at timestamptz default now()); grant select on auth.mfa_factors to authenticated, anon;" >/dev/null 2>&1
psql -q -d "$DB" -c "alter table auth.mfa_factors add column if not exists friendly_name text, add column if not exists updated_at timestamptz default now(), add column if not exists secret text;" >/dev/null 2>&1
psql -q -d "$DB" -c "do \$\$ begin if not exists (select from pg_roles where rolname='postgres') then create role postgres superuser login; end if; end \$\$;" >/dev/null 2>&1
psql -q -d "$DB" -c 'create extension if not exists pgtap; alter extension pgtap set schema extensions; create extension if not exists "basejump-supabase_test_helpers";' >/dev/null 2>&1
psql -tA -d "$DB" -c "select 1 from pg_extension where extname='basejump-supabase_test_helpers'" 2>/dev/null | grep -q 1 \
  || { echo "FAIL: basejump-supabase_test_helpers is not installed (scripts/provision-cleanroom-extensions.sh)"; exit 1; }
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$REPO/apps/web/supabase/tests/database/00000-makerkit-helpers.sql" >/dev/null 2>&1 \
  || { echo "FAIL: makerkit helpers"; exit 1; }
psql -q -v ON_ERROR_STOP=1 -d "$DB" -c "grant usage on schema tests, makerkit, extensions to anon, authenticated, service_role; grant usage on schema public to service_role; grant execute on all functions in schema tests to anon, authenticated, service_role; grant execute on all functions in schema makerkit to anon, authenticated, service_role; grant execute on all functions in schema extensions to anon, authenticated, service_role; grant usage, select on all sequences in schema public to anon, authenticated, service_role;" >/dev/null 2>&1 \
  || { echo "FAIL: harness grants"; exit 1; }
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f migrations/grants/GRANT-BRIDGE.sql >/dev/null 2>&1 || { echo "FAIL: grant bridge re-apply"; exit 1; }

echo "── demo seed"
out=$(psql -v ON_ERROR_STOP=1 -d "$DB" -f scripts/seed-demo.sql 2>&1) || { echo "FAIL: seed-demo.sql"; echo "$out" | grep -E "ERROR|CONTEXT" | head -4; exit 1; }
echo "$out" | grep -E "NOTICE: +[A-Z-]+ SEED" | sed 's/^.*NOTICE: */  /'

echo "$DB" > /tmp/demo_db
echo "done: $DB (written to /tmp/demo_db). Remove with: dropdb --force $DB"
