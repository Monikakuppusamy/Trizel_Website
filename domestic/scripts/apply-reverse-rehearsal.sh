#!/bin/bash
# APPLY-AND-REVERSE REHEARSAL · AT-PLT-007
#
# The question this answers: if the domestic migrations are pushed to an environment that
# already has the platform schema, is there a way back?
#
# It builds a develop-shaped database (platform migrations only, no domestic), fingerprints it,
# applies the domestic migrations, reverses them with migrations/reverse/REVERSE.sql, fingerprints it again, and
# demands the two fingerprints match. Then it re-applies, because a reverse that leaves the
# database un-re-appliable is not a rollback, it is a hole.
#
#   bash scripts/apply-reverse-rehearsal.sh
#   bash scripts/apply-reverse-rehearsal.sh --self-test    # proves the diff can fail
#
# AT-DECC-023 added a second mode: --from N --to M walks a 1-based slice of the domestic
# migrations one file at a time, reversing each with ITS OWN per-file reverse
# (migrations/reverse/per-file/<migration>.reverse.sql, from the same generator) rather than the
# combined REVERSE.sql, and demands each one reverses to the fingerprint that existed
# immediately before it, then re-applies identically. Useful on its own for the narrower
# question a promotion actually needs - does THIS migration roll back cleanly - and combinable
# with --self-test, which then withholds one table from exactly one file's reverse in the range
# and expects only that file's diff to go red, named.
#
# Files 1..N-1 are applied first and left in place, because the state immediately before file N
# is files 1..N-1 applied, not an empty domestic schema. Before this they were not, so the walk
# began from the platform-only baseline and any file referencing an earlier domestic object could
# not even apply: --from 80 --to 81 died on dom110 with `relation "public.rpt_shipment_facts"
# does not exist`, which is dom040's table. The mode worked only for migrations with no earlier
# domestic dependency, and blamed the migration for a limit of the harness.
#
#   bash scripts/apply-reverse-rehearsal.sh --from 1 --to 8
#   bash scripts/apply-reverse-rehearsal.sh --from 80 --to 81
#   bash scripts/apply-reverse-rehearsal.sh --self-test --from 1 --to 8
#
# WHAT IT CANNOT GIVE BACK, and says so out loud: postgres has no DROP VALUE, so labels added
# to enum types the platform already owned stay behind.
#
# WHAT IT WILL NOT GIVE BACK, which is a different sentence: ROW LEVEL SECURITY a domestic
# migration enabled on a table the PLATFORM owns is left ON. Turning it back off would be the
# one direction a rollback must never be wrong in, because where the platform's own migration
# completed it enabled RLS itself and GRANT-BRIDGE.sql then granted authenticated full CRUD
# precisely BECAUSE RLS was on: disabling it hands every tenant's rows to any signed-in session.
# The generator's header carries the reasoning and the measurement.
#
# Those two sets, and the declared over-revoked privileges, are the ONLY differences the combined
# rehearsal tolerates. The over-revoked privileges (TRZ-198) are the table privileges the reverse's 2d
# removes even where the baseline already held them, declared per privilege and accepted only on the
# baseline-only side; step 6b then runs the remedy the reverse names and fails unless the bridge
# restores exactly those. ALL are read from REVERSE.sql rather than hardcoded here, so this script
# cannot tolerate more than the generator declared, and every one of them is printed. The RLS
# tolerance is also DIRECTIONAL: only a declared table going from off at the baseline to on after the
# reverse is accepted. The opposite transition, a protection this rehearsal LOST, is not tolerated for
# any table, declared or otherwise. Anything else is a failure.
#
# PER-FILE MODE TOLERATES THOSE TWO, read from that file's OWN reverse, AND A THIRD THING, because a
# file that only alters objects an earlier one owns (adds a column, an index or a key, re-defines a
# function) has nothing of its own to drop. Its reverse is an honest no-op, so the fingerprint
# immediately before it CANNOT come back, and until this was wired in the walk went red on every such
# file by construction. Each per-file reverse declares those objects in its header ("WHAT THIS FILE
# ALTERS BUT DOES NOT OWN") and the walk tolerates exactly them, in both directions:
#
#   - no difference may be UNDECLARED     · a leftover the file never admitted to
#   - no declaration may be UNWITNESSED   · a file claiming residue it does not actually leave, which
#                                           is how an over-broad list hides a real one
#   - the fingerprint's COUNTS must move by exactly the tolerated lines
#   - a reverse that says NOTHING TO DROP must have changed nothing at all
#
# lib/declared-tolerance.sh is the wiring and lib/declared-residue.awk the comparison; each has a
# property test that needs no database (declared-tolerance.test.sh, declared-residue.test.sh), and
# --self-test proves it on the live fingerprint: it withholds one declared object from a file that
# passes, and invents one, and both must turn that file's diff red.
#
# THE THIRD SET NEVER EXCUSES LOSING ROW LEVEL SECURITY. For a declared object the awk forgives any
# change to its TABLES line, and the generator declares the target of `alter table t disable row
# level security` as an alteration of t, so without a rule of its own this would turn a red into a
# green on the one transition this script has always refused. rls_lost() refuses it for EVERY table,
# declared or not, and the directional rule still applies to the declared RLS tables. The wiring
# keeps the old comparison's refusals; it only adds what the header declares.
#
# THE REVERSE IS HELD TO THE FILE'S TWO STATES TOO. A declaration says what the FILE leaves behind, and
# the awk cannot tell who took a line away, so every line that hangs off a declared object was
# forgiven whoever removed it: a reverse that dropped an unrelated column of a declared table passed.
# The wiring therefore compares three fingerprints, before the file, after it and after its reverse.
# A reverse may only move a line between the first two: it may not remove what stood both before and
# after, nor add what stood in neither. And it may not delete an object the file KEPT, even one the
# file altered: dom078's `drop type ... cascade` takes the column typed with the enum, and the data
# with it, which no line-level rule can see because that column has a different line before and after
# the file (_dt_conduct in lib/declared-tolerance.sh).
#
# WHAT A WALK COSTS. Each fingerprint (dump_schema) is about a minute on a full schema, measured
# 15 Oct 2026 on a Mac with local Postgres 15, and a file takes three of them on top of the one
# for the baseline and the one for the prefix, so a single file is roughly five minutes and the walk
# of every file is hours. The prefix is applied with no fingerprint in between, and prints progress
# every ten files so a slow run is distinguishable from a wedged one.
#
# Which is why the promotion order matters. develop: this file is the rollback. qa and main:
# take the snapshot immediately before the push and treat this file as the fast path, not the
# guarantee, because it gives back the schema and not the rows.
set -u
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$(dirname "$0")/.."

