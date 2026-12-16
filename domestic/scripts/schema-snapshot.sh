#!/bin/bash
# SCHEMA SNAPSHOT · build the whole schema from an empty database and fingerprint it.
#
# Why this exists: renaming or relocating migrations must not change what the migrations
# PRODUCE. A green test suite does not prove that; the schema does. Run this before such a
# change and after it, then diff the two output directories. Nothing in either file depends on
# the database name, on wall-clock time, or on any random identifier, so a clean diff is a fact
# and not an opinion.
#
#   bash scripts/schema-snapshot.sh /tmp/snap-before
#   ... rename / move migrations ...
#   bash scripts/schema-snapshot.sh /tmp/snap-after
#   diff -u /tmp/snap-before/schema.txt /tmp/snap-after/schema.txt
#
# Two files are written:
#   apply-order.txt · every migration applied, in apply order, as "<md5 of contents>  <name>".
#                     The md5 column survives a rename, so an identical md5 SEQUENCE proves the
#                     same SQL ran in the same order under a different set of filenames.
#   schema.txt      · schemas, tables, columns (with ordinal position), enum labels (with sort
#                     order), constraints, indexes, policies, triggers, views, functions,
#                     sequences and table grants, plus a COUNTS block.
#
# It does NOT seed and does NOT run tests. cleanroom-verify.sh is the verdict; this is the
# evidence underneath it.
set -u
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$(dirname "$0")/.."

OUT="${1:-/tmp/trizel-schema-snapshot}"
REPO="${TRIZEL_REPO:-$(cd .. && pwd)}"
MIG="$REPO/apps/web/supabase/migrations"

SHIM=/tmp/trizmig/shim4.sql
[ -f "$SHIM" ] || SHIM="migrations/shim/supabase-shim.sql"

[ -d "$MIG" ] || { echo "no platform migrations at $MIG (set TRIZEL_REPO)"; exit 1; }

mkdir -p "$OUT"
DB="trizel_snapshot_$(date +%H%M%S)"
echo "═══ SCHEMA SNAPSHOT · fresh database $DB → $OUT ═══"
createdb "$DB" || { echo "createdb failed"; exit 1; }
psql -q -d "$DB" -c "alter database \"$DB\" set search_path to public, extensions;"

psql -q -d "$DB" -f "$SHIM" >/dev/null 2>&1

: > "$OUT/apply-order.txt"
applied=0; skipped=0
apply_one() {
  local f="$1"
  if psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f" >/dev/null 2>&1; then
    printf '%s  %s\n' "$(md5 -q "$f")" "$(basename "$f")" >> "$OUT/apply-order.txt"
    applied=$((applied+1))
  else
    # env-only failures (pg_cron, pgsodium) are expected on Homebrew Postgres and are recorded
    # as skipped so the two runs stay comparable rather than silently diverging.
    printf 'SKIPPED-%s  %s\n' "$(md5 -q "$f")" "$(basename "$f")" >> "$OUT/apply-order.txt"
    skipped=$((skipped+1))
  fi
}

# 1 · the platform's own migrations, in filename order (what Supabase does)
while IFS= read -r f; do apply_one "$f"; done < <(find "$MIG" -name "*.sql" | sort)

# 2 · the domestic migrations, if they still live in their own tree. After integration this
#     directory is gone and every file above is the whole story.
if compgen -G "migrations/sql/*.sql" > /dev/null; then
  for f in migrations/sql/*.sql; do apply_one "$f"; done
fi

# 3 · the grant bridge. Test-harness only, but it creates grants the snapshot reads, so both
#     runs must include it or neither.
psql -q -d "$DB" -f migrations/grants/GRANT-BRIDGE.sql >/dev/null 2>&1

echo "  applied=$applied skipped=$skipped  → $OUT/apply-order.txt"

# The query set lives in scripts/lib/schema-dump.sh so that apply-reverse-rehearsal.sh
# compares databases by the SAME definition of "the schema". Two copies would drift.
# The script's OWN directory, captured BEFORE the cd above. `$0` is the path the caller typed, so
# `$(dirname "$0")` after a cd resolves against the NEW working directory: run as
# `bash domestic/scripts/apply-reverse-rehearsal.sh` from the repository root it pointed at
# domestic/domestic/scripts/lib/ and the source failed. The four dump_schema calls below are each
# guarded, so this failed LOUDLY rather than silently - "baseline snapshot INCOMPLETE" naming a
# helper whose path exists - but the message sent a reader looking for a missing file that is there.
# Same class as the /tmp-only shim cleanroom-verify.sh fixed on 23 Aug: a verification script has to
# be runnable from wherever a person runs it, or the thing it verifies is only verified one way.
source "$SCRIPT_DIR/lib/schema-dump.sh" || { echo "cannot source $SCRIPT_DIR/lib/schema-dump.sh"; exit 1; }
dump_schema "$DB" "$OUT/schema.txt"; qfail=$?

[ "$qfail" -eq 0 ] || { echo "SNAPSHOT INCOMPLETE — one or more queries failed; do not diff this file"; dropdb "$DB"; exit 1; }
echo "  $(wc -l < "$OUT/schema.txt" | tr -d ' ') lines → $OUT/schema.txt"
grep -A20 "── COUNTS" "$OUT/schema.txt" | tail -n +2 | sed 's/^/  /'
dropdb "$DB"
echo "  (database $DB dropped)"
