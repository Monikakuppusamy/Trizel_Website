#!/bin/bash
# PLT-05 REFERENCE-DATA REHEARSAL · AT-PLTX-004
#
# The apply/reverse half of AT-PLTX-004's Definition of Done, verbatim: "each of the three
# reference migrations applies and reverses cleanly from the 493-migration baseline ... an
# apply-reverse-reapply cycle that ends with identical row counts."
#
# scripts/apply-reverse-rehearsal.sh (AT-PLT-007) already proves this for the WHOLE domestic
# set - all ~70-odd migrations, applied together, reversed together. This is narrower on
# purpose: it builds the platform-only baseline and applies ONLY the three reference migrations
# this milestone is about -
#   20260823140003_dom002_tenant_config.sql              (the account-scoped store)
#   20260823140004_dom003_indian_reference_data.sql      (shared rows into an existing table)
#   20260823140005_dom004_transport_modes_and_divisors.sql (account-scoped seed function)
# - so a failure here names one of these three, not "something among seventy".
#
# The reverse step runs the SAME migrations/reverse/REVERSE.sql the full rehearsal uses, not a
# hand-written subset: every statement in it is `drop ... if exists`, an exact-key delete or (2d)
# a revoke of one named privilege, so running it against a database that only has these three
# migrations applied drops nothing it doesn't find and touches no row these three didn't write.
# Regenerating it for a 3-migration subset would be a second copy of the same generator output to
# keep in sync by hand - the drift AT-PLT-007's own header warns about.
#
# The revoke is the one statement that can reach past these three migrations. 2d takes ten table
# privileges off public.ai_provider_api_keys and public.ai_token_usage even where the baseline
# already holds them. Where the platform migration completes (it needs pgsodium: the Engine, not a
# plain Postgres) RLS is on from the start and the bridge run in step 1 grants them, so the reverse
# removes ten privileges the baseline held, and re-applying these three migrations does not put
# them back, because the bridge grants them and these migrations do not. This script used to keep
# its own copy of the tolerance, which knew the enum labels and nothing else. Measured on 18 Oct
# 2026 with the ten granted after the platform migrations to stand in for a completed one: step 6
# reported ten differences nothing explained, and step 8 reported a second apply that differed from
# the first by the same ten. The tolerance is now read out of REVERSE.sql's own header and compared
# by lib/declared-tolerance.sh (reverse_vs_baseline in step 6, reapply_vs_first in step 8), so it
# accepts only what the generator declared. It tolerates the enum labels and the over-revoked
# privileges and not the declared RLS flags, because none of these migrations enables row level
# security on a platform table. Step 8 accepts a missing privilege only if the reverse really
# removed it. This script does not run the remedy: step 6b of apply-reverse-rehearsal.sh proves on a
# copy that re-running the bridge restores them, for the same two files. On a host without pgsodium
# the baseline holds none of the ten, nothing is lost and none of this is exercised, so a pass
# there proves the reverse path and not this.
#
#   bash scripts/plt05-reference-rehearsal.sh
#   bash scripts/plt05-reference-rehearsal.sh --self-test   # proves the diff can fail
set -u
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$(dirname "$0")/.."

REPO="${TRIZEL_REPO:-$(cd .. && pwd)}"
MIG="$REPO/apps/web/supabase/migrations"
REVERSE="migrations/reverse/REVERSE.sql"
SHIM=/tmp/trizmig/shim4.sql
[ -f "$SHIM" ] || SHIM="$PWD/migrations/shim/supabase-shim.sql"
[ -f "$SHIM" ] || { echo "shim not found at /tmp/trizmig/shim4.sql nor $SHIM"; exit 1; }
[ -f "$REVERSE" ] || { echo "no $REVERSE - run: python3 scripts/generate-reverse.py"; exit 1; }
[ -d "$MIG" ] || { echo "no migrations at $MIG (set TRIZEL_REPO)"; exit 1; }

SELFTEST=0
[ "${1:-}" = "--self-test" ] && SELFTEST=1