REPO="${TRIZEL_REPO:-$(cd .. && pwd)}"
MIG="$REPO/apps/web/supabase/migrations"
REVERSE="migrations/reverse/REVERSE.sql"
PERFILE_DIR="migrations/reverse/per-file"
SHIM=/tmp/trizmig/shim4.sql
[ -f "$SHIM" ] || SHIM="$PWD/migrations/shim/supabase-shim.sql"
[ -f "$SHIM" ] || { echo "shim not found at /tmp/trizmig/shim4.sql nor $SHIM"; exit 1; }
[ -f "$REVERSE" ] || { echo "no $REVERSE - run: python3 scripts/generate-reverse.py"; exit 1; }
[ -d "$MIG" ] || { echo "no migrations at $MIG (set TRIZEL_REPO)"; exit 1; }

SELFTEST=0
FROM=""
TO=""
while [ $# -gt 0 ]; do
  case "$1" in
    --self-test) SELFTEST=1; shift ;;
    --from) FROM="${2:-}"; shift 2 ;;
    --to) TO="${2:-}"; shift 2 ;;
    *) echo "unknown argument: $1 (expected --self-test, --from N, --to M)"; exit 1 ;;
  esac
done

# --from/--to together select the per-file mode; neither given falls through to the original
# whole-block rehearsal, unchanged.
PERFILE=0
if [ -n "$FROM" ] || [ -n "$TO" ]; then
  PERFILE=1
  case "$FROM" in ''|*[!0-9]*) echo "--from must be a positive integer, got '${FROM:-<none>}'"; exit 1 ;; esac
  case "$TO" in ''|*[!0-9]*) echo "--to must be a positive integer, got '${TO:-<none>}'"; exit 1 ;; esac
fi

if [ "$PERFILE" -eq 1 ]; then
  [ -d "$PERFILE_DIR" ] || { echo "no $PERFILE_DIR - run: python3 scripts/generate-reverse.py"; exit 1; }
  # `mapfile` is bash 4 and macOS ships bash 3.2, so DOM_FILES was never populated there and
  # `${#DOM_FILES[@]}` then tripped `set -u`: the per-file mode could not run on a Mac at all,
  # which is the half of AT-DECC-023 a promotion actually leans on. It failed loudly - exit 1,
  # naming the variable - rather than passing hollow, so nothing was ever mis-certified by it.
  # Portable while-read instead, counting as it goes because `${#arr[@]}` on an EMPTY array is
  # itself a `set -u` error in bash 3.2, which would just move the same crash to a clone with no
  # domestic migrations. The identical lesson is already written down in cleanroom-verify.sh
  # step 5b; it simply never reached this script.
  DOM_FILES=()
  DOM_COUNT=0
  while IFS= read -r _f; do
    DOM_FILES[$DOM_COUNT]="$_f"
    DOM_COUNT=$((DOM_COUNT + 1))
  done < <(find "$MIG" -name "*_dom[0-9][0-9][0-9]_*.sql" | sort)
  unset _f
  [ "$DOM_COUNT" -gt 0 ] || { echo "no domestic migrations under $MIG"; exit 1; }
  if [ "$FROM" -lt 1 ] || [ "$TO" -lt "$FROM" ] || [ "$TO" -gt "$DOM_COUNT" ]; then
    echo "invalid range --from $FROM --to $TO ($DOM_COUNT domestic migrations on disk, 1-based)"
    exit 1
  fi
  # Fail before touching postgres, and name the missing file, rather than discovering the gap
  # mid-rehearsal with a database already half torn down.
  for ((_i = FROM; _i <= TO; _i++)); do
    _base="$(basename "${DOM_FILES[$((_i - 1))]}")"
    _stem="${_base%.sql}"
    [ -f "$PERFILE_DIR/${_stem}.reverse.sql" ] \
      || { echo "no per-file reverse for $_base (expected $PERFILE_DIR/${_stem}.reverse.sql) - run: python3 scripts/generate-reverse.py"; exit 1; }
  done
  unset _i _base _stem
fi

# The script's OWN directory, captured BEFORE the cd above. `$0` is the path the caller typed, so
# `$(dirname "$0")` after a cd resolves against the NEW working directory: run as
# `bash domestic/scripts/apply-reverse-rehearsal.sh` from the repository root it pointed at
# domestic/domestic/scripts/lib/ and the source failed. The four dump_schema calls below are each
# guarded, so this failed LOUDLY rather than silently - "baseline snapshot INCOMPLETE" naming a
# helper whose path exists - but the message sent a reader looking for a missing file that is there.
# Same class as the /tmp-only shim cleanroom-verify.sh fixed on 23 Aug: a verification script has to
# be runnable from wherever a person runs it, or the thing it verifies is only verified one way.
source "$SCRIPT_DIR/lib/schema-dump.sh" || { echo "cannot source $SCRIPT_DIR/lib/schema-dump.sh"; exit 1; }

# read_declared, read_leaves, explained, declared_check and declared_mutations: what a reverse is
# allowed to leave behind, and the comparison that enforces it. In a library because the rehearsal
# needs it against a live database and lib/declared-tolerance.test.sh needs it against crafted
# fingerprints with no database, and two copies of a tolerance drift. read_declared and explained
# are the combined mode's functions, moved there so both modes share one definition. Each later grew an OPTIONAL
# argument (TRZ-198, over-revoked privileges); a caller that passes none behaves exactly as before.
source "$SCRIPT_DIR/lib/declared-tolerance.sh" || { echo "cannot source $SCRIPT_DIR/lib/declared-tolerance.sh"; exit 1; }

DB="trizel_rehearsal_$(date +%H%M%S)"
WORK="/tmp/trizel-rehearsal-$$"
mkdir -p "$WORK"
fail=0

echo "═══ APPLY-AND-REVERSE REHEARSAL · $DB ═══"
if [ "$SELFTEST" -eq 1 ]; then
  if [ "$PERFILE" -eq 1 ]; then
    echo "    SELF-TEST: the comparison will be sabotaged on purpose, and has to go red"
  else
    echo "    SELF-TEST: one table will be withheld from the reverse on purpose"
  fi
fi
createdb "$DB" || { echo "createdb failed"; exit 1; }
psql -q -d "$DB" -c "alter database \"$DB\" set search_path to public, extensions;"
trap 'dropdb "$DB" 2>/dev/null; dropdb "${DB}_remedy" 2>/dev/null; rm -rf "$WORK"' EXIT

# ── step 1 · a develop-shaped database: the platform, and nothing of ours ─────────────────────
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
echo "  platform applied=$plat env-only-fail=$envfail unexpected-fail=$realfail"
[ "$realfail" -eq 0 ] || fail=1
# DERIVED, not typed. This read `-ge 490` while 498 platform files existed, so eight could have
# vanished and the guard would still have passed. A floor that does not move with the directory
# stops being a floor. Every file must be ACCOUNTED FOR - applied, or failed for a known
# environment reason, or a real failure already reported above.
plat_expected=$(find "$MIG" -name "*.sql" ! -name "*_dom[0-9][0-9][0-9]_*" | wc -l | tr -d ' ')
[ $(( plat + envfail + realfail )) -eq "$plat_expected" ] \
  || { echo "  ← FAIL: $plat_expected platform migrations on disk, $(( plat + envfail + realfail )) accounted for"; fail=1; }

# The reference rows the domestic set writes INTO the platform's own tables. If the reverse
# eats a row the environment already had, the schema diff will not see it - these will.
COUNTS_SQL="select 'locations='||(select count(*) from public.locations)
          ||' roles='||(select count(*) from public.roles)
          ||' role_permissions='||(select count(*) from public.role_permissions)
          ||' countries='||(select count(*) from public.countries)"
base_rows=$(psql -At -d "$DB" -c "$COUNTS_SQL")
echo "  platform reference rows: $base_rows"

echo "── step 2 · fingerprint the baseline"
dump_schema "$DB" "$WORK/baseline.txt" || { echo "  baseline snapshot INCOMPLETE"; exit 1; }
echo "  $(wc -l < "$WORK/baseline.txt" | tr -d ' ') lines"

if [ "$PERFILE" -eq 1 ]; then
# ── per-file mode · walk --from..--to one migration at a time, each against its OWN reverse ───
echo "── per-file rehearsal · files $FROM..$TO of $DOM_COUNT ────────────────────────────────────"