# The three files this rehearsal is scoped to. Named explicitly, not globbed by a lane prefix -
# a fourth file landing in the same numeric run would otherwise silently join the rehearsal.
TARGETS=(
  "20260823140003_dom002_tenant_config.sql"
  "20260823140004_dom003_indian_reference_data.sql"
  "20260823140005_dom004_transport_modes_and_divisors.sql"
)
for t in "${TARGETS[@]}"; do
  [ -f "$MIG/$t" ] || { echo "GATE_FAILED: target migration missing from disk: $t"; exit 1; }
done

source "$SCRIPT_DIR/lib/schema-dump.sh" || { echo "cannot source $SCRIPT_DIR/lib/schema-dump.sh"; exit 1; }

# reverse_vs_baseline and reapply_vs_first: what the reverse is allowed to leave behind, and the comparison that
# enforces it. From the library apply-reverse-rehearsal.sh also uses, so a privilege is judged by the same `explained`.
source "$SCRIPT_DIR/lib/declared-tolerance.sh" || { echo "cannot source $SCRIPT_DIR/lib/declared-tolerance.sh"; exit 1; }

DB="trizel_plt05_$(date +%H%M%S)"
WORK="/tmp/trizel-plt05-$$"
mkdir -p "$WORK"
fail=0

echo "═══ PLT-05 REFERENCE-DATA REHEARSAL · $DB ═══"
[ "$SELFTEST" -eq 1 ] && echo "    SELF-TEST: the reverse will be sabotaged on purpose"
createdb "$DB" || { echo "createdb failed"; exit 1; }
psql -q -d "$DB" -c "alter database \"$DB\" set search_path to public, extensions;"
trap 'dropdb "$DB" 2>/dev/null; rm -rf "$WORK"' EXIT

# ── step 1 · the 493-migration baseline: platform only, none of ours ─────────────────────────
echo "── step 1 · build the baseline (platform migrations only)"
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$SHIM" >/dev/null 2>&1 \
  || { echo "  shim FAILED"; exit 1; }