# Self-test picks the FIRST file in range whose per-file reverse drops at least one table, and
# withholds it - same technique step 5 (below, whole-block mode) already uses for house_records,
# just aimed at one file's own reverse instead of the combined one.
sabotage_file=""; sabotage_table=""
# What the self-test has actually shown, counted rather than assumed. sabotage_hit is set only when
# the withheld table's own file went red AND the failure names the table; mutations_run counts the
# declared-object mutations (lib/declared-tolerance.sh) that ran on files which passed; selftest_bad
# counts the self-test's own checks that did not behave, which is a different sentence from "the
# rehearsal went red", and is why a BROKEN self-test no longer ends in PASSED.
sabotage_hit=0; mutations_run=0; selftest_bad=0
if [ "$SELFTEST" -eq 1 ]; then
  for ((i = FROM; i <= TO; i++)); do
    base="$(basename "${DOM_FILES[$((i - 1))]}")"; stem="${base%.sql}"
    rf="$PERFILE_DIR/${stem}.reverse.sql"
    tbl=$(sed -n '/^-- 2 - tables/,/^end \$\$;/p' "$rf" | grep -oE "array\[[^]]*\]" | head -1 \
          | grep -oE "'[a-z_0-9]+'" | head -1 | tr -d "'")
    if [ -n "$tbl" ]; then sabotage_file="$base"; sabotage_table="$tbl"; break; fi
  done
  if [ -z "$sabotage_file" ]; then
    # An alter-only range has no table of its own to withhold. It used to be declared BROKEN here,
    # because the only thing the self-test could do was withhold a table. It can now withhold a
    # DECLARATION instead, which is the half of the comparison an alter-only file exercises.
    echo "    SELF-TEST: no file in $FROM..$TO creates a table to withhold; declared objects will be withheld instead"
  else
    echo "    SELF-TEST: will withhold table '$sabotage_table' from $sabotage_file's own reverse"
  fi
fi

# ── the prefix · files 1..FROM-1, applied and LEFT IN PLACE ──────────────────────────────────
# Without this the walk started from the platform-only baseline, so file N was asked to apply
# against a database that had never seen files 1..N-1. For any migration that references
# something an earlier domestic file created, that is not a rollback test at all, it is an apply
# failure: `--from 80 --to 81` died on dom110 with `relation "public.rpt_shipment_facts" does not
# exist`, because dom040 and dom041 create it and neither had run. The mode therefore only ever
# worked for migrations with no earlier domestic dependency, which is a small and arbitrary
# subset, and it reported the gap as a FAIL against the migration rather than as a limit of the
# harness.
#
# The prefix is applied and NOT reversed: it is the state file FROM starts from, and the
# fingerprint taken after it is what file FROM's own reverse has to come back to. That is the
# whole point of AT-DECC-023's narrower question - does THIS migration roll back cleanly from the
# state that actually precedes it - and the state that actually precedes file N is files 1..N-1
# applied, never an empty domestic schema.
#
# --from 1 has no prefix and behaves exactly as before.
before_fp="$WORK/baseline.txt"
if [ "$FROM" -gt 1 ]; then
  echo "── prefix · files 1..$((FROM - 1)), applied and left in place so file $FROM starts where it really does"
  pre=0
  for ((j = 1; j < FROM; j++)); do
    pf="${DOM_FILES[$((j - 1))]}"
    pout=$(psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$pf" 2>&1); prc=$?
    if [ "$prc" -ne 0 ]; then
      echo "  ← FAIL: prefix file $j/$((FROM - 1)) $(basename "$pf") did not apply"
      echo "$pout" | grep -E "ERROR|FATAL|could not connect|server closed" | head -1 | sed 's/^/      /'
      fail=1; break
    fi
    pre=$((pre + 1))
    # Against a local database the whole prefix is seconds. Against a remote one (this gate has been
    # run against the Engine's Postgres over Tailscale) every file is a round trip, and a loop that
    # prints nothing for minutes cannot be told from a wedged one.
    [ $((pre % 10)) -eq 0 ] && echo "  ... prefix $pre/$((FROM - 1))"
  done
  # COUNTED, not assumed: a prefix that applied 40 of 79 files and then ran out of loop would
  # otherwise hand the walk a half-built database and call the first real diff a reverse defect.
  if [ "$fail" -eq 0 ] && [ "$pre" -ne "$((FROM - 1))" ]; then
    echo "  ← FAIL: prefix applied $pre of $((FROM - 1)) files"
    fail=1
  fi
  if [ "$fail" -eq 0 ]; then
    dump_schema "$DB" "$WORK/pf-prefix.txt" \
      || { echo "  ← FAIL: fingerprint after the prefix INCOMPLETE"; fail=1; }
  fi
  if [ "$fail" -eq 0 ]; then
    before_fp="$WORK/pf-prefix.txt"
    echo "  ✓ $pre files applied, $(wc -l < "$WORK/pf-prefix.txt" | tr -d ' ') line fingerprint is what file $FROM must reverse to"
  fi
fi

for ((i = FROM; i <= TO; i++)); do
  [ "$fail" -eq 0 ] || break
  f="${DOM_FILES[$((i - 1))]}"
  base="$(basename "$f")"
  stem="${base%.sql}"
  rf="$PERFILE_DIR/${stem}.reverse.sql"
  echo "── file $i/$DOM_COUNT · $base"

  out=$(psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f" 2>&1); rc=$?
  if [ $rc -ne 0 ]; then
    echo "  ← FAIL: $base did not apply"
    echo "$out" | grep -E "ERROR|FATAL|could not connect|server closed" | head -1 | sed 's/^/      /'
    fail=1; break
  fi
  dump_schema "$DB" "$WORK/pf-$i-after.txt" || { echo "  ← FAIL: fingerprint after applying $base INCOMPLETE"; fail=1; break; }

  run_reverse="$rf"
  if [ "$SELFTEST" -eq 1 ] && [ "$base" = "$sabotage_file" ]; then
    run_reverse="$WORK/pf-$i-sabotaged.sql"
    sed "s/'$sabotage_table'/'__sabotaged_missing_table__'/" "$rf" > "$run_reverse"
    if diff -q "$rf" "$run_reverse" >/dev/null; then
      echo "  ← SELF-TEST BROKEN: nothing was withheld from $base, the sed matched nothing"
      selftest_bad=$((selftest_bad + 1)); fail=1; break
    fi
    echo "    SELF-TEST: withheld table '$sabotage_table' from $base's own reverse"
  fi

  rout=$(psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$run_reverse" 2>&1); rrc=$?
  if [ "$rrc" -ne 0 ]; then
    echo "  ← FAIL: $base's own reverse errored"
    echo "$rout" | grep -i error | head -3 | sed 's/^/      /'
    fail=1; break
  fi
  dump_schema "$DB" "$WORK/pf-$i-reversed.txt" || { echo "  ← FAIL: fingerprint after reversing $base INCOMPLETE"; fail=1; break; }

  # The only tolerated differences: what THIS FILE's own reverse declares - read from its header,
  # never from REVERSE.sql, so a per-file run cannot tolerate more than that one migration
  # actually declared. Three declarations: the enum labels it cannot take back, the platform tables
  # it leaves RLS-enabled, and the objects it alters but does not own. lib/declared-tolerance.sh.
  declared_check "$before_fp" "$WORK/pf-$i-reversed.txt" "$WORK/pf-$i-after.txt" "$rf" "$WORK/pf-$i"
  echo "  declared irreversible: $DECL_LABELS enum labels," \
       "$DECL_RLS tables left RLS-enabled"
  if [ "$DECL_OBJECTS" -gt 0 ]; then
    names=$(head -6 "$WORK/pf-$i-carriers.txt" | paste -sd, - | sed 's/,/, /g')
    [ "$DECL_OBJECTS" -gt 6 ] && names="$names, ... and $((DECL_OBJECTS - 6)) more"
    echo "  declared altered, not owned: $DECL_OBJECTS objects ($names)"
  fi
  head -12 "$WORK/pf-$i-failures.txt" | sed 's/^/      /'

  if [ "$DECL_FAILS" -eq 0 ]; then
    if [ "$DECL_OBJECTS" -gt 0 ]; then
      echo "  ✓ $base reverses to the fingerprint immediately preceding it, except the $DECL_TOLERATED differences its header declares"
    else
      echo "  ✓ $base reverses to the fingerprint immediately preceding it"
    fi
    # --self-test: this file passed, so every declaration it makes is known to be witnessed, which is
    # what lets two mutations be decisive. Withhold one and it must go red naming the object; invent
    # one and it must go red as unwitnessed. A tolerance that has never been seen to refuse is not
    # one anybody should trust to.
    if [ "$SELFTEST" -eq 1 ] && [ "$DECL_OBJECTS" -gt 0 ]; then
      declared_mutations "$before_fp" "$WORK/pf-$i-reversed.txt" "$WORK/pf-$i-after.txt" "$rf" "$WORK/pf-$i"
      mutations_run=$((mutations_run + DECL_MUTATIONS))
      selftest_bad=$((selftest_bad + DECL_MUTATIONS_BAD))
    fi
  else
    echo "  ← FAIL: $base - $DECL_FAILS schema differences its reverse did not explain (first 12 above)"
    fail=1
    if [ "$SELFTEST" -eq 1 ] && [ "$base" = "$sabotage_file" ]; then
      # Red is not enough. A walk can go red for any reason, so the failure has to be about the
      # table that was withheld, or the self-test has shown nothing about the comparison.
      if grep -qF "$sabotage_table" "$WORK/pf-$i-failures.txt"; then
        sabotage_hit=1
        echo "  SELF-TEST: $base's diff went red as expected, and is named above"
      else
        selftest_bad=$((selftest_bad + 1))
        echo "  ← SELF-TEST BROKEN: $base went red, but nothing above names the withheld table '$sabotage_table'"
      fi
    fi
    break
  fi

  # forward again, becoming the "before" for the next file in the range
  out=$(psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f" 2>&1); rc=$?
  if [ $rc -ne 0 ]; then
    echo "  ← FAIL: $base did not re-apply"
    echo "$out" | grep -E "ERROR|FATAL|could not connect|server closed" | head -1 | sed 's/^/      /'
    fail=1; break
  fi
  dump_schema "$DB" "$WORK/pf-$i-reapplied.txt" || { echo "  ← FAIL: fingerprint after re-applying $base INCOMPLETE"; fail=1; break; }
  if diff -q "$WORK/pf-$i-after.txt" "$WORK/pf-$i-reapplied.txt" >/dev/null; then
    echo "  ✓ $base re-applies identically"
  else
    echo "  ← FAIL: $base - re-apply produced a different schema from the first apply"
    diff "$WORK/pf-$i-after.txt" "$WORK/pf-$i-reapplied.txt" | head -10 | sed 's/^/      /'
    fail=1; break
  fi

  before_fp="$WORK/pf-$i-reapplied.txt"
done

else
# ── step 3 · the push ────────────────────────────────────────────────────────────────────────
echo "── step 3 · apply the domestic migrations"
dom=0; domfail=0
while IFS= read -r f; do
  # ONE attempt, and the reason is captured FROM IT. This used to re-run the migration to read the
  # error, which applied it as a side effect and printed nothing when the re-run happened to
  # succeed. On 24-Aug the Engine's Postgres was OOM-killed by a concurrent notoxic-universe
  # `next build` and 58 migrations "failed" with no reason shown at all: the grep looked for ERROR
  # and the message was `FATAL: the database system is in recovery mode`. A diagnostic that cannot
  # report a dead server is worse than none, because it makes an environment failure look like a
  # code failure.
  out=$(psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f" 2>&1); rc=$?
  if [ $rc -eq 0 ]; then
    dom=$((dom+1))
  else
    domfail=$((domfail+1)); echo "  ✗ $(basename "$f")"
    echo "$out" | grep -E "ERROR|FATAL|could not connect|server closed" | head -1 | sed 's/^/      /'
  fi
done < <(find "$MIG" -name "*_dom[0-9][0-9][0-9]_*.sql" | sort)
echo "  applied=$dom failed=$domfail"
[ "$domfail" -eq 0 ] || fail=1
# DERIVED, and EXACT. This read `-ge 44` while 73 domestic migrations existed: twenty-nine could
# have failed to apply and the rehearsal would have called itself PASS. There is no environment
# excuse on this side - a domestic migration that does not apply is a defect, not a local quirk.
# WHAT THIS CATCHES: a migration present on disk that fails to apply. WHAT IT DOES NOT: a migration
# DELETED from disk, since both sides of the comparison then move together. That is deliberate -
# the old literal floor was supposed to catch deletion and had gone stale enough to catch nothing,
# and a deleted migration is a visible change in the diff. Step 2 of the clean-room counts the
# directory independently; this asserts that everything the directory holds actually ran.
dom_expected=$(find "$MIG" -name "*_dom[0-9][0-9][0-9]_*.sql" | wc -l | tr -d ' ')
[ "$dom" -eq "$dom_expected" ] \
  || { echo "  ← FAIL: $dom_expected domestic migrations on disk, only $dom applied"; fail=1; }

applied_rows=$(psql -At -d "$DB" -c "$COUNTS_SQL")
echo "  platform reference rows now: $applied_rows"

echo "── step 4 · fingerprint after the apply"
dump_schema "$DB" "$WORK/applied.txt" || { echo "  applied snapshot INCOMPLETE"; exit 1; }
if diff -q "$WORK/baseline.txt" "$WORK/applied.txt" >/dev/null; then
  echo "  ← FAIL: the apply changed nothing. The rehearsal would pass vacuously"
  fail=1
else
  echo "  $(diff "$WORK/baseline.txt" "$WORK/applied.txt" | grep -c '^[<>]') schema lines changed by the apply"
fi

# ── step 4b · a security invariant that only THIS order can see ──────────────────────────────────
# dom106 grants `authenticated` SELECT on seven named columns of public.ai_provider_api_keys so a tenant
# never reads encrypted_api_key. A column grant cannot narrow a table-level grant, and this baseline ran
# GRANT-BRIDGE.sql BEFORE the domestic set, which gives authenticated table-level CRUD when the platform
# migration completes. dom128 (TRZ-199) revokes that table-level SELECT. cleanroom-verify.sh runs the
# bridge AFTER the migrations and skips a table that already has column grants, so it cannot see the
# exposure; this can. A host without pgsodium has the table bare and no such grant, and passes either way.
_ak=$(psql -X -At -d "$DB" -c "select coalesce(to_regclass('public.ai_provider_api_keys') is not null and has_table_privilege('authenticated', 'public.ai_provider_api_keys', 'SELECT'), false)")
if [ "$_ak" = "f" ]; then
  echo "  ✓ authenticated holds no table-level SELECT on public.ai_provider_api_keys after the apply (dom106's column narrowing holds)"
else
  echo "  ← FAIL: authenticated holds table-level SELECT on public.ai_provider_api_keys after the apply, so encrypted_api_key is readable (TRZ-199)"
  fail=1
fi

# ── step 5 · the way back ────────────────────────────────────────────────────────────────────
echo "── step 5 · reverse"
RUN_REVERSE="$REVERSE"
if [ "$SELFTEST" -eq 1 ]; then
  # Withhold ONE table from the reverse. A rehearsal that has never seen its own diff go red
  # is a rehearsal that would not notice a down path quietly missing an object.
  RUN_REVERSE="$WORK/REVERSE-sabotaged.sql"
  sed "s/'house_records', //" "$REVERSE" > "$RUN_REVERSE"
  if ! diff -q "$REVERSE" "$RUN_REVERSE" >/dev/null; then
    echo "  withheld public.house_records from the reverse on purpose"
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

# The only tolerated differences, all read from the header of REVERSE.sql so this script cannot
# tolerate more than the generator declared.
read_declared "$REVERSE" "$WORK/residue.txt" "$WORK/rls.txt" "$WORK/overrevoked.txt"
echo "  declared irreversible: $(wc -l < "$WORK/residue.txt" | tr -d ' ') enum labels"
echo "  declared NOT reversed: $(wc -l < "$WORK/rls.txt" | tr -d ' ') platform tables left RLS-enabled"
while IFS= read -r _d; do echo "      $_d stays RLS-enabled"; done < "$WORK/rls.txt"
echo "  declared over-revoked: $(wc -l < "$WORK/overrevoked.txt" | tr -d ' ') table privileges the reverse may remove even where the baseline held them"

diff "$WORK/baseline.txt" "$WORK/reversed.txt" > "$WORK/diff.txt"
# Of the declared privileges, the ones the baseline really held and the reverse really removed. Nothing
# below is claimed or remedied for a privilege the baseline never had (a host without pgsodium has none).
overrevoked_unrestored "$WORK/diff.txt" "$WORK/overrevoked.txt" > "$WORK/lost.txt"
_lost=$(wc -l < "$WORK/lost.txt" | tr -d ' ')
echo "  of those, held by the baseline and removed by the reverse: $_lost"
unexplained=0
while IFS= read -r line; do
  case "$line" in
    '<'*|'>'*) ;;
    *) continue ;;
  esac
  explained "$line" "$WORK/residue.txt" "$WORK/rls.txt" "$WORK/overrevoked.txt" && continue
  unexplained=$((unexplained+1))
  [ "$unexplained" -le 12 ] && echo "      $line"
done < "$WORK/diff.txt"

if [ "$unexplained" -eq 0 ]; then
  echo "  ✓ the database is back to its baseline, except the $(wc -l < "$WORK/residue.txt" | tr -d ' ') declared enum labels," \
       "$(wc -l < "$WORK/rls.txt" | tr -d ' ') declared RLS flags and $_lost declared over-revoked privileges (step 6b)"
else
  echo "  ← FAIL: $unexplained schema differences the reverse did not explain (first 12 above)"
  fail=1
fi

# ── step 6b · the remedy the reverse names for what it over-revokes ───────────────────────────────
# The reverse's 2d removes every table privilege the domestic set granted on a platform-owned table,
# including one the baseline already held from GRANT-BRIDGE.sql (or the production grant export the
# bridge stands in for), and says the remedy is to re-run the bridge. Tolerating the difference above is
# only honest if that remedy works, so it is run here, ONLY when the reverse really removed a declared
# privilege, and three things are demanded: the bridge runs clean; every privilege the reverse removed is
# back; and the bridge changed nothing else the fingerprint records (it cannot see function EXECUTE
# grants, default privileges or ownership), because a remedy that also grants what the baseline never
# held would hide a difference this step exists to see.
#
# RUN ON A COPY, AND THAT IS NOT OPTIONAL. Step 8 has to re-apply onto what the reverse really leaves, and
# running the bridge on $DB itself would put back the grants the reverse removed. Before dom128 that hid a
# real defect: the restored table-level SELECT on public.ai_provider_api_keys made the re-apply reproduce
# the first apply, so step 8 went green by restoring the very state in which dom106's column narrowing
# withholds nothing. With dom128 in the set a re-apply removes that grant again, so that case no longer
# arises on its own; the copy keeps step 8 honest for any other grant. The remedy is therefore proven on a
# throwaway copy and $DB is untouched.
if [ "$_lost" -gt 0 ]; then
  echo "── step 6b · the remedy, on a copy: re-run GRANT-BRIDGE.sql; it must restore exactly the $_lost privileges the reverse removed"
  _RDB="${DB}_remedy"
  if createdb -T "$DB" "$_RDB" 2>"$WORK/createdb.err"; then
    psql -q -d "$_RDB" -c "alter database \"$_RDB\" set search_path to public, extensions;" >/dev/null 2>&1
    _bridge_out=$(psql -q -v ON_ERROR_STOP=1 -d "$_RDB" -f migrations/grants/GRANT-BRIDGE.sql 2>&1); _bridge_rc=$?
    dump_schema "$_RDB" "$WORK/remedied.txt" || { echo "  remedied snapshot INCOMPLETE"; dropdb "$_RDB" 2>/dev/null; exit 1; }
    dropdb "$_RDB" 2>/dev/null
    if [ "$_bridge_rc" -ne 0 ]; then
      _why=$(echo "$_bridge_out" | grep -m1 -E 'ERROR|FATAL|could not connect|server closed')
      echo "  ← FAIL: GRANT-BRIDGE.sql did not run clean (exit $_bridge_rc): ${_why:-$(echo "$_bridge_out" | head -c 160)}"
      fail=1
    fi
    diff "$WORK/reversed.txt" "$WORK/remedied.txt" > "$WORK/remedy-diff.txt"
    remedy_unexpected "$WORK/remedy-diff.txt" "$WORK/lost.txt" > "$WORK/unexpected.txt"
    _unexp=$(wc -l < "$WORK/unexpected.txt" | tr -d ' ')
    diff "$WORK/baseline.txt" "$WORK/remedied.txt" > "$WORK/remedy-vs-baseline.txt"
    overrevoked_unrestored "$WORK/remedy-vs-baseline.txt" "$WORK/overrevoked.txt" > "$WORK/still-missing.txt"
    _still=$(wc -l < "$WORK/still-missing.txt" | tr -d ' ')
    while IFS= read -r _l; do [ -n "$_l" ] && echo "      still missing after the bridge: $_l"; done < "$WORK/still-missing.txt"
    _n=0
    while IFS= read -r _l; do
      _n=$((_n+1)); [ "$_n" -le 12 ] && echo "      the bridge also changed: $_l"
    done < "$WORK/unexpected.txt"
    if [ "$_bridge_rc" -eq 0 ] && [ "$_still" -eq 0 ] && [ "$_unexp" -eq 0 ]; then
      echo "  ✓ on the copy the bridge put back exactly the $_lost privileges the reverse removed, and changed nothing else the fingerprint records"
      echo "    the real database is left as the reverse left it, so step 8 re-applies from there"
    else
      [ "$_still" -ne 0 ] && echo "  ← FAIL: $_still declared privileges the baseline held are still missing after the remedy"
      [ "$_unexp" -ne 0 ] && echo "  ← FAIL: the remedy changed $_unexp other schema lines"
      fail=1
    fi
  else
    echo "  ← FAIL: could not make a copy of the database to prove the remedy on: $(head -c 160 "$WORK/createdb.err")"
    fail=1
  fi
else
  echo "── step 6b · no declared privilege was removed from the baseline, so there is no remedy to run"
fi

echo "── step 7 · the platform's own reference rows"
now_rows=$(psql -At -d "$DB" -c "$COUNTS_SQL")
if [ "$now_rows" = "$base_rows" ]; then
  echo "  ✓ back to baseline: $now_rows"
else
  echo "  ← FAIL: the reverse did not put the platform's own rows back"
  echo "      baseline    [$base_rows]"
  echo "      after apply [$applied_rows]"
  echo "      after undo  [$now_rows]"
  fail=1
fi

# ── step 8 · and forward again ───────────────────────────────────────────────────────────────
echo "── step 8 · re-apply, because a reverse you cannot re-apply is a hole"
re=0; refail=0
while IFS= read -r f; do
  if psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f" >/dev/null 2>&1; then re=$((re+1))
  else refail=$((refail+1)); echo "  ✗ $(basename "$f")"
    psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f" 2>&1 | grep ERROR | head -1 | sed 's/^/      /'; fi
done < <(find "$MIG" -name "*_dom[0-9][0-9][0-9]_*.sql" | sort)
echo "  re-applied=$re failed=$refail"
[ "$refail" -eq 0 ] || fail=1

dump_schema "$DB" "$WORK/reapplied.txt" || { echo "  re-applied snapshot INCOMPLETE"; exit 1; }
if diff -q "$WORK/applied.txt" "$WORK/reapplied.txt" >/dev/null; then
  echo "  ✓ identical to the first apply"
else
  echo "  ← FAIL: the second apply produced a different schema from the first"
  diff "$WORK/applied.txt" "$WORK/reapplied.txt" | head -10 | sed 's/^/      /'
  fail=1
fi
fi # PERFILE

echo
if [ "$SELFTEST" -eq 1 ] && [ "$PERFILE" -eq 1 ]; then
  # Per-file self-test. Two proofs are on offer and a range may offer only one of them:
  #   a table withheld from ONE file's own reverse, which must turn THAT file's diff red and name it
  #   a declared object withheld, and another invented, on files that PASS, which must turn red
  # Whatever the range offered has to have happened, and a self-test that was itself broken, or
  # that never reached what it was meant to withhold, is a FAILED self-test and not a pass.
  if [ "$selftest_bad" -ne 0 ]; then
    echo "SELF-TEST FAILED: $selftest_bad of the self-test's own checks did not behave (named above)."
    exit 1
  fi
  if [ -n "$sabotage_file" ]; then
    if [ "$sabotage_hit" -eq 1 ]; then
      said="withholding '$sabotage_table' from $sabotage_file's own reverse made the per-file rehearsal FAIL, and named $sabotage_file"
      [ "$mutations_run" -gt 0 ] \
        && said="$said; $mutations_run declared-object mutations on the files before it went red as well"
      echo "SELF-TEST PASSED: $said."
      exit 0
    fi
    if [ "$fail" -eq 0 ]; then
      echo "SELF-TEST FAILED: the per-file rehearsal passed with a table withheld from $sabotage_file's reverse."
      echo "That means the diff is not actually comparing what it claims to compare."
    else
      echo "SELF-TEST FAILED: the walk went red before it reached $sabotage_file, so the table withheld there was never tested."
    fi
    exit 1
  fi
  if [ "$fail" -ne 0 ]; then
    echo "SELF-TEST FAILED: the walk itself went red, so there was nothing clean to withhold a declaration from."
    exit 1
  fi
  if [ "$mutations_run" -eq 0 ]; then
    echo "SELF-TEST FAILED: nothing to prove. No file in $FROM..$TO creates a table to withhold, and none declares an object to withhold."
    exit 1
  fi
  echo "SELF-TEST PASSED: withholding a declared object, and inventing one, turned the per-file rehearsal RED every time ($mutations_run mutations)."
  exit 0
fi

if [ "$SELFTEST" -eq 1 ]; then
  if [ "$fail" -ne 0 ]; then
    echo "SELF-TEST PASSED: withholding one table from the reverse made the rehearsal FAIL."
    exit 0
  fi
  echo "SELF-TEST FAILED: the rehearsal passed with a table withheld from the reverse."
  echo "That means the diff is not actually comparing what it claims to compare."
  exit 1
fi

if [ "$PERFILE" -eq 1 ]; then
  [ "$fail" -eq 0 ] \
    && echo "REHEARSAL VERDICT: PASS · files $FROM..$TO each reverse to the fingerprint immediately preceding them, and re-apply identically" \
    || echo "REHEARSAL VERDICT: FAIL"
else
  [ "$fail" -eq 0 ] \
    && echo "REHEARSAL VERDICT: PASS · the $dom apply, reverse to the baseline, and re-apply" \
    || echo "REHEARSAL VERDICT: FAIL"
fi
exit $fail