plat=0; envfail=0; realfail=0
while IFS= read -r f; do
  if psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f" >/dev/null 2>&1; then
    plat=$((plat+1))
  else
    out=$(psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f" 2>&1)
    if echo "$out" | grep -qE "pg_cron|pgsodium|revoke_nonce|public.nonces|already exists"; then
      envfail=$((envfail+1))
    else
      realfail=$((realfail+1)); echo "  UNEXPECTED FAIL: $(basename "$f")"
    fi
  fi
done < <(find "$MIG" -name "*.sql" ! -name "*_dom[0-9][0-9][0-9]_*" | sort)
psql -q -d "$DB" -f migrations/grants/GRANT-BRIDGE.sql >/dev/null 2>&1
plat_expected=$(find "$MIG" -name "*.sql" ! -name "*_dom[0-9][0-9][0-9]_*" | wc -l | tr -d ' ')
echo "  platform applied=$plat env-only-fail=$envfail unexpected-fail=$realfail (of $plat_expected on disk)"
[ "$realfail" -eq 0 ] || fail=1
[ $(( plat + envfail + realfail )) -eq "$plat_expected" ] \
  || { echo "  ← FAIL: $plat_expected platform migrations on disk, $(( plat + envfail + realfail )) accounted for"; fail=1; }

# The reference row this rehearsal is actually about: the airport codes dom003 seeds. Read off
# the migration file itself, not typed here - a rule-14 count that stays right if the migration
# ever seeds an eleventh. Each seeded row starts a line with `  ('CODE', ...)`.
RAW_CODES=$(grep -oE "^\s*\('[A-Z0-9]{3}'" "$MIG/20260823140004_dom003_indian_reference_data.sql" \
  | grep -oE "[A-Z0-9]{3}")
[ -n "$RAW_CODES" ] || { echo "  ← FAIL: could not read the seeded location codes back out of dom003 - the rehearsal has nothing to count"; exit 1; }
CODES=$(printf "%s\n" "$RAW_CODES" | sed "s/^/'/;s/$/'/" | paste -sd, -)
echo "  seeded codes read from dom003: $(printf "%s\n" "$RAW_CODES" | wc -l | tr -d ' ') ($CODES)"
CODE_COUNT_SQL="select count(*) from public.locations where location_code in ($CODES)"
base_codes=$(psql -At -d "$DB" -c "$CODE_COUNT_SQL")
echo "  seeded-code rows in baseline (must be 0 - the codes are ours, not the platform's): $base_codes"
[ "$base_codes" = "0" ] || { echo "  ← FAIL: the platform baseline already has one of dom003's codes - the fixture is not clean"; fail=1; }

echo "── step 2 · fingerprint the baseline"
dump_schema "$DB" "$WORK/baseline.txt" || { echo "  baseline snapshot INCOMPLETE"; exit 1; }
echo "  $(wc -l < "$WORK/baseline.txt" | tr -d ' ') lines"

# ── step 3 · apply exactly the three reference migrations, in order ──────────────────────────
echo "── step 3 · apply the three reference migrations"
dom=0; domfail=0
for t in "${TARGETS[@]}"; do
  out=$(psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$MIG/$t" 2>&1); rc=$?
  if [ $rc -eq 0 ]; then
    dom=$((dom+1)); echo "  ✓ $t"
  else
    domfail=$((domfail+1)); echo "  ✗ $t"
    echo "$out" | grep -E "ERROR|FATAL|could not connect|server closed" | head -1 | sed 's/^/      /'
  fi
done
echo "  applied=$dom/${#TARGETS[@]} failed=$domfail"
[ "$domfail" -eq 0 ] || fail=1

applied_codes=$(psql -At -d "$DB" -c "$CODE_COUNT_SQL")
echo "  seeded-code rows after apply: $applied_codes"

echo "── step 4 · fingerprint after the apply"
dump_schema "$DB" "$WORK/applied.txt" || { echo "  applied snapshot INCOMPLETE"; exit 1; }
if diff -q "$WORK/baseline.txt" "$WORK/applied.txt" >/dev/null; then
  echo "  ← FAIL: the apply changed nothing. The rehearsal would pass vacuously"
  fail=1
else
  echo "  $(diff "$WORK/baseline.txt" "$WORK/applied.txt" | grep -c '^[<>]') schema lines changed by the apply"
fi

# ── step 5 · the way back ─────────────────────────────────────────────────────────────────────
echo "── step 5 · reverse (migrations/reverse/REVERSE.sql, unmodified - see header)"
RUN_REVERSE="$REVERSE"
if [ "$SELFTEST" -eq 1 ]; then
  # Withhold tenant_config from the table-drop array on purpose. If the diff below still comes
  # back clean with tenant_config's table, columns and policies left standing, the diff is not
  # actually comparing what it claims to compare.
  RUN_REVERSE="$WORK/REVERSE-sabotaged.sql"
  sed "s/'tenant_config', //" "$REVERSE" > "$RUN_REVERSE"
  if ! diff -q "$REVERSE" "$RUN_REVERSE" >/dev/null; then
    echo "  withheld public.tenant_config from the reverse on purpose"
  else
    echo "  ← SELF-TEST BROKEN: nothing was withheld, the sed matched nothing"; fail=1
  fi
fi
rout=$(psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$RUN_REVERSE" 2>&1); rrc=$?
if [ "$rrc" -ne 0 ]; then
  echo "  ← FAIL: the reverse itself errored"; echo "$rout" | grep -i error | head -3 | sed 's/^/      /'; fail=1
else
  echo "  reverse ran clean"
fi

echo "── step 6 · fingerprint after the reverse, and diff against the baseline"
dump_schema "$DB" "$WORK/reversed.txt" || { echo "  reversed snapshot INCOMPLETE"; exit 1; }

# What the reverse may leave behind is read out of REVERSE.sql's own header and compared by lib/declared-tolerance.sh,
# the library apply-reverse-rehearsal.sh uses: the enum labels postgres cannot take back, and the table privileges 2d
# removes even where the baseline already held them. The declared RLS flags are not tolerated here, because these three
# migrations enable row level security on no platform table, so the reverse has none to leave. A host without pgsodium
# holds none of the ten privileges, so there CMP_LOST is 0 and the second class is never exercised.
reverse_vs_baseline "$WORK/baseline.txt" "$WORK/reversed.txt" "$REVERSE" "$WORK/cmp"; cmp_rc=$?
echo "  declared irreversible (from REVERSE.sql's own header): $CMP_LABELS enum labels"
echo "  declared over-revoked: $CMP_OVER table privileges the reverse may remove even where the baseline held them"
echo "  of those, held by the baseline and removed by the reverse: $CMP_LOST"
echo "  declared RLS flags the full set leaves on: $CMP_RLS, not tolerated here"
head -12 "$WORK/cmp-unexplained.txt" | sed 's/^/      /'

if [ "$cmp_rc" -eq 0 ]; then
  if [ "$CMP_EXPLAINED" -eq 0 ]; then
    echo "  ✓ back to the baseline"
  else
    echo "  ✓ back to the baseline, except $CMP_EXPLAINED differences the header declares ($CMP_LOST of them over-revoked privileges)"
  fi
else
  echo "  ← FAIL: $CMP_UNEXPLAINED schema differences the reverse did not explain (first 12 above; -1 means the fingerprints could not be compared)"
  fail=1
fi

echo "── step 7 · the row count this DoD is actually about"
reversed_codes=$(psql -At -d "$DB" -c "$CODE_COUNT_SQL")
if [ "$reversed_codes" = "$base_codes" ]; then
  echo "  ✓ dom003's seeded codes are back to baseline: $reversed_codes"
else
  echo "  ← FAIL: the reverse did not remove dom003's seeded rows"
  echo "      baseline    [$base_codes]"
  echo "      after apply [$applied_codes]"
  echo "      after undo  [$reversed_codes]"
  fail=1
fi

# ── step 8 · and forward again ────────────────────────────────────────────────────────────────
echo "── step 8 · re-apply, because a reverse you cannot re-apply is a hole"
re=0; refail=0
for t in "${TARGETS[@]}"; do
  if psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$MIG/$t" >/dev/null 2>&1; then re=$((re+1))
  else refail=$((refail+1)); echo "  ✗ $t"
    psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$MIG/$t" 2>&1 | grep ERROR | head -1 | sed 's/^/      /'; fi
done
echo "  re-applied=$re/${#TARGETS[@]} failed=$refail"
[ "$refail" -eq 0 ] || fail=1

dump_schema "$DB" "$WORK/reapplied.txt" || { echo "  re-applied snapshot INCOMPLETE"; exit 1; }
# What the reverse removed from a baseline that held it stays removed: none of these three migrations grants it, the
# bridge does. So the second apply may lack those declared privileges, and nothing else.
if reapply_vs_first "$WORK/applied.txt" "$WORK/reapplied.txt" "$WORK/cmp-lost.txt" "$WORK/cmp"; then
  if [ "$CMP_REAPPLY_DIFF" -eq 0 ]; then
    echo "  ✓ identical to the first apply"
  else
    echo "  ✓ identical to the first apply, except the $CMP_REAPPLY_DIFF declared over-revoked privileges the reverse removed (these migrations do not grant them, the bridge does)"
  fi
else
  echo "  ← FAIL: the second apply produced a different schema from the first"
  head -10 "$WORK/cmp-reapply-unexpected.txt" | sed 's/^/      /'
  fail=1
fi

reapplied_codes=$(psql -At -d "$DB" -c "$CODE_COUNT_SQL")
if [ "$reapplied_codes" = "$applied_codes" ]; then
  echo "  ✓ and the seeded-code row count is identical to the first apply: $reapplied_codes"
else
  echo "  ← FAIL: re-apply produced a different row count ($reapplied_codes vs first apply's $applied_codes)"
  fail=1
fi

echo
if [ "$SELFTEST" -eq 1 ]; then
  if [ "$fail" -ne 0 ]; then
    echo "SELF-TEST PASSED: withholding tenant_config from the reverse made the rehearsal FAIL."
    exit 0
  fi
  echo "SELF-TEST FAILED: the rehearsal passed with tenant_config withheld from the reverse."
  echo "That means the diff is not actually comparing what it claims to compare."
  exit 1
fi

note=""
[ "$CMP_LOST" -gt 0 ] && note=", except $CMP_LOST declared over-revoked privileges the bridge grants and the reverse removes (the remedy is not run here: see apply-reverse-rehearsal.sh step 6b)"
[ "$fail" -eq 0 ] \
  && echo "PLT-05 REHEARSAL VERDICT: PASS · $dom of ${#TARGETS[@]} migrations apply, reverse to the 493-migration baseline, and re-apply to an identical schema and row count$note" \
  || echo "PLT-05 REHEARSAL VERDICT: FAIL"
exit $fail
