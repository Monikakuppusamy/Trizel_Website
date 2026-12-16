#!/bin/bash
# CLEAN-ROOM VERIFICATION · the whole SVaaN stack from an empty database.
# shim -> 546 migrations (498 platform + the 48 domestic, one ordered pass) ->
# grant bridge -> makerkit test helpers -> all pgTAP -> service integration suites.
# One command, one verdict, zero accumulated state. This is the artifact for
# D-GIT day: proof that a fresh clone reproduces green.
set -u
cd "$(dirname "$0")/.."
# The script now lives INSIDE the repository it verifies, so it reads the repository by default
# rather than an export sitting in iCloud that no clone produces (rule 12: a verification script
# may only read inputs that are in the repository). TRIZEL_REPO still overrides, so the same
# script can be pointed at another checkout.
REPO="${TRIZEL_REPO:-$(cd .. && pwd)}"
MIG="$REPO/apps/web/supabase/migrations"
# The Supabase compatibility shim. It lived ONLY in /tmp until 23 Aug, when a machine restart
# cleared /tmp and took the only copy with it - so the artifact that exists to prove a fresh clone
# reproduces green could not itself be reproduced from the clone. The repo now carries it, and /tmp
# is only a cache: honoured when present so other lanes' running sessions keep working.
# cwd is already the domestic/ directory (the cd above), so the repo copy is
# addressed from here. It was written as "$(dirname "$0")/../migrations/..." which
# resolves against the ORIGINAL cwd and therefore pointed at domestic/domestic/ in a
# fresh clone: the fallback that exists to make a clone reproducible had never once
# been exercised, because every machine that ran it still had the /tmp cache. Rule 12.
SHIM=/tmp/trizmig/shim4.sql
[ -f "$SHIM" ] || SHIM="$PWD/migrations/shim/supabase-shim.sql"
[ -f "$SHIM" ] || { echo "shim not found at /tmp/trizmig/shim4.sql nor $SHIM"; exit 1; }
# The name carries the DATE as well as the time. It was %H%M%S alone until 31 Aug, so two runs that
# started at the same second on different days collided, and the second one died at createdb
# instead of running.
# Digits only, deliberately: NOTOXIC-Universe's pr-gate-runner-trizel.ts will only remove a database
# matching /^trizel_cleanroom_\d+$/, so a `_` between the date and the time would make that guard
# refuse the very databases it exists to clean up.
DB="trizel_cleanroom_$(date +%Y%m%d%H%M%S)"
fail=0

# Whether the database survives the run. Leaving it behind is right when a human is debugging one
# run and wrong for every unattended caller: engine-nerve-builder-trizel runs this gate on every
# milestone and removed nothing, so trizel-pg had accumulated 173 databases (~6.9 GB) by 31 Aug.
# Explicit env wins in both directions; otherwise keep it only when a human is watching.
#   CLEANROOM_KEEP_DB=1  keep always   ·   CLEANROOM_KEEP_DB=0  discard always
# A terminal on stdin OR stdout counts as watching, so `... | tee log` and `... > log` still keep
# it. A run under nohup has neither: pass CLEANROOM_KEEP_DB=1 if you want to inspect that one.
# An unrecognised value is refused rather than guessed - the two sides of this flag are "keep the
# evidence" and "destroy it", which is not a choice to make on a typo. This exits before createdb,
# so there is no database to leak.
case "${CLEANROOM_KEEP_DB:-}" in
  1|true|TRUE|yes|YES) keepdb=1 ;;
  0|false|FALSE|no|NO) keepdb=0 ;;
  "") if [ -t 0 ] || [ -t 1 ]; then keepdb=1; else keepdb=0; fi ;;
  *) echo "CLEANROOM_KEEP_DB='$CLEANROOM_KEEP_DB' not understood; use 1 (keep) or 0 (discard)" >&2
     exit 1 ;;
esac

# CLEANROOM_STOCK_DEFAULT_ACL, read below where it is applied: 1 on, 0 or empty off. Anything else is refused here, before createdb, the way
# CLEANROOM_KEEP_DB is, because "true" silently leaving it off would read as a run that had the defaults on. The verdict says which it was.
case "${CLEANROOM_STOCK_DEFAULT_ACL:-}" in
  1) stockacl=1 ;;
  ""|0) stockacl=0 ;;
  *) echo "CLEANROOM_STOCK_DEFAULT_ACL='$CLEANROOM_STOCK_DEFAULT_ACL' not understood; use 1 (on) or 0 (off, the default)" >&2
     exit 1 ;;
esac
if [ "$stockacl" = "1" ]; then stockacl_word=ON; else stockacl_word=OFF; fi

# ── step 0 · PRECONDITIONS, checked once, here, and the POSITION IS THE CLAIM: this runs before
# createdb, so a refusal leaks no database and no step after it has to wonder.
#
# WHY THIS STEP EXISTS. Steps 5b and 7 through 8o are vitest and the demo API, and until 9 Oct
# nothing in this script checked that a toolchain to run them existed. In a checkout without
# `node_modules` - a fresh `git worktree`, which is how the house rules say to work - each of those
# nineteen steps printed its header, produced NOTHING, and the run carried on. Measured on this host
# that day: steps 1 to 6b ran properly (569 of 574 migrations applied, 32/32 domestic pgTAP suites,
# 47/58 platform suites with 11 known red) and eighteen steps after them printed a header and not one
# line more.
#
# The run did end in FAIL, and that was the right word for the wrong reason: nothing had DECIDED to
# fail. It reached that verdict because `npx vitest` happened to exit non-zero, and that exit status
# is not a property of this repository.
#   - `npx vitest` with no local install resolves vitest from npm's _npx CACHE, downloading it when
#     the network allows, at whatever version the registry offers - 4.1.11 on 9 Oct, against the
#     ^2.1.8 this package pins. A gate whose verdict depends on a cache outside the tree is the
#     defect rule 12 exists to forbid, one level up.
#   - step 7's first invocation pipes vitest into `grep | sed`, so its `|| fail=1` tested SED's exit
#     status and could never fire. It was survivable only because step 7 then ran the same two suites
#     a SECOND time to get an honest status. Delete that duplicate as the redundancy it looks like,
#     and step 7 passes in silence.
#   - step 4 was worse and is fixed below: its status was sed's too, with no second run behind it, so
#     it could not fail the run whatever psql did.
# A gate that reports success, or reports failure by luck, for a run in which a third of its steps
# did nothing is not a gate. Three things change, and they are the same three the migration half of
# this defect needed (domestic/docs/SEC-finding-env-tolerated-security-gap.md): NAME what was
# skipped, PIN what is expected, FAIL when the set changes.
#   1. the toolchain is a precondition, refused up front with the command that fixes it;
#   2. vitest and tsx are addressed inside node_modules instead of through npx, so the version that
#      runs is the version this package pins and no cache or network can change the answer;
#   3. every suite step asserts vitest PRINTED A SUMMARY. Absence of error is not evidence of work -
#      the rule step 6 already states as "a count of passing assertions is not a pass".
echo "── step 0 · preconditions"
# `skipcount`, not `skipped`: step 2b already owns a variable called `skipped` (the security
# statements a tolerated migration never reached), and it is a multi-line STRING. The first version
# of this counter was called `skipped` and step 2b overwrote it, so the verdict's own arithmetic died
# with `integer expression expected` and the census never printed. Measured on the degraded run, not
# reasoned about afterwards.
degraded=0; skipcount=0; SKIPPED_STEPS=""; missing=""
# Addressed by path, never by `npx`: see (2) above. node_modules lives beside domestic/package.json,
# which is its OWN npm package and deliberately not a member of the root pnpm workspace
# (pnpm-workspace.yaml covers apps/*, packages/** and tooling/* only), so `npm ci` from HERE is what
# installs it and the lockfile that governs it is domestic/package-lock.json.
VITEST="$PWD/node_modules/.bin/vitest"
TSX="$PWD/node_modules/.bin/tsx"
# python3 joined this list on 9 Oct for step 3c, which is the first step to need it.
for c in psql createdb dropdb node curl awk python3; do
  command -v "$c" >/dev/null 2>&1 || missing="$missing
    command not on PATH: $c"
done
# The files later steps read. A missing one used to surface as whatever psql or vitest said about it,
# fifteen steps later, in a log nobody reads to the end.
# migrations/reverse/REVERSE.sql is here because step 3b reads its FIRST LINE for a generated count
# and reports a missing file as "the header format moved and this check went blind", which is the
# right message for the wrong cause. Named here, the cause is exact.
# scripts/check-stale-redefinition.py and the scanner it shares with generate-reverse.py are
# here because step 3c runs them: if either were absent, python3 would say so in a line that
# looks like a python problem rather than a missing-input problem, and the step's fix
# instruction would send the reader to the wrong place.
# scripts/check-evidence-assertion-counts.sh joined this list on 13 Oct for step 3d. Same reason,
# and one more that is particular to it: its absence would reach step 3d as bash's own 127 and a
# selftest line reporting nothing, which is a thin way to say "the detector this step exists to
# run is not here" about a step whose whole subject is a detector that nobody ran.
for f in "migrations/grants/GRANT-BRIDGE.sql" "scripts/rls-coverage-audit.sql" \
         "scripts/seed-demo.sql" "migrations/harness/platform-suite-fixtures.sql" \
         "packages/demo-api/server.ts" "vitest.config.ts" \
         "migrations/reverse/REVERSE.sql" \
         "scripts/check-stale-redefinition.py" "scripts/lib/migration_scan.py" \
         "scripts/check-evidence-assertion-counts.sh" \
         "scripts/check-migration-numbering.py" "scripts/custom-role-attach-race.sh" \
         "$REPO/apps/web/scripts/check-gate-census.mjs" "$REPO/apps/web/scripts/gate-census.json" \
         "scripts/portal-grant-lock-order.sh" \
         "$REPO/apps/web/supabase/tests/database/00000-makerkit-helpers.sql"; do
  [ -f "$f" ] || missing="$missing
    missing file: $f"
done
# And the directory step 3b counts, which is a directory rather than a file.
[ -d "migrations/reverse/per-file" ] || missing="$missing
    missing directory: migrations/reverse/per-file"
[ -n "$missing" ] && { echo "  ← FAIL: this checkout cannot be verified$missing"; exit 1; }
echo "  ✓ commands and repository inputs present"

# The node toolchain, proven rather than assumed. `[ -d node_modules ]` is not the check: a stale or
# half-written tree has the directory and still cannot load a config, which is exactly how 9 Oct
# looked from the inside (`Cannot find package 'vitest' imported from .../vitest.config.ts`).
# So the test is that the pinned binary RUNS and reports a version.
node_missing=""
[ -x "$VITEST" ] || node_missing="$node_missing
    not executable: node_modules/.bin/vitest"
[ -x "$TSX" ] || node_missing="$node_missing
    not executable: node_modules/.bin/tsx"
# `pg` is imported by every integration suite and by the demo API; vitest resolves it from here.
[ -d "$PWD/node_modules/pg" ] || node_missing="$node_missing
    not installed: node_modules/pg"
if [ -z "$node_missing" ]; then
  vitest_ver=$("$VITEST" --version 2>&1) || node_missing="$node_missing
    node_modules/.bin/vitest will not start: $(printf '%s' "$vitest_ver" | head -1)"
fi
if [ -z "$node_missing" ]; then
  echo "  ✓ node toolchain: $(printf '%s' "$vitest_ver" | head -1), tsx $("$TSX" --version 2>&1 | head -1 | awk '{print $2}')"
else
  # The default is REFUSAL, and that is the decision this step records. The gate's whole claim is
  # that a fresh clone reproduces green; a run that cannot execute the suites has not tested that
  # claim, and a caller who is told PASS - or told FAIL for an unrelated-looking reason - learns
  # something false either way. CLEANROOM_ALLOW_SKIP exists for the one honest use of a partial run,
  # a human iterating on steps 1 to 6b, and it CANNOT reach PASS: see the verdict at the end.
  echo "  ← the node toolchain is not installed in $PWD:$node_missing"
  echo
  echo "    Fix it with, from $PWD:"
  echo
  echo "        npm ci"
  echo
  echo "    npm, not pnpm: domestic/ is its own package with its own package-lock.json and is not a"
  echo "    member of the root pnpm workspace. (The root, for apps/web, is pnpm install - a different"
  echo "    tree for a different half of the repository.)"
  echo
  if [ "${CLEANROOM_ALLOW_SKIP:-}" = "1" ]; then
    degraded=1
    echo "  ⚠ CLEANROOM_ALLOW_SKIP=1 · continuing in DEGRADED MODE."
    echo "    Steps 5b and 7 through 8o will be SKIPPED, named individually, and counted. This run"
    echo "    CANNOT report PASS: its verdict will be INCOMPLETE and its exit status 2."
  else
    # No typed count in the sentence: rule 14. The census under CLEANROOM_ALLOW_SKIP prints the
    # number by counting, and a "nineteen" here went stale against it the first time it was read.
    echo "  ← FAIL: refusing to run. Every vitest and demo-API step would be skipped, and a verdict"
    echo "    reached without them is not a verdict about this repository."
    echo "    To run steps 1 to 6b only and accept a verdict that is explicitly NOT a pass:"
    echo "        CLEANROOM_ALLOW_SKIP=1 bash scripts/cleanroom-verify.sh"
    exit 1
  fi
fi

# A step that could not run is NAMED and COUNTED. The count is what lets the verdict distinguish
# "all steps ran and passed" from "the steps that ran, passed", which are not the same sentence and
# were the same exit status until 9 Oct.
skip_step() {
  skipcount=$((skipcount+1))
  SKIPPED_STEPS="$SKIPPED_STEPS
$1 · $2"
  echo "  ⊘ SKIPPED ($2)"
}

# Every vitest step goes through here. Three things it does, each closing a separate way a suite step
# used to report nothing and cost nothing:
#   1. output goes to a FILE, so the status inspected is vitest's own and not that of the `grep` that
#      formats it for display. This is what step 7 used to buy by running its suites twice;
#   2. a `Tests ` summary line must be PRESENT. A vitest run that printed no summary ran no tests,
#      whatever it exited with - and `grep -E "Tests .*passed"` matching nothing is precisely what
#      eighteen silent steps looked like. Positive evidence of work done, never absence of error;
#   3. a step that cannot run is recorded through skip_step rather than passing by default.
run_suite() {
  suite_label="$1"; suite_out="$2"; shift 2
  if [ "$degraded" = "1" ]; then
    skip_step "$suite_label" "no node toolchain in $PWD; see step 0"
    return
  fi
  "$VITEST" run "$@" > "$suite_out" 2>&1; suite_rc=$?
  grep -E "Tests |FAIL" "$suite_out" | sed 's/^/  /'
  if ! grep -qE "^ *Tests " "$suite_out"; then
    echo "  ← FAIL: vitest printed no \`Tests\` summary, so this step RAN NO TESTS (exit $suite_rc)."
    echo "      The first lines of $suite_out were:"
    head -6 "$suite_out" | sed 's/^/      /'
    fail=1
    return
  fi
  [ "$suite_rc" -eq 0 ] || fail=1
}

# The suites that drive the demo API over HTTP. Until 9 Oct the readiness loop below step 8 waited
# thirty seconds for /version and then carried on WITHOUT LOOKING at whether it ever answered, so a
# demo API that never booted turned into twelve consecutive suite failures, each reporting a refused
# connection and none of them saying why. One named skip is the honest report of one cause.
api_up=1
# The database suites. TRIZEL_TEST_DB is set HERE and not in run_suite, because step 5b's whole
# claim is "pure unit suites (no database)" and the integration suites read that variable to decide
# whether to run at all (`const DBNAME = process.env.TRIZEL_TEST_DB`). Setting it unconditionally in
# run_suite made step 5b start twenty database suites BEFORE step 8's seed, and ten of them failed:
# measured on the first green run, which is how the latent defect below came to light.
run_suite_db() {
  suite_db_label="$1"
  if [ "$degraded" = "1" ]; then
    skip_step "$suite_db_label" "no node toolchain in $PWD; see step 0"
    return
  fi
  TRIZEL_TEST_DB="$DB" run_suite "$@"
}

run_suite_api() {
  if [ "$api_up" != "1" ]; then
    if [ "$degraded" = "1" ]; then skip_step "$1" "no node toolchain in $PWD; see step 0"
    else skip_step "$1" "the demo API never answered /version; see step 8"; fi
    return
  fi
  run_suite_db "$@"
}

echo "═══ CLEAN-ROOM · fresh database $DB ═══"
createdb "$DB" || { echo "createdb failed"; exit 1; }
# Armed in the same breath as the createdb and BEFORE the alter database below, because a database
# created and then abandoned by an early exit is exactly the leak this trap exists to stop. It runs
# on every exit path, so the twenty-odd `exit 1`s between here and the verdict all clean up now.
cleanroom_cleanup() {
  local rc=$?
  if [ "$keepdb" = "1" ]; then
    echo
    echo "(leaving $DB in place for inspection; remove with: dropdb $DB)"
    # Written here rather than at the verdict so a run that dies at step 1 - the run whose database
    # a human most wants to open - also leaves a usable pointer.
    echo "$DB" > /tmp/cleanroom_db
  else
    if [ -n "${DEMO_PID:-}" ]; then kill "$DEMO_PID" 2>/dev/null; fi
    # The teardown fails outright while any backend is still attached, and the kill above is
    # asynchronous, so --force (PostgreSQL 13+) clears the stragglers rather than waiting on them:
    # waiting is what would turn a cleanup into a hang. The bare call is the fallback for an older
    # server; if that one loses the race it says so instead of leaking in silence.
    dropdb --force "$DB" 2>/dev/null || dropdb "$DB" 2>/dev/null \
      || echo "(could not remove $DB - do it by hand: dropdb --force $DB)"
    # Never leave the pointer aimed at a database that is gone.
    if [ "$(cat /tmp/cleanroom_db 2>/dev/null)" = "$DB" ]; then rm -f /tmp/cleanroom_db; fi
  fi
  # Step 2b's scratch file, removed on every exit path and not only the one that reaches step 2b.
  # Guarded by a test rather than by "${ENVLOG:-}" so an unset variable never becomes an argument
  # to rm at all: the trap is armed before ENVLOG exists and this script runs under set -u.
  if [ -n "${ENVLOG:-}" ]; then rm -f "$ENVLOG" "$ENVLOG.want" "$ENVLOG.got"; fi
  exit $rc
}
trap cleanroom_cleanup EXIT
# search_path parity with a real Supabase project (extensions on the path), set on
# THIS database - the bug the first clean-room caught was a shim hardcoding an old db name.
# Checked, not assumed. The script's own header records that the first clean-room failure was a shim
# hardcoding an old database name, which is to say: this exact statement silently not applying. It
# ran with no ON_ERROR_STOP and no status test until 9 Oct.
psql -q -v ON_ERROR_STOP=1 -d "$DB" -c "alter database \"$DB\" set search_path to public, extensions;" \
  || { echo "← FAIL: could not set search_path on $DB; the extensions schema would be off the path"; exit 1; }

echo "── step 1 · Supabase shim"
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$SHIM" 2>&1 | grep -viE "notice|already exists|wal_level|HINT" | head -3
[ ${PIPESTATUS[0]:-0} -eq 0 ] || { echo "  shim FAILED"; exit 1; }
# STOCK SUPABASE DEFAULT PRIVILEGES, opt in with CLEANROOM_STOCK_DEFAULT_ACL=1, set before any migration runs. A hosted Supabase
# project gives every table a role creates in `public` ALL privileges for anon, authenticated and service_role (default privileges
# for postgres and supabase_admin), and a clean room that lacks them cannot show a migration that forgot to revoke: a column-only
# UPDATE grant or a withheld DELETE then holds here and fails on a real project (20261116130000_rate_card_uploads.sql, TRZ-356,
# whose suite rate-card-uploads RU-02 to RU-04, RU-17 and RU-32 to RU-38 go red without the migration's revoke only on a build made so).
# OFF BY DEFAULT because it is not neutral: measured 17 Nov 2026 on a scratch build, with it ON 13 of the 96 step 6 and 6b suites
# that are green without it (of 104) report failing assertions (com_buyside_confidentiality, doc_access_inheritance, doc_generated_documents,
# domain_event_version, fin2_ar_and_credit_notes, fin_isolation, fin_write_gates, lr_and_events, mas_master_shipments,
# num_write_gates, plt_po_drawdown_containment, portal_projection, svc_notifications), the RLS audit counts do not move. Those
# suites assume a build without the defaults; whether they are right about a real project is Sai's call, so the default is not changed here.
# It is applied here and not in the shim because the shim may be a cached /tmp copy (see SHIM above).
if [ "$stockacl" = "1" ]; then
  psql -q -v ON_ERROR_STOP=1 -d "$DB" <<'SQL' || { echo "  ← FAIL: could not set the stock default table privileges on $DB"; exit 1; }
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
do $$
declare r text;
begin
  foreach r in array array['postgres', 'supabase_admin'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('alter default privileges for role %I in schema public grant all on tables to anon, authenticated, service_role', r);
    end if;
  end loop;
end $$;
SQL
  echo "  · stock default table privileges ON for this run (CLEANROOM_STOCK_DEFAULT_ACL=1)"
fi

# The header counts are COMPUTED, not typed: a prose line saying "44 domestic" while 46 apply is
# how a stale number gets copied into a report as if it were measured (rule 12, one level up).
sqltotal=$(find "$MIG" -name '*.sql' | wc -l | tr -d ' ')
# The platform migrations this host cannot finish, PINNED by name rather than by count.
# Until 9 Oct the only record of them was the words "5 env-only fails" in the line below and a
# count in the summary, so a sixth tolerated failure - or one of these five silently starting to
# apply - changed a number nobody diffs and the gate still said PASS. A tolerated failure is not a
# harmless one: the file stops at its first unavailable extension and EVERYTHING after that point
# never runs, including ENABLE ROW LEVEL SECURITY, CREATE POLICY, GRANT and REVOKE. That is how
# public.ai_token_usage and public.ai_provider_api_keys came to sit in every clean room with RLS
# off and no policies while their own migration enables both (closed by dom106; the finding is
# domestic/docs/SEC-finding-env-tolerated-security-gap.md).
# Three of the five are a genuine missing extension; two are CASCADES of the first, tolerated only
# because the object they cannot find is named in the same regex. Step 2b prints what each one did
# not reach, and asserts this set has not changed.
# Recalibrated 14-Oct-2026 to what step 2b MEASURES, once the mktemp defect above stopped
# blanking the actual list. Two of the five previously pinned here now apply and were dropped,
# which is what this file's own instruction says to do when a line disappears from the diff:
#   20250712001000_add_lsp_profile_encryption.sql
#   20251124204140_create_ai_token_tracking.sql
# The three that remain are one chain: one-time-tokens cannot create its extension outside the
# `postgres` database at all ("can only create extension in database postgres"), and the other
# two are its cascades - set-otp-search-path cannot find public.revoke_nonce, and
# optimize-verify-nonce-performance cannot find public.nonces. Dropping the two makes this gate
# STRICTER: it now expects them to apply and will flag it if they ever stop.
ENV_TOLERATED_EXPECTED="20250301095452_one-time-tokens.sql
20250304104340_set-otp-search-path.sql
20251024141215_optimize-verify-nonce-performance.sql"
envexp=$(printf '%s\n' "$ENV_TOLERATED_EXPECTED" | grep -c . )
# COMPUTED from the pinned list, never typed: a prose line saying "5" while six are tolerated is
# the same defect as a prose line saying "44 domestic" while 46 apply (rule 12, one level up).
echo "── step 2 · $sqltotal migrations in filename order (expect $(( sqltotal - $(find "$MIG" -name '*_dom[0-9][0-9][0-9]_*.sql' | wc -l | tr -d ' ') )) platform + $(find "$MIG" -name '*_dom[0-9][0-9][0-9]_*.sql' | wc -l | tr -d ' ') domestic, $envexp env-only fails)"
# ONE ordered pass over ONE directory, because the product has ONE migration history. Until
# 23 Aug the domestic migrations were a second step over domestic/migrations/sql/, numbered
# 000-066 in per-lane reserved ranges; they now carry Supabase timestamps
# (20260823140001_dom000_… to 20260823140044_dom066_…) that sort after every platform file, so
# the same SQL runs in the same order it always did - proven, not assumed, by
# scripts/schema-snapshot.sh run before and after the move.
# Two passes would have hidden the failure mode this lane exists to prevent: it would keep
# passing even if a domestic file were timestamped into the MIDDLE of the platform's history.
# One pass, plus step 3's assertion, is what makes the ordering claim honest.
domtotal=$(find "$MIG" -name "*_dom[0-9][0-9][0-9]_*.sql" | wc -l | tr -d ' ')
ok=0; envfail=0; realfail=0; domok=0; domfail=0
# The template needs its X's: this host's coreutils is the uutils (Rust) implementation,
# which rejects `mktemp -t prefix` with "too few X's in template" where GNU and BSD accept it.
# Without them ENVLOG was the empty string, so `: > ""` and every `>> "$ENVLOG"` failed, the
# actual env-tolerated set came back EMPTY, and the set assertion below reported CHANGED on
# every run while printing shell errors for lines 327, 346 and 383 instead of a diff.
ENVLOG="$(mktemp -t cleanroom_envfail.XXXXXX)"; : > "$ENVLOG"
while IFS= read -r f; do
  b=$(basename "$f")
  out=$(psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f" 2>&1); rc=$?
  case "$b" in
    *_dom[0-9][0-9][0-9]_*)
      # A domestic migration. Reported per file, as it always was, and NEVER env-tolerated:
      # the pg_cron/pgsodium excuse belongs to the platform's history, not to ours.
      if [ "$rc" -eq 0 ]; then echo "  ✓ $b"; domok=$((domok+1)); ok=$((ok+1))
      else echo "  ✗ $b"; echo "$out" | grep ERROR | head -1; domfail=$((domfail+1)); fail=1; fi ;;
    *)
      if [ "$rc" -eq 0 ]; then ok=$((ok+1))
      elif echo "$out" | grep -qE "pg_cron|pgsodium|revoke_nonce|public.nonces"; then
        envfail=$((envfail+1))
        # Keep the NAME and the abort line, not just a tally. psql reports the stop point as
        # "psql:<path>:<line>: ERROR: ...", which is exactly what step 2b needs to say which
        # statements were never reached.
        envline=$(echo "$out" | sed -n 's/^psql:.*:\([0-9][0-9]*\): ERROR:.*/\1/p' | head -1)
        envmsg=$(echo "$out" | sed -n 's/^psql:.*: ERROR: *//p' | head -1)
        printf '%s\t%s\t%s\n' "$b" "${envline:-?}" "${envmsg:-unknown}" >> "$ENVLOG"
      else realfail=$((realfail+1)); echo "  UNEXPECTED FAIL: $b"; echo "$out" | grep ERROR | head -1; fi ;;
  esac
done < <(find "$MIG" -name "*.sql" | sort)
echo "  applied=$ok (platform $((ok-domok)) + domestic $domok/$domtotal) env-only-fail=$envfail unexpected-fail=$realfail"
[ "$ok" -ge 537 ] || { echo "  ← FAIL: fewer than 537 migrations applied"; fail=1; }
[ "$realfail" -eq 0 ] || fail=1
[ "$domfail" -eq 0 ] || fail=1
[ "$domtotal" -ge 44 ] || { echo "  ← FAIL: only $domtotal domestic migrations on disk, expected at least 44"; fail=1; }
[ "$domok" -eq "$domtotal" ] || { echo "  ← FAIL: $domok of $domtotal domestic migrations applied"; fail=1; }

echo "── step 2b · what the env-tolerated failures did not reach"
# The gate's one honest answer to "is this database's security state the repository's security
# state". For each tolerated file: where it stopped, and which security statements sit AFTER that
# point and therefore did not run. Those statements are UNVERIFIED by this gate on this host. They
# are not reported as failures, because the extension really is absent; they are reported so that
# no reader can mistake a green run for a verified RLS surface, which is what happened between
# 24 Nov 2025 and 9 Oct 2026 for the two AI token tables.
while IFS="$(printf '\t')" read -r b ln msg; do
  [ -n "$b" ] || continue
  src="$MIG/$b"
  tot=$( [ -f "$src" ] && wc -l < "$src" | tr -d ' ' || echo 0 )
  echo "  · $b"
  echo "      stopped at line ${ln} of ${tot}: ${msg}"
  if [ -f "$src" ] && [ "${ln}" != "?" ]; then
    # Only the statements that decide who can reach what. A file may lose a hundred harmless
    # lines; losing an ENABLE ROW LEVEL SECURITY is the one that changes the security model.
    skipped=$(awk -v L="$ln" '
      NR>L && /ENABLE ROW LEVEL SECURITY|DISABLE ROW LEVEL SECURITY|FORCE ROW LEVEL SECURITY|CREATE POLICY|DROP POLICY|^ *GRANT|^ *REVOKE/ \
        { printf "        L%-5s %s\n", NR, $0 }' "$src")
    if [ -n "$skipped" ]; then
      echo "      security statements NOT applied (unverified on this host):"
      echo "$skipped"
    else
      echo "      no security statements after the stop point"
    fi
  fi
done < "$ENVLOG"
# The set, not the count. A new tolerated file, or one of the five quietly starting to apply, is a
# change to what this gate can and cannot see, and a human has to look at it either way.
envgot=$(cut -f1 "$ENVLOG" | sort)
envwant=$(printf '%s\n' "$ENV_TOLERATED_EXPECTED" | grep . | sort)
if [ "$envgot" = "$envwant" ]; then
  echo "  ✓ the env-tolerated set is the $envexp pinned files, unchanged"
else
  echo "  ✗ the env-tolerated set has CHANGED"
  echo "$envwant" > "$ENVLOG.want"; echo "$envgot" > "$ENVLOG.got"
  diff "$ENVLOG.want" "$ENVLOG.got" | sed 's/^/      /'
  echo "      < expected, > actual. A new line means a migration started failing for want of an"
  echo "      extension: read step 2b above for what it stopped reaching before you pin it here."
  echo "      A removed line means one now applies: drop it from ENV_TOLERATED_EXPECTED."
  rm -f "$ENVLOG.want" "$ENVLOG.got"
  fail=1
fi
rm -f "$ENVLOG"

echo "── step 3 · apply-order assertion: the domestic block is contiguous and last"
# The property the whole integration rests on, checked rather than remembered. A migration may
# only reference columns created by a file that applies BEFORE it (SESSIONS.md rule 9, learned by
# a lane whose migration worked on its own database and failed from empty). Every domestic file
# must therefore still sort after every platform file. `uniq` collapses runs, so the shape of the
# sorted sequence must be exactly one run of platform files followed by one run of domestic ones.
shape=$(find "$MIG" -name "*.sql" -exec basename {} \; | sort \
        | awk '/_dom[0-9][0-9][0-9]_/ {print "D"; next} {print "P"}' | uniq | tr -d '\n')
if [ "$shape" = "PD" ]; then
  echo "  ✓ $((ok-domok+envfail+realfail)) platform files, then $domtotal domestic, no interleaving"
else
  echo "  ✗ migration order is interleaved (sequence shape '$shape', expected 'PD')"
  echo "    a file timestamped into the middle of the block will apply before something it needs;"
  echo "    re-run scripts/schema-snapshot.sh before and after whatever introduced it."
  fail=1
fi

echo "── step 3b · reverse coverage: one per-file reverse per domestic migration, and a current REVERSE.sql"
# Counted, not trusted, because this is exactly how it broke. dom098 landed on 23 Aug without a
# reverse and nothing noticed for seven weeks: 74 domestic migrations on disk, 73 files in
# migrations/reverse/per-file/, and REVERSE.sql still introducing itself as "the down path for the
# 73 domestic migrations". scripts/generate-reverse.py writes one reverse for EVERY domestic
# migration - including the no-op ones, which is precisely what makes a missing file unambiguous
# rather than a judgement call - and clears the stale ones first, so a gap here can only mean
# nobody re-ran it after adding a migration. AT-DECC-023.
#
# The failure being guarded is silent by construction, which is why it needs a gate and not a
# habit. A down path that never learned about a migration still runs and still reports success; it
# just stops undoing everything. apply-reverse-rehearsal.sh cannot catch it either: with no
# per-file reverse there is nothing for --from/--to to run, and the combined REVERSE.sql is stale
# by that same migration, so both fingerprints agree with each other and the diff comes back green.
#
# Both sides are COUNTED FROM DISK and compared for equality. A floor (`-ge 73`) would have passed
# on the very day dom098 went missing, which is the lesson the platform count in
# apply-reverse-rehearsal.sh already wrote down: a floor that does not move with the directory has
# stopped being a floor.
PERFILE_DIR="migrations/reverse/per-file"
REVERSE_SQL="migrations/reverse/REVERSE.sql"
dom_disk=$(find "$MIG" -name '*_dom[0-9][0-9][0-9]_*.sql' | wc -l | tr -d ' ')
rev_disk=$(find "$PERFILE_DIR" -name '*.reverse.sql' 2>/dev/null | wc -l | tr -d ' ')
rev_missing=0
while IFS= read -r f; do
  stem="$(basename "$f" .sql)"
  [ -f "$PERFILE_DIR/$stem.reverse.sql" ] \
    || { echo "  ✗ no per-file reverse for $stem"; rev_missing=$((rev_missing+1)); }
done < <(find "$MIG" -name '*_dom[0-9][0-9][0-9]_*.sql' | sort)
# The other direction too: a reverse that outlived a renamed or deleted migration would keep the
# two counts equal while naming an object nothing creates any more.
rev_orphan=0
while IFS= read -r r; do
  stem="$(basename "$r" .reverse.sql)"
  [ -f "$MIG/$stem.sql" ] \
    || { echo "  ✗ per-file reverse with no migration: $stem.reverse.sql"; rev_orphan=$((rev_orphan+1)); }
done < <(find "$PERFILE_DIR" -name '*.reverse.sql' 2>/dev/null | sort)
# And the combined file, which the generator stamps with the count it was built from. This is the
# cheapest possible staleness check on the artifact itself rather than on the process around it.
rev_hdr=$(sed -n '1s/.*down path for the \([0-9]\{1,\}\) domestic migrations.*/\1/p' "$REVERSE_SQL" 2>/dev/null)
if [ "$rev_missing" -eq 0 ] && [ "$rev_orphan" -eq 0 ] \
   && [ "$rev_disk" -eq "$dom_disk" ] && [ "$rev_hdr" = "$dom_disk" ]; then
  echo "  ✓ $dom_disk domestic migrations, $rev_disk per-file reverses, REVERSE.sql current at $rev_hdr"
else
  [ "$rev_disk" -eq "$dom_disk" ] \
    || echo "  ← FAIL: $dom_disk domestic migrations on disk, $rev_disk per-file reverses"
  if [ -z "$rev_hdr" ]; then
    echo "  ← FAIL: no migration count in $REVERSE_SQL's first line; that line is generated, so the header format moved and this check went blind"
  elif [ "$rev_hdr" != "$dom_disk" ]; then
    echo "  ← FAIL: $REVERSE_SQL is the down path for $rev_hdr domestic migrations, $dom_disk are on disk"
  fi
  echo "    fix: python3 scripts/generate-reverse.py, then prove it with bash scripts/apply-reverse-rehearsal.sh"
  fail=1
fi

echo "── step 3c · stale re-definition: no migration re-defines a view or function from an older body, and none leaves one function name ambiguously overloaded"
# The defect this closes was found on PR #15 on 9 Oct and is INVISIBLE to every other check here.
# dom042 creates public.rpt_gross_profit_report, dom098 appends four period columns to it, and
# #15 - renumbered past dom108 and therefore applying after dom098 - re-defines the same view
# from a body derived from dom042's, two columns of its own appended and dom098's four missing.
# Postgres refuses with "cannot drop columns from view". Nothing textually conflicts, so the
# rebase is clean and GitHub reports MERGEABLE right up to the moment something applies the set
# in order.
#
# Step 2 above WOULD catch that one, and did. The reason this step exists anyway is the other
# half of the same hazard, which step 2 cannot catch at all: a FUNCTION re-defined with an older
# body applies cleanly. The signature is unchanged, postgres replaces it without complaint, and
# the behaviour silently reverts. No apply, no schema fingerprint and no reverse rehearsal can
# see it, because nothing is wrong with the schema - only with which version of the body is in
# it. It has happened twice in the platform's own history already. That half is checked by
# reading, which is also why this is the cheapest step in the file and the only one that could
# have run before the PR was opened.
#
# A THIRD defect was added to this step on 12 Oct, and neither half above covers it. A migration
# that adds a trailing DEFAULTED parameter with `create or replace function f(a, b, c default x)`
# does not re-define f(a, b) at all: postgres identifies a function by its argument types, so it
# creates a SECOND overload beside the old one and every call with the old argument count then
# fails with `function f(...) is not unique`. The staleness checks cannot see it by construction,
# since the new signature starts its own one-definition chain and a one-definition chain is what
# they have nothing to say about. Step 2's apply cannot see it either: both functions create
# perfectly well, and nothing breaks until something CALLS one. It has happened three times in
# platform history, each time found later and closed by a fix migration, one of them named
# fix_create_lsp_account_overload. dom112 is the first migration here to handle it correctly, by
# dropping the eight-argument signature before creating the nine-argument one.
#
# Run it on its own at authoring or renumbering time, where it costs a second and no database:
#   python3 scripts/check-stale-redefinition.py
#
# --selftest first, and its status is tested separately, because a detector whose RED branch is
# never exercised is a detector that has quietly stopped detecting. That is not a hypothetical
# in this file: nineteen suite steps printed a header and asserted nothing, and step 4's status
# was sed's. The selftest drives nineteen synthetic cases, nine of which MUST come back red.
selftest_out=$(python3 scripts/check-stale-redefinition.py --selftest 2>&1); selftest_rc=$?
if [ "$selftest_rc" -eq 0 ]; then
  echo "  ✓ detector selftest: $(printf '%s\n' "$selftest_out" | sed -n 's/.*selftest: \(.*\)/\1/p')"
else
  echo "  ← FAIL: the stale-re-definition detector's own selftest did not pass, so its verdict below means nothing"
  printf '%s\n' "$selftest_out" | sed 's/^/    /'
  fail=1
fi
# The status captured BEFORE anything is piped: `python3 ... | sed` reports sed's status, which is
# always 0, and this step would then pass whatever the gate said.
stale_out=$(python3 scripts/check-stale-redefinition.py 2>&1); stale_rc=$?
printf '%s\n' "$stale_out" | sed 's/^/  /'
if [ "$stale_rc" -ne 0 ]; then
  echo "  ← FAIL: a domestic migration re-defines a view or function from a stale body (see above)"
  fail=1
fi

echo "── step 3d · evidence assertion counts: every count an evidence README states is its suite's own plan(N)"
# THIS STEP IS ITSELF THE FINDING, and it is this file catching its own verification again rather
# than the stack - the family docs/CLEANROOM.md keeps a list of.
#
# scripts/check-evidence-assertion-counts.sh has been in this repository since 24 Aug and was run
# by NOTHING. Measured on 13 Oct, not assumed: `grep -rn check-evidence-assertion-counts` over the
# entire tree matched ONE line, its own usage comment. Not this gate, not CI, not a hook.
#
# What makes it worth a step rather than a note is the commit that created it. fd4076e corrected
# the portal evidence README from 76 to its suite's plan(105), added this script in the same
# change, and said of it: "so this can't drift silently again." It then drifted silently again.
# PR #41 raised mas_master_shipments.test.sql from plan(61) to plan(62) on 9 Oct and left the
# README that names the number reading 61, and the detector written to catch precisely that sat
# unrun for four days with the answer already in it. The README was corrected in the same change
# as this step, because fixing the number without wiring the detector in leaves the next stale
# number exactly as invisible as this one was.
#
# That is the shape of step 4b's own history (scripts/rls-coverage-audit.sql, in the tree since
# 22 Aug, run by nothing until 9 Oct) and of MISSING_GRANT inside it (reported by the audit and
# asserted by nothing until 9 Oct). A detector nobody runs is not a control; a detector written
# as the fix for a drift is not the fix until something runs it.
#
# Cheapest step in this file after 3c: no database, no node, one awk pass over
# docs/evidence/*/README.md. Run it on its own whenever an evidence README or a plan() moves:
#   bash scripts/check-evidence-assertion-counts.sh
#
# This step is no longer its only caller: .github/workflows/evidence-counts.yml runs the same two
# invocations on every pull request, whatever its base. That matters because this gate is not in
# CI - it needs a Postgres - so before that workflow the detector's only automated caller was a
# script a human runs by hand, which is most of the way back to having none.
#
# POSITIVE EVIDENCE OF WORK, which the standing rule in docs/GATE-finding-silently-skipped-steps.md
# requires of every step here: the detector prints the NUMBER of counts it compared, and comparing
# fewer of them than last time is a failure rather than a pass. It reaches four counts across
# SEVENTEEN evidence directories, of which nine name a suite at all, and its floor is the measured
# four rather than one: reword the one sentence in a README that carries a count and ONE count
# stops being read, which a zero-check would have printed PASS over. That is the same "absence of
# error is not evidence of work" defect in its quietest form, and the floor is the mirror of this
# step's own RLS ceilings - a ceiling may only ever be lowered, so a floor may only ever be raised.
#
# --selftest first, and its status tested separately, for exactly the reason step 3c gives: a
# detector whose RED branch is never exercised is a detector that has quietly stopped detecting.
# Twenty-four synthetic cases, twelve of them RED, because a deliberately stale README failing and
# a correct one passing are two claims and neither is worth anything without the other (rule 12).
# Two of the twelve are the floor's own: one correct count against a floor of two is RED, and the
# same tree against a floor of one is GREEN.
evcount_selftest=$(bash scripts/check-evidence-assertion-counts.sh --selftest 2>&1); evcount_selftest_rc=$?
if [ "$evcount_selftest_rc" -eq 0 ]; then
  echo "  ✓ detector selftest: $(printf '%s\n' "$evcount_selftest" | sed -n 's/.*selftest: \(.*\)/\1/p')"
else
  echo "  ← FAIL: the evidence-count detector's own selftest did not pass, so its verdict below means nothing"
  printf '%s\n' "$evcount_selftest" | sed 's/^/    /'
  fail=1
fi
# The status captured BEFORE anything is piped. Not a hypothetical and not reasoned about: measured
# on this host against this very script, `bash scripts/check-evidence-assertion-counts.sh | tail -6;
# echo $?` printed 0 while the script itself exited 1. Step 4 immediately below carried that defect
# until 9 Oct and could not fail the run whatever psql did, so writing this step with a pipe would
# have reproduced the file's own worst bug inside the step that exists to close its twin.
evcount_out=$(bash scripts/check-evidence-assertion-counts.sh 2>&1); evcount_rc=$?
printf '%s\n' "$evcount_out" | sed 's/^/  /'
if [ "$evcount_rc" -ne 0 ]; then
  echo "  ← FAIL: an evidence README states an assertion count that its suite does not declare (above)."
  echo "      The suite's \`select plan(N);\` is the authority and the prose is not, so correct the"
  echo "      README to the suite - never the plan to the README - and re-run on its own until it"
  echo "      exits 0:  bash scripts/check-evidence-assertion-counts.sh"
  fail=1
fi

echo "── step 3d2 · column-only UPDATE grants: the same file withdraws table-level UPDATE from authenticated (TRZ-356)"
# Static, no database. A hosted Supabase project hands authenticated ALL on every new public table by default, so a migration that grants
# UPDATE on named columns and never revokes leaves table-level UPDATE in place there while this clean room (built without the defaults
# unless CLEANROOM_STOCK_DEFAULT_ACL=1) shows it closed. scripts/check-column-grant-revoke.py reads every migration for the pair.
# Selftest first, status tested separately, as step 3e says why. A missing script fails here as a python error, which is the right outcome.
colgrant_selftest=$(python3 scripts/check-column-grant-revoke.py --selftest 2>&1); colgrant_selftest_rc=$?
if [ "$colgrant_selftest_rc" -eq 0 ]; then
  echo "  ✓ detector selftest: $(printf '%s\n' "$colgrant_selftest" | sed -n 's/.*selftest: \(.*\)/\1/p')"
else
  echo "  ← FAIL: the column-grant detector's own selftest did not pass, so its verdict below means nothing"
  printf '%s\n' "$colgrant_selftest" | sed 's/^/    /'
  fail=1
fi
colgrant_out=$(python3 scripts/check-column-grant-revoke.py --migrations "$MIG" 2>&1); colgrant_rc=$?
printf '%s\n' "$colgrant_out" | sed 's/^/  /'
[ "$colgrant_rc" -eq 0 ] || { echo "  ← FAIL: a migration grants UPDATE on columns only and does not revoke table-level UPDATE from authenticated first (above)"; fail=1; }

echo "── step 3e · migration numbering: no two migrations share a dom### or a timestamp"
# THIS STEP IS ITSELF A NEAR-MISS OF THIS GATE, caught by a human reading `ls` rather than by
# anything here. PR #69 sat open carrying 20260823200008_dom116_revoke_unreferenced_platform_writes
# .sql while PR #73 merged 20260823200008_dom116_name_the_ticket_reader_grantee.sql. Same timestamp,
# same dom number, different slug.
#
# GIT REPORTS NO CONFLICT on that, which is what makes it worth a step. The filenames differ, so
# the two are unrelated additions as far as the merge is concerned: both land cleanly and the tree
# carries two dom116 migrations. Nothing in this file would have objected. Step 3 reads every
# filename and asserts the SHAPE of the sequence - one run of platform, then one run of domestic -
# which says nothing about a number appearing twice inside the domestic run. Step 2 applies them in
# filename order and both apply. generate-reverse.py writes one reverse per FILE and produces two.
#
# WHY IT MATTERS THOUGH BOTH FILES APPLY: the dom### is the handle every log line, every migration
# header ("dom114 closed the other three") and every finding doc uses, and a migration cannot be
# renamed once it has been applied anywhere. Two files answering to one number make all of those
# references permanently ambiguous. A duplicate TIMESTAMP is the same hazard one step earlier: the
# apply order is then decided alphabetically by the rest of the filename, which is nobody's
# decision, and if either file depends on the other it is a coin flip.
#
# Cheapest step in this file: no database, no node, one pass over the migration filenames. It
# asserts uniqueness and NOT monotonicity - a later timestamp carrying a lower dom number is
# correct here, because the number is a lane range and not a sequence, and there are three such
# places in the real set. The script's header carries the measurement; an assertion on it would
# have been red on arrival on three files nobody may renumber.
#
# --selftest first and its status tested separately, for the reason step 3c gives: a detector whose
# RED branch is never exercised is a detector that has quietly stopped detecting. Nine synthetic
# cases, four of them RED, and the first RED one is the real collision in the shape it arrived in.
mignum_selftest=$(python3 scripts/check-migration-numbering.py --selftest 2>&1); mignum_selftest_rc=$?
if [ "$mignum_selftest_rc" -eq 0 ]; then
  echo "  ✓ detector selftest: $(printf '%s\n' "$mignum_selftest" | sed -n 's/.*selftest: \(.*\)/\1/p')"
else
  echo "  ← FAIL: the migration-numbering detector's own selftest did not pass, so its verdict below means nothing"
  printf '%s\n' "$mignum_selftest" | sed 's/^/    /'
  fail=1
fi
# The status captured BEFORE anything is piped, which is the defect step 4 below carried until
# 9 Oct: a pipeline reports its LAST command's status, so `... | sed` would make this step unable
# to fail the run whatever the detector said.
mignum_out=$(python3 scripts/check-migration-numbering.py 2>&1); mignum_rc=$?
printf '%s\n' "$mignum_out" | sed 's/^/  /'
if [ "$mignum_rc" -ne 0 ]; then
  echo "  ← FAIL: two migrations share a dom number or a timestamp (above). Renumber the one that"
  echo "      has NOT been applied anywhere, regenerate its per-file reverse with"
  echo "      scripts/generate-reverse.py, and grep the tree for references to the old number."
  fail=1
fi

echo "── step 3f · gate census: every apps/web route and server action names its gate (TRZ-357)"
# ADR-018 Amendment 1 section 5(a): a route or action without a declared access rule fails the build.
# apps/web/scripts/check-gate-census.mjs finds every exported route method and every export of a
# 'use server' file, and requires each to be declared in apps/web/scripts/gate-census.json with a
# gate its code bears out (permission, super-admin, secret, token, sql, internal, public), or listed
# as a gap with the task that owns it. It reads source text only: no database, node built-ins only,
# so it needs no toolchain beyond node itself and runs in degraded mode too. Its own tests are
# apps/web/scripts/__tests__/check-gate-census.test.ts; it also runs before every push
# (.githooks/pre-push). Status captured before anything is piped, as step 3e says why.
if ! command -v node >/dev/null 2>&1; then
  skip_step "step 3f · gate census" "node is not on PATH"
else
  gates_out=$(node "$REPO/apps/web/scripts/check-gate-census.mjs" 2>&1); gates_rc=$?
  printf '%s\n' "$gates_out" | sed 's/^/  /'
  if [ "$gates_rc" -ne 0 ]; then
    echo "  ← FAIL: a route or action declares no gate, or declares one its code does not show (above)."
    echo "      Declare it in apps/web/scripts/gate-census.json; --suggest prints what its code supports."
    fail=1
  fi
fi

echo "── step 4 · grant bridge"
# THE EXIT STATUS HERE WAS SED'S UNTIL 9 OCT, which is to say step 4 could not fail the run whatever
# psql did: a pipeline reports its LAST command's status, and `grep | sed` always succeeds. Measured
# rather than reasoned - point the old line at a database that does not exist and the pipeline still
# returns 0, printing nothing. A bridge that aborted would have granted nothing, printed nothing and
# been followed by a PASS, and the one downstream check that reads its work, step 4b's MISSING_GRANT,
# was reported by the audit and asserted by NOTHING (closed below). This is the same defect as the
# nineteen silent suite steps, in the one step that had no second run behind it to catch it.
# Both halves are checked now: psql's own status, AND the notice that proves the bridge did work.
bridgeout=$(psql -q -v ON_ERROR_STOP=1 -d "$DB" -f migrations/grants/GRANT-BRIDGE.sql 2>&1); bridge_rc=$?
echo "$bridgeout" | grep -i "GRANT BRIDGE" | sed 's/^/  /'
if [ "$bridge_rc" -ne 0 ]; then
  echo "  ← FAIL: the grant bridge exited $bridge_rc"
  echo "$bridgeout" | grep -i "ERROR" | head -3 | sed 's/^/      /'
  fail=1
elif ! echo "$bridgeout" | grep -qi "GRANT BRIDGE"; then
  echo "  ← FAIL: the bridge printed no 'GRANT BRIDGE' notice, so it granted nothing. Every pgTAP"
  echo "      suite below runs under \`set role authenticated\` and would fail on permission denied."
  fail=1
fi

echo "── step 4b · RLS coverage audit"
# scripts/rls-coverage-audit.sql has been in this repository since 22 Aug and was run by NOTHING:
# not this gate, not CI, referenced only by two prose findings. It reports exactly the defect the
# AI token tables had - RLS_DISABLED on a table carrying account_id - and would have caught it on
# the day it was written. A detector nobody runs is not a control. It runs here, after the grant
# bridge, because its MISSING_GRANT check reads the grants the bridge supplies.
#
# RLS_DISABLED is asserted at ZERO and nothing else is. The other three are the platform's
# inherited debt (Malvin's 498 migrations, see ADR-007 and SEC-finding-missing-grants.md); pinning
# them as CEILINGS makes them a ratchet that cannot grow, without pretending today's clean room is
# clean. Lower a ceiling whenever work lowers the number; never raise one to make a run pass.
#
# MISSING_GRANT was REPORTED by the audit and asserted by nothing until 9 Oct. It is the one check
# here that reads step 4's work, so leaving it unpinned meant the gate ran a detector for a broken
# grant bridge and then ignored the answer - the "a detector nobody runs is not a control" defect,
# in the version where the detector runs and nobody reads it. Pinned as a ceiling like the other
# inherited three.
# 83 stays 83. dom144 dropped the INSERT policies of spend_drawdown_ledger on purpose (only two definer functions write it), and
# dom144 sorts before dom150, whose containment policies are generated only for a command that has a permissive policy. On a FRESH
# build the ledger therefore has no INSERT policy at all and the audit read 84; on a database that had dom150 first (a live one) the
# restrictive INSERT policy dom150 had already generated stays, and it read 83. The 84th finding is not hidden by raising this number:
# the audit carries a documented exemption for exactly (spend_drawdown_ledger, INSERT), valid only while authenticated holds no INSERT
# privilege on it (documented_policy_exemptions in scripts/rls-coverage-audit.sql), so both builds read 83.
# The same file carries a second exemption, (rate_card_uploads, DELETE): 20261116130000_rate_card_uploads.sql (TRZ-356) grants
# authenticated no DELETE and writes no DELETE policy, valid only while authenticated holds no DELETE on the table (tested with
# has_table_privilege, because has_any_column_privilege does not accept DELETE). The self-check in step 4b lifts both exemptions.
# Still 83 with dom182 (TRZ-319): trz_portal_grants has an account_id and only a SELECT policy, because authenticated holds SELECT
# only, so it carries three documented exemptions (INSERT, UPDATE, DELETE) of the same kind, each proven to lapse in step 4b.
RLS_CEIL_MISSING_POLICY=83
# 249 until 13 Oct, and 249 was two different things added together: 191 PERMISSIVE policies that really
# do not follow the tenant-isolation template (the inherited debt this ratchet exists for) and 58
# RESTRICTIVE ones (49 of them the permission gates dom064, dom075, dom084, dom085 and dom093 added), which
# are not isolation policies at all: a restrictive policy can only take access away. Counting them meant
# the next permission gate to land, dom113's ten, took the number to 259 and the choice was to raise a
# ceiling this rule forbids raising or to fix the detector. The audit now judges PERMISSIVE policies only,
# the ceiling is the permissive count, 191, and it is 191 on the tree before dom113 and 191 on the tree
# after it, which is the measurement that dom113 adds no permissive mismatch. Proven both ways: a new
# permissive `using (true)` policy takes this to 192 and fails, a new restrictive one does not move it.
RLS_CEIL_POLICY_PATTERN_MISMATCH=191
RLS_CEIL_MISSING_ACCOUNT_ID_INDEX=12
# Pinned at 1 from 9 Oct to 13 Oct 2026, and the one finding was a FALSE POSITIVE: check e keyed on a
# TABLE-level SELECT to `authenticated`, and column-level grants do not appear in role_table_grants -
# the fact that made the grant bridge load-bearing in the first place, see
# SEC-finding-env-tolerated-security-gap.md - so a table that dom106 deliberately made readable
# column by column (ai_provider_api_keys) was reported as if it were readable not at all.
# dom113 makes a SECOND table that way on purpose: public.field_personas keeps SELECT on seven
# columns and loses the three that are credentials. That would have taken this to 2. The answer to a
# second false positive is not to raise the ceiling (the rule above forbids it): the audit now reads
# role_column_grants as the bridge already does, a column-level SELECT counts as a grant, and the
# ceiling LOWERS to 0, the direction the rule allows. Proven both ways: 0 findings on the migrated
# clean room, and a scratch table with RLS, a policy and no grant of either kind is still reported.
RLS_CEIL_MISSING_GRANT=0
# ── check f · UNGATED_DEFINER, added 13 Oct 2026 ──────────────────────────────────────────────
# A SECURITY DEFINER function `authenticated` may execute that never consults the caller. Every
# table it reads it reads as its owner, so RLS is satisfied on all of them and checks a..e stay
# green while it hands any signed-in session another tenant's rows. FOUR live holes of this exact
# shape had been found BY HAND before this check existed - dom113 found trz_fleet_identity_drift
# by accident while closing a different hole, and dom114 then found three more (trz_persona_role_
# drift, trz_config_actor, trz_customer_dependents) by reading all 125 domestic function bodies
# one at a time. dom114's own header asks for this census by name and says why it is not in that
# file: "It does not add the CENSUS that would have found these three without a person reading 125
# function bodies."
#
# SEVEN WAS THE HONEST FIRST MEASUREMENT, AND IT IS NOW ZERO. The census found seven on the tree
# it was built on, and the seven are closed by two migrations that landed the same day:
#   dom114 (#64)  trz_persona_role_drift, trz_config_actor, trz_customer_dependents - found BY HAND
#                 by reading all 125 domestic function bodies, one at a time, which is the labour
#                 this check exists to replace
#   dom115 (#66)  promote_customer_gst_identity, trz_driver_history, trz_vehicle_history,
#                 trz_notification_settings_owner - found by THIS CHECK, on its first run, and
#                 nobody had looked at any of the four. The first of them is the only one of the
#                 seven that WRITES: VOLATILE, its one argument defaulting to NULL, and an upsert
#                 that is `on conflict do UPDATE`, so any signed-in session overwrote every other
#                 tenant's stored GSTIN, PAN and billing address, the values a tax invoice prints.
#
# SO THIS IS AN ASSERTION AT ZERO, NOT A CEILING OVER DEBT, and it is the second of the six checks
# here to reach that (RLS_DISABLED is the other). The number went 7 -> 3 -> 0 over three merges and
# every step was measured by this check on the tree in front of it, never computed by subtraction.
# It may never be raised: an eighth ungated definer function fails the run and is named in the log,
# which is the whole reason the census was built as a gate rather than read a third time by hand.
# docs/SEC-finding-ungated-definer-functions.md is the record of the four, the founder's ruling to
# gate all of them, and the one thing gating the fourth cost - dom065's write path read it BEFORE
# checking any permission, to decide WHICH permission applied, so it had to be re-defined too.
#
# DO NOT TRY TO MEASURE THIS CHECK OFF A KEPT CLEAN-ROOM DATABASE. It gives a confident wrong
# answer in both directions, and both were reached for before anybody did it properly. Step 4b runs
# BEFORE step 5, which creates the pgTAP, basejump and makerkit helpers and re-applies the grant
# bridge, so the database left behind at the end of a run is NOT the database this check read.
# Measured 13 Oct 2026 on the kept database from the 6a8a6e1 run, which step 4b had scored 4 and 0:
#   the same audit, same dom_funcs      UNGATED_DEFINER 9, DEFINER_CENSUS_UNMEASURABLE 44
#   the same audit, no -v dom_funcs     UNGATED_DEFINER 0, because the domestic set is then empty
# Those two figures were taken while step 5 still held a blanket `grant execute on all functions in
# schema public`, which this change removed; the hazard is unchanged but the inflation is smaller
# now, so re-measure rather than quoting these. The second reading is the dangerous one either way:
# it is the shape of a green answer. This check's count is only true where it is printed, which is
# inside a run, at this step, with the variable supplied. To re-measure it, run the clean room.
RLS_CEIL_UNGATED_DEFINER=0
# Pinned at ZERO, and they are assertions about whether the number above can be BELIEVED rather
# than about the product.
#
# UNMEASURABLE fires on any of the three ways check f's count can be a lie. (1) No provenance: a
# database cannot say which migration created a function, so the domestic/platform split arrives
# as a psql variable, and an absent one would scope the failing set to the empty set and report 0
# for ever - the one output a gate must never produce. (2) The harness has already run: step 5
# creates pgtap and basejump-supabase_test_helpers and re-applies the grant bridge, after which
# the public-schema grants are the harness's rather than the product's and the census is
# meaningless. Step 4b runs BEFORE step 5, so the grants here are the real ones. The tripwire has
# TWO legs: the presence of those two extensions, which no migration creates, and a direct anon=
# entry on a domestic definer function, which none of the 110 `grant execute on function`
# statements in the domestic migrations issues. The second leg used to be the only one and used to
# be sufficient, because the blanket `grant execute on all functions in schema public to
# authenticated, anon, service_role` was the only thing that could leave an anon= entry; THIS
# CHANGE DELETED THAT STATEMENT, which would have left a tripwire that cannot fire still reporting
# 0, so the first leg was added in the same change. (3) No `authenticated` role at all: the NAME form of
# has_function_privilege raises on one that does not exist, which would abort the audit FILE and
# take checks a..e down with it, so check f resolves the role to an oid once and reports its
# absence rather than reading the resulting empty census as clean.
RLS_CEIL_DEFINER_CENSUS_UNMEASURABLE=0
# UNREADABLE_NAME is the same shape as check-stale-redefinition.py's unreadable findings: check f
# interpolates a callee's name into a regex to trace calls to it, so a name carrying regex
# metacharacters would make the call graph silently wrong in the direction that INVENTS a finding.
# 0 of 468 today. Reported rather than assumed, because a scanner that guesses is a gate that is
# quietly wrong.
RLS_CEIL_DEFINER_CENSUS_UNREADABLE_NAME=0
# The platform half. A ratchet, not a target: the fix is not ours to make, a gate that went RED on
# Malvin's immutable migrations would be noise nobody can act on, but the platform layer is not
# frozen and an increment should not be silent.
#
# THIS NUMBER WENT UP, FROM THE 84 AN EARLIER DRAFT OF THIS LINE CARRIED, AND THAT IS THE HARNESS
# GETTING HONEST RATHER THAN NEW HOLES APPEARING. It is worth spelling out because "a ceiling may
# only ever be lowered" is the rule three other ceilings in this block are governed by.
#
# Until PR #73, step 5 held a blanket `grant execute on all functions in schema public to
# authenticated, anon, service_role`, and step 5 runs AFTER step 4b. So at the moment the census
# measured, a platform function whose own migration never granted EXECUTE was not executable by
# `authenticated` and did not count - even though production holds that grant, applied out of band,
# which is the entire premise of migrations/grants/GRANT-BRIDGE.sql. #73 moved the function grants
# into the bridge, at step 4, BEFORE the census. The census now measures the grants a real
# deployment has, and there are more of them. 95 on this harness before dom117, 92 after.
#
# SO THIS IS NOT A RAISED CEILING, IT IS A FIRST PINNING AGAINST A DIFFERENT MEASUREMENT. The
# platform half has never carried a ceiling on domestic/phase-1a: #73 merged first and the 84 and
# 81 were only ever measured on a harness that no longer exists. Pinning 81 here would fail on
# arrival, and pinning it by subtracting from a number taken under the old step 5 would be arithmetic
# dressed as measurement.
#
# 95 -> 92 -> 91 IS dom117 AND dom118, and that IS progress: four SECURITY DEFINER writes that
# asked nothing lost EXECUTE from `authenticated`, with no body touched. Each step measured both
# ways on 13 Oct by applying the migration's own prescribed rollback to a copy.
#
# dom118's is the one worth reading, because it overturns a claim this lane published twice.
# dom117 left create_partner_notification open and said why: "it carries one SQL reference, so
# revoking it is a behaviour change that needs the caller read first." The caller was then read and
# the conclusion was WRONG. That caller is notify_partner_on_rate_card_change, an AFTER UPDATE
# trigger on public.rate_cards which is ITSELF SECURITY DEFINER and owned by the same role - so the
# privilege check on its nested call is made against the OWNER, and revoking `authenticated` closes
# the direct call while leaving the trigger untouched. Measured on the real function as a real
# signed-in session: the direct call answers `permission denied for function`, and the identical
# call through a definer caller owned by that role succeeds and writes its row.
#
# dom118 ALSO had to grant service_role, and THIS CHECK is what found that out. Its first draft did
# not, on the strength of an ACL read from a database where the bridge had already granted
# service_role itself - so the revoke left an owner-only ACL, the bridge repaired it at step 4, and
# this check reported 92 against a ceiling of 91 with the new suite at ok=5/7. An ACL read AFTER the
# bridge says what the bridge produced, not what the migration decided.
#
# THE TRIAGE IN THE FINDING DOC COVERS 84 OF THESE, NOT 92. It was taken under the old harness, so
# roughly eleven functions now in the census have not been read by anyone: they are the ones whose
# migrations never granted EXECUTE and which the bridge now grants. Named here rather than left for
# somebody to discover, because an unexamined member of a pinned set is exactly what this ceiling is
# meant to make visible.
# 91 -> 80 IS THE GRANT BRIDGE, NOT A FIX TO ANY FUNCTION. Eleven of the functions this check was
# counting were in it only because migrations/grants/GRANT-BRIDGE.sql granted them: its function
# half granted `authenticated` EXECUTE on thirty functions whose ACL named no grantee but the
# owner, on the premise that production holds that grant out of band. Measured 13 Oct by recording
# what it would grant instead of granting it and then running the harness: the suites needed THREE,
# all three ours and all three SECURITY INVOKER, and they are granted by dom119 where this lane's
# other 124 function grants live. Not one of the twenty-seven platform functions was needed, and
# two of them were cron jobs whose whole bodies are unscoped global mutations across every tenant
# (cleanup_old_realtime_events, reset_usage_alerts). The loop is gone;
# docs/SEC-finding-platform-definer-functions.md carries the triage.
RLS_CEIL_UNGATED_DEFINER_PLATFORM=80
#
# UNGATED_DEFINER_PLATFORM IS PINNED AT ALL, which is a change of position worth stating. It was
# unpinned context on the grounds check-stale-redefinition.py gives for the same decision: Malvin's
# history is immutable and already applied, so a ratchet on it is noise nobody can act on. That
# argument is right about FAILING on it and wrong about pinning it. A ceiling does not demand that
# anybody fix the 80; it demands only that the number never GROW, and the platform layer is not
# frozen - dependabot bumps land, Makerkit migrations get pulled in, and a new platform migration
# adding an 81st ungated definer function would otherwise arrive as a silent increment in a line
# nobody diffs. That is the defect this whole step exists to object to, left standing in the one
# half of the census nobody had pinned.
#
# 91 UNTIL THE TRIGGER EXCLUSION, which is a detector fix and not progress: seven of the platform's
# functions are `returns trigger` and a trigger function CANNOT BE CALLED by a caller at all
# (measured, as authenticated: `ERROR: trigger functions can only be called as triggers`, refused
# at compile time before the body runs). Counting them was inventing findings. None of ours is that
# shape, so the domestic assertion above did not move.
#
# THE REMAINING 80 ARE NOT ALL HOLES, and the ceiling does not claim they are. The triage was taken
# over the 84 this check reported before the bridge change, so its proportions are read off that
# set and the eleven the bridge was granting have since left it: 2 are pure computation, 3 take no
# argument, and a dozen or so are global reference-data lookups (locations, UOM, port pairs,
# container sizes) that are unscoped BY DESIGN and would be WRONG to gate. What is left is real and
# includes 19 that still WRITE: 23 of the 84 wrote, dom117 and dom118 revoked four of those, and
# eight more left with the eleven the bridge was granting, which is 19 counted on the tree rather
# than reached by subtraction. docs/SEC-finding-platform-definer-functions.md carries that triage,
# the finding confirmed by execution, and the measurement that decided dom117's shape: 36 of the 84
# had no caller in this repository at all, and for those a one-line REVOKE closes the hole with no
# body to re-define and no caller to audit. Gating the rest is a caller audit across apps/web and a
# production risk, which is why this step pins the number and does not pretend to fix it.
#
# The 80 are also the set a MIGRATION granted on purpose, which is why 80 is where the cheap part
# of this ends. Each of the eleven left the census because the grant behind it was never a decision;
# taking any of the 80 further means revoking a grant somebody wrote, as dom117 and dom118 did for
# four of them, each with its callers read first.
#
# DEFINER_SEARCH_PATH_UNPINNED (30) stays unpinned, and that is deliberate rather than an oversight
# of the same reasoning: it is a DIFFERENT hazard - an unpinned search_path on a definer function is
# a hijack risk, not a tenant hole - so a ratchet on it would be a second number meaning a second
# thing inside a check about the first. Every one of them is platform and every domestic definer
# function pins it, so the count is printed below rather than typed here: it was 30 before the
# trigger exclusion and 25 after, and a number typed in a comment would now be wrong.
#
# Provenance is DERIVED from the migration directory, never typed (rule 14), through the shared
# comment-safe scanner - every domestic migration's header discusses functions by name before
# defining any, and dom114's names all three of its targets in prose, so a grep would invent them.
# Its selftest runs first and separately, for the reason step 3c states: a detector whose red
# branch is never exercised is a detector that has quietly stopped detecting.
domfn_selftest=$(python3 scripts/domestic-function-names.py --selftest 2>&1); domfn_rc=$?
if [ "$domfn_rc" -eq 0 ]; then
  echo "  ✓ provenance selftest: $(printf '%s\n' "$domfn_selftest" | sed -n 's/.*selftest: \(.*\)/\1/p')"
else
  echo "  ← FAIL: the domestic-provenance scanner's own selftest did not pass, so check f's"
  echo "      domestic/platform split below means nothing"
  printf '%s\n' "$domfn_selftest" | sed 's/^/    /'
  fail=1
fi
# The status captured BEFORE the value is used: a scanner that aborts would otherwise hand the
# audit an empty scope, and an empty scope is a silent 0 on every database for ever. The scanner
# refuses an empty result itself; this checks that it ran at all.
domfuncs=$(python3 scripts/domestic-function-names.py --join 2>/dev/null); domfn_list_rc=$?
if [ "$domfn_list_rc" -ne 0 ] || [ -z "$domfuncs" ]; then
  echo "  ← FAIL: could not derive the domestic function names from $MIG; check f cannot scope"
  fail=1
fi
auditout=$(psql -X -tAq -d "$DB" -v dom_funcs="$domfuncs" -f scripts/rls-coverage-audit.sql 2>&1)
if [ -z "$(echo "$auditout" | grep '^SUMMARY')" ]; then
  echo "  ✗ the audit produced no SUMMARY rows; it did not run"
  echo "$auditout" | grep -i error | head -3 | sed 's/^/      /'
  fail=1
else
  rlsdis=$(echo "$auditout" | sed -n 's/^SUMMARY: RLS_DISABLED||\([0-9][0-9]*\) finding.*/\1/p')
  for chk in MISSING_POLICY POLICY_PATTERN_MISMATCH MISSING_ACCOUNT_ID_INDEX MISSING_GRANT \
             UNGATED_DEFINER UNGATED_DEFINER_PLATFORM \
             DEFINER_CENSUS_UNMEASURABLE DEFINER_CENSUS_UNREADABLE_NAME; do
    if [ "$chk" = "MISSING_GRANT" ]; then
      # COUNTED FROM ITS OWN ROWS, because it has no SUMMARY row to read. check e is a SEPARATE
      # statement in rls-coverage-audit.sql, after the big CTE query, and the summary union covers
      # only the four checks inside that query. So pinning it the way the other three are pinned
      # printed `? MISSING_GRANT not reported by the audit` on the first degraded run and sailed on -
      # the gate running a detector and structurally unable to see its answer, which is this
      # finding's own defect reappearing inside the fix for it. Found by running it, not by reading.
      n=$(echo "$auditout" | grep -c "^$chk|")
    else
      n=$(echo "$auditout" | sed -n "s/^SUMMARY: $chk||\([0-9][0-9]*\) finding.*/\1/p")
    fi
    eval "ceil=\$RLS_CEIL_$chk"
    if [ -z "$n" ]; then
      # NOT a shrug. A check this gate has pinned and the audit no longer reports is coverage that
      # has gone away, and "?" in a log is how that goes unnoticed for seven weeks.
      echo "  ✗ $chk is pinned here but the audit reported no such check; coverage has been lost"
      fail=1; continue
    fi
    if [ "$n" -le "$ceil" ]; then
      echo "  ✓ $chk $n (ceiling $ceil)"
      # The NAMES as well as the number, but only where naming them HELPS. The lesson of
      # SEC-finding-env-tolerated-security-gap is that "5 env-only fails" was a count nobody could
      # expand, so a small pin that does not say WHICH table is the same artefact one check along.
      # The threshold is on the CEILING, not the count, and it is not arbitrary: enumerating is
      # useful exactly when a reader can hold the expected set in their head and spot a new member.
      # The other three ceilings are inherited platform debt in the dozens and hundreds (ADR-007,
      # SEC-finding-missing-grants.md); printing 249 table names here buries the verdict the gate
      # exists to deliver, which is the first version of this line and why it is not this one.
      # Run scripts/rls-coverage-audit.sql directly for those.
      #
      # UNGATED_DEFINER names its findings whatever its ceiling, above that threshold, and for the
      # threshold's OWN stated reason rather than as an exception to it: a handful of function
      # names is a set a reader can hold in their head, and the next one appearing is exactly what
      # this gate is for. These are not inherited debt in the hundreds - they are a reviewable
      # list, and the four that dom115 closed had never been looked at by anyone until this check
      # printed them. A count alone would make the next ungated definer function indistinguishable
      # from the ones already known.
      if [ "$n" -gt 0 ] && { [ "$ceil" -le 5 ] || [ "$chk" = "UNGATED_DEFINER" ]; }; then
        echo "$auditout" | grep "^$chk|" | cut -d"|" -f2 | sort -u | sed "s/^/      · /"
      fi
    else
      # Over a ceiling the names always print, however many: this is the one moment a human has to
      # read them. Distinct objects, because these checks emit one row per policy - and "objects"
      # rather than "tables" since check f was added: its findings are FUNCTIONS, and a line that
      # says "on these tables" above a list of function signatures sends the reader to the wrong
      # catalogue.
      echo "  ✗ $chk $n exceeds its ceiling of $ceil, on these objects:"
      echo "$auditout" | grep "^$chk|" | cut -d"|" -f2 | sort -u | sed "s/^/      /"
      fail=1
    fi
  done
  if [ -z "$rlsdis" ]; then
    echo "  ✗ RLS_DISABLED not reported by the audit"; fail=1
  elif [ "$rlsdis" -eq 0 ]; then
    echo "  ✓ RLS_DISABLED 0 · every public table carrying account_id has RLS enabled"
  else
    echo "  ✗ RLS_DISABLED $rlsdis · a table carrying account_id has RLS OFF:"
    echo "$auditout" | grep '^RLS_DISABLED|' | cut -d'|' -f2 | sed 's/^/      /'
    echo "      If its own migration enables RLS, read step 2b: the file probably aborted first."
    fail=1
  fi
  # Context, pinned by nothing, printed every run so neither number has to be re-derived by hand.
  # Both are the platform's and both are reported for the reason check-stale-redefinition.py gives
  # for reporting rather than failing on Malvin's history: it is immutable and already applied, so a
  # ratchet on it is noise nobody can act on. They are NOT a shrug - a count that prints cannot
  # rot, and the day either moves it moves in the log.
  nospath=$(echo "$auditout" | sed -n 's/^SUMMARY: DEFINER_SEARCH_PATH_UNPINNED||\([0-9][0-9]*\) finding.*/\1/p')
  if [ -z "$nospath" ]; then
    # Same rule as the pinned checks: a context line the audit has stopped emitting is coverage
    # that has gone away, not a line to leave blank.
    echo "  ✗ check f's DEFINER_SEARCH_PATH_UNPINNED context row was not reported by the audit;"
    echo "      it did not run the way this step expects"
    fail=1
  else
    echo "  · context, not pinned: $nospath definer functions pin no search_path, which is a"
    echo "      DIFFERENT hazard from this check's (hijack, not tenancy) and all of them platform"
  fi
  # The documented exemptions (spend_drawdown_ledger, INSERT) and (rate_card_uploads, DELETE) must be able to LAPSE, so each is proven here on
  # every run rather than in a comment: the privilege is granted to authenticated (on the ledger at table level and then on one column), in a
  # transaction that is rolled back, and the audit must then report exactly one more MISSING_POLICY finding, the one naming that table and verb. An exemption that
  # a grant cannot lift is a silent allow-list. A check that reads no answer fails the step: absence of a finding is not the evidence.
  # dom182 (TRZ-319) added three more, (trz_portal_grants, INSERT / UPDATE / DELETE): authenticated holds SELECT only there, and each
  # is lifted by its own grant below in the same way.
  mp_base=$(echo "$auditout" | sed -n 's/^SUMMARY: MISSING_POLICY||\([0-9][0-9]*\) finding.*/\1/p')
  for lapse in "grant insert on public.spend_drawdown_ledger to authenticated|spend_drawdown_ledger|INSERT" \
               "grant insert (account_id) on public.spend_drawdown_ledger to authenticated|spend_drawdown_ledger|INSERT" \
               "grant delete on public.rate_card_uploads to authenticated|rate_card_uploads|DELETE" \
               "grant insert on public.trz_portal_grants to authenticated|trz_portal_grants|INSERT" \
               "grant update (status) on public.trz_portal_grants to authenticated|trz_portal_grants|UPDATE" \
               "grant delete on public.trz_portal_grants to authenticated|trz_portal_grants|DELETE"; do
    grantsql=${lapse%%|*}; lapse_rest=${lapse#*|}; lapse_table=${lapse_rest%%|*}; lapse_verb=${lapse_rest#*|}
    selfout=$(psql -X -tAq -d "$DB" -v dom_funcs="$domfuncs" 2>&1 <<SQL
begin;
$grantsql;
\i scripts/rls-coverage-audit.sql
rollback;
SQL
)
    mp_lifted=$(echo "$selfout" | sed -n 's/^SUMMARY: MISSING_POLICY||\([0-9][0-9]*\) finding.*/\1/p')
    if [ -n "$mp_base" ] && [ "$mp_lifted" = "$((mp_base + 1))" ] \
       && echo "$selfout" | grep -q "^MISSING_POLICY|$lapse_table|public.$lapse_table has no policy covering $lapse_verb"; then
      echo "  ✓ exemption self-check: '$grantsql' lifts it: MISSING_POLICY $mp_base -> $mp_lifted, naming $lapse_table $lapse_verb"
    else
      echo "  ✗ exemption self-check FAILED for '$grantsql': MISSING_POLICY was ${mp_base:-?} and read ${mp_lifted:-nothing} with the privilege granted (expected $((${mp_base:-0} + 1)) and a row naming $lapse_table $lapse_verb)"
      fail=1
    fi
  done
fi

echo "── step 5 · makerkit test helpers + roles"
psql -q -d "$DB" -c "do \$\$ begin if not exists (select 1 from pg_type t join pg_namespace n on n.oid=t.typnamespace where t.typname='aal_level' and n.nspname='auth') then create type auth.aal_level as enum ('aal1','aal2','aal3'); end if; end \$\$;" >/dev/null 2>&1
# not_after is the session expiry Supabase Auth keeps on auth.sessions, which public.is_super_admin() reads (dom176). Added
# here as well as in the committed shim for the same reason as the mfa_factors columns: /tmp may hold an older cached shim.
psql -q -d "$DB" -c "alter table auth.sessions add column if not exists aal auth.aal_level, add column if not exists not_after timestamptz;" >/dev/null 2>&1
psql -q -d "$DB" -c "create table if not exists auth.mfa_factors (id uuid primary key default extensions.uuid_generate_v4(), user_id uuid references auth.users(id) on delete cascade, status text, factor_type text, created_at timestamptz default now()); grant select on auth.mfa_factors to authenticated, anon;" >/dev/null 2>&1
# The columns makerkit.set_mfa_factor() writes. Applied as an ALTER rather than only fixed in the
# committed shim, because /tmp may still hold an older cached shim (the fallback rule 12 caught) and
# either copy has to end up with the same table. Without these three, two platform suites die on
# `column "friendly_name" of relation "mfa_factors" does not exist` before their first assertion.
psql -q -d "$DB" -c "alter table auth.mfa_factors add column if not exists friendly_name text, add column if not exists updated_at timestamptz default now(), add column if not exists secret text;" >/dev/null 2>&1
psql -q -d "$DB" -c "do \$\$ begin if not exists (select from pg_roles where rolname='postgres') then create role postgres superuser login; end if; end \$\$;" >/dev/null 2>&1
# pgtap goes in EXTENSIONS, which is where a real Supabase project puts it, and the difference is
# load-bearing rather than cosmetic. `anon` has no USAGE on `public` in this build - schema.test.sql
# asserts exactly that - so with pgtap in `public` every platform suite that runs an assertion under
# `set role anon` could not RESOLVE the assertion function at all and reported `function
# throws_ok(unknown) does not exist`, which reads like a missing pgTAP overload and is really a
# missing schema.
#
# IT IS RELOCATED, NOT CREATED THERE, AND THAT DISTINCTION COST A RUN. The shim already does
# `CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA public` (supabase-shim.sql line 125), so
# `create extension if not exists pgtap with schema extensions` here is a SILENT NO-OP: IF NOT
# EXISTS wins and the SCHEMA clause is never applied. It was measured as working on a database that
# had been relocated by hand, and the first from-empty run said `throws_ok(unknown) does not exist`
# in two suites - rule 12, on the person applying rule 12. `alter extension ... set schema` is
# idempotent and is verified below, because a silent no-op is the thing being replaced.
psql -q -d "$DB" -c 'create extension if not exists pgtap; alter extension pgtap set schema extensions; create extension if not exists "basejump-supabase_test_helpers";' >/dev/null 2>&1
pgtap_ns=$(psql -tA -d "$DB" -c "select n.nspname from pg_extension e join pg_namespace n on n.oid=e.extnamespace where e.extname='pgtap'" 2>/dev/null)
[ "$pgtap_ns" = "extensions" ] || { echo "  ← FAIL: pgtap is in '${pgtap_ns:-no schema at all}', not 'extensions'; the platform suites cannot resolve an assertion under \`set role anon\` from there"; fail=1; }
# The line above created THREE extensions and verified one. basejump-supabase_test_helpers is what
# every platform suite's own `create extension` line expects to find already present (step 6b's
# first splice depends on it), so its absence is checked here rather than discovered 26 suites later.
psql -tA -d "$DB" -c "select 1 from pg_extension where extname='basejump-supabase_test_helpers'" 2>/dev/null | grep -q 1 \
  || { echo "  ← FAIL: the basejump-supabase_test_helpers extension is not installed; step 6b's suites all open by creating it"; fail=1; }
out=$(psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$REPO/apps/web/supabase/tests/database/00000-makerkit-helpers.sql" 2>&1)
[ $? -eq 0 ] && echo "  helpers applied" || { echo "  helpers FAILED"; echo "$out" | grep ERROR | head -1; fail=1; }

# pgTAP assertions run under `set role authenticated`, so grant EXECUTE on every
# test function NOW that pgtap + basejump + makerkit all exist. Order matters:
# grant-all-functions only covers functions that already exist. Test-DB only;
# the managed Supabase test env provides this.
#
# THE BLANKET `grant execute ... in schema public` IS GONE, and the note that stood here asked for
# exactly what replaced it: "the correct fix is a self-deriving function grant in GRANT-BRIDGE.sql,
# which is a grant audit with a security dimension and not a line change."
#
# WHAT THE BLANKET LINE DID WRONG. It repaired a real defect - the platform migrations create
# functions and never grant EXECUTE, production holds those grants applied by hand, a fresh build
# has none - and then kept going, handing `authenticated` EXECUTE on functions the product
# restricts to service_role. The test database was therefore MORE PERMISSIVE THAN PRODUCTION, and
# every authorisation assertion run against it was weaker than it looked. Four of the platform's
# own suites assert that restriction and could not see it (otp, transfer-ownership,
# personal-billing-subscriptions, invitations); mas_master_shipments.test.sql MOD-09 records the
# same thing from the other side.
#
# WHAT REPLACES IT. GRANT-BRIDGE.sql now carries a FUNCTIONS half beside its TABLES half, deriving
# the grant per function from the catalogue: `authenticated` gets EXECUTE only where the migrations
# left NO explicit ACL decision, and a function whose proacl names any other grantee keeps whatever
# its migration decided. The file is idempotent and is applied TWICE on purpose - once after the
# migrations (step 4) and again HERE, because pgtap, basejump and makerkit add their own functions
# to public in between and the pgTAP assertions run under `set role authenticated`.
#
# The other four schemas keep their blanket grants below: tests, makerkit and extensions are the
# harness's own, and service_role keeps blanket EXECUTE because the product's bootstrap revoke
# (20221215192558_schema.sql) names anon and authenticated and not service_role.
#
# ITS STATUS IS CHECKED, for both statements. The grants below and the bridge re-run are each the
# kind of line that fails forty suites later as `permission denied for function
# has_role_on_account`, which reads like a missing grant in a migration and is really one statement
# not applying.
psql -q -v ON_ERROR_STOP=1 -d "$DB" -c "grant usage on schema tests, makerkit, extensions to anon, authenticated, service_role; grant usage on schema public to service_role; grant execute on all functions in schema tests to anon, authenticated, service_role; grant execute on all functions in schema makerkit to anon, authenticated, service_role; grant execute on all functions in schema extensions to anon, authenticated, service_role; grant usage, select on all sequences in schema public to anon, authenticated, service_role;" >/dev/null 2>&1 \
  || { echo "  ← FAIL: the test-harness function grants did not apply; every pgTAP suite below runs under \`set role authenticated\` and would fail on permission denied"; fail=1; }
# The public-schema half, bounded, from the bridge rather than from a blanket. Second application:
# the first ran in step 4, before pgtap/basejump/makerkit existed.
bridge2=$(psql -q -v ON_ERROR_STOP=1 -d "$DB" -f migrations/grants/GRANT-BRIDGE.sql 2>&1); bridge2_rc=$?
if [ $bridge2_rc -ne 0 ]; then
  echo "  ← FAIL: the grant bridge did not re-apply after the test extensions; every pgTAP suite below runs under \`set role authenticated\` and would fail on permission denied"
  echo "$bridge2" | grep -i error | head -2 | sed 's/^/      /'; fail=1
else
  echo "$bridge2" | grep -i "GRANT BRIDGE" | sed 's/^/  /'
fi
# THE SENTINEL. From here on the public-schema grants on this database are the harness's and not
# the product's, so rls-coverage-audit.sql's check f cannot be measured on it. Step 4b ran before
# this line; anything reading the audit off the database afterwards is reading the wrong database,
# and DEFINER_CENSUS_UNMEASURABLE refuses rather than reporting an inflated count. A deliberate
# stamp, because every catalogue inference tried first was wrong - see the audit's own note.
psql -q -v ON_ERROR_STOP=1 -d "$DB" -c "comment on database \"$DB\" is 'trizel-cleanroom: step 5 has run; the public-schema grants here are the harness''s, not the product''s'" >/dev/null 2>&1 \
  || { echo "  ← FAIL: could not stamp the step 5 sentinel; check f would then be measurable on a database where it must not be"; fail=1; }
# ── step 5b · the pure unit suites, which need no database and were therefore never wired in.
# Nine files, 113 test cases, discovered by DIFFERENCE rather than named: every step below names
# its files by hand, so a file nobody names is invisible. gst.test.ts is the entire CGST/SGST vs
# IGST split. grossProfit.test.ts is the entire margin calculation. lrStateMachine.test.ts is the
# twelve-state transition matrix. Until 23 Aug you could invert an assertion in any of them and
# nothing in the repository would notice. Found by the wave-9 audit, not by a gate.
#
# Discovered, not listed, on purpose: a tenth pure suite added next week is covered without anyone
# remembering to come back here. That is the defect this step exists to stop repeating.
echo "── step 5b · pure unit suites (no database)"
# `mapfile` is bash 4; macOS ships bash 3.2, and under `set -u` the unbound array killed the whole
# run. Portable while-read instead. I added this step and did not watch it execute - rule 12 on the
# person applying rule 12.
UNIT_OUT="/tmp/unit_suite_cleanroom_$$.txt"
NAMED="/tmp/unit_named_$$.txt"; ONDISK="/tmp/unit_disk_$$.txt"
# `[A-Za-z0-9.]+`, with the DOT, and the dot is the whole fix. The character class had no dot until
# 9 Oct, so it could not match a basename like `cusCustomers.integration.test.ts` - and since NAMED
# is the list of files named ELSEWHERE in this script, every integration suite fell straight through
# the filter into the "nobody gates this" bucket. Step 5b has therefore been running 31 files while
# claiming 31 PURE ones, of which 11 execute and 20 SKIP THEMSELVES for want of TRIZEL_TEST_DB, which
# this step deliberately does not set. Measured: 31 discovered, `Test Files 11 passed | 20 skipped`
# on every run from 15:00 on 9 Oct backwards. So the step's own count overstated its work threefold,
# and a step reporting twenty suites it did not run is this file's finding in miniature
# (docs/GATE-finding-silently-skipped-steps.md). With the dot, the set is the 11 genuinely ungated
# pure suites, which is what the paragraph above describes and what it has always meant.
# 22 Oct 2026 · THREE CHANGES, each a hole an integrated review found (the same class as the 21 Oct gate blind spot):
#   1. DISCOVERY IS EVERY *.test.ts UNDER packages/, not packages/*/tests/ only. ui-harness/src/shell/tests/{receivablesOf,session}.test.ts
#      and packages/demo-api/{commandWriteCountCensus,statusGuardCensus}.test.ts were pure suites nobody ran. Playwright specs end in
#      .spec.ts and are never matched; node_modules is excluded.
#   2. "NAMED" IS WHAT A STEP ACTUALLY RUNS: a path on a CODE line of this script (comment lines are removed first, so a file mentioned
#      only in prose is not counted as gated), plus every packages/demo-api/*.integration.test.ts, which step 8 discovers with find.
#      Matching is on the whole relative path, not the basename, so two files with one name cannot hide each other.
#   3. THE ORPHAN CHECK. A test file that is not named and that reads TRIZEL_TEST_DB skips itself here (this step never sets it): it
#      would be counted as present and never run. That is now a FAIL that lists the file, instead of a quiet skip. Fix it by naming the
#      file in the database step it belongs to (before the seed -> step 7; needs the seed -> step 8b onwards).
NAMED_RAW="/tmp/unit_named_raw_$$.txt"
sed -e :a -e '$!N;s/\\\n//;ta' -e 'P;D' scripts/cleanroom-verify.sh \
  | grep -v '^[[:space:]]*#' \
  | grep -oE 'packages/[A-Za-z0-9/_.-]+\.test\.ts' | sort -u > "$NAMED_RAW"
{ cat "$NAMED_RAW"; find packages/demo-api -name '*.integration.test.ts' ! -path '*/node_modules/*'; } | sort -u > "$NAMED"
find packages -name '*.test.ts' ! -path '*/node_modules/*' | sort -u > "$ONDISK"
UNIT_PATHS=""; UNIT_N=0; ORPHANS=""; ORPHAN_N=0
while IFS= read -r pth; do
  [ -n "$pth" ] || continue
  if grep -qE "process\.env\.TRIZEL_TEST_DB|process\.env\[.TRIZEL_TEST_DB.\]" "$pth"; then
    ORPHANS="$ORPHANS $pth"; ORPHAN_N=$((ORPHAN_N+1))
  else
    UNIT_PATHS="$UNIT_PATHS $pth"; UNIT_N=$((UNIT_N+1))
  fi
done < <(comm -23 "$ONDISK" "$NAMED")
rm -f "$NAMED" "$ONDISK" "$NAMED_RAW"
if [ "$ORPHAN_N" -gt 0 ]; then
  echo "  ← FAIL: $ORPHAN_N test file(s) need a database (they read TRIZEL_TEST_DB) and no step of this script names them, so they skip themselves"
  echo "          here and never run anywhere. Name each in the database step it belongs to (step 7 before the seed, step 8b onwards after it):"
  for o in $ORPHANS; do echo "            $o"; done
  fail=1
fi
if [ "$UNIT_N" -eq 0 ]; then
  echo "  ← FAIL: found no ungated unit suites, which means the discovery itself broke"; fail=1
else
  run_suite "step 5b (pure unit suites)" "$UNIT_OUT" $UNIT_PATHS
  echo "  ($UNIT_N suites, found by DIFFERENCE so a new one is covered without editing this file; $ORPHAN_N orphaned database suites)"
fi

echo "── step 6 · pgTAP suites"
# A COUNT OF PASSING ASSERTIONS IS NOT A PASS. Until 23 Aug this loop passed a suite whenever it
# saw at least one "ok" and no "not ok". When the Supabase shim went missing, one platform migration
# aborted, every suite died on its first fixture, and the harness cheerfully reported "ok=9
# not-ok=0" for each: green, from a database that could not create a team account. Three things are
# checked now, and any of them can fail the suite:
#   1. psql's own exit status, with ON_ERROR_STOP so an aborted statement is an error and not a note
#   2. the pgTAP plan: `1..N` must be present AND the ok count must equal N, so a suite that dies
#      half way through is a failure rather than a smaller number nobody reads
#   3. zero "not ok", as before
dom_suites=0; dom_green=0; dom_assert=0
for t in migrations/tests/*.sql; do
  dom_suites=$((dom_suites+1))
  out=$(psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$t" 2>&1); rc=$?
  p=$(echo "$out" | grep -cE "^ ?ok"); nf=$(echo "$out" | grep -cE "^ ?not ok")
  planned=$(echo "$out" | grep -oE "^ ?1\.\.[0-9]+" | tail -1 | grep -oE "[0-9]+$")
  why=""
  [ "$rc" -eq 0 ] || why="psql exit $rc"
  [ -n "$planned" ] || why="${why:+$why; }no pgTAP plan (1..N) - the suite never reached its plan"
  [ -n "$planned" ] && [ "$p" -ne "$planned" ] && why="${why:+$why; }ran $p of $planned planned"
  [ "$nf" -eq 0 ] || why="${why:+$why; }$nf failing assertion(s)"
  printf "  %-32s ok=%s/%s not-ok=%s%s\n" "$(basename "$t")" "$p" "${planned:-?}" "$nf" "${why:+  ← FAIL: $why}"
  if [ -z "$why" ]; then dom_green=$((dom_green+1)); dom_assert=$((dom_assert+p));
  else fail=1; echo "$out" | grep -E "^ ?not ok|ERROR" | head -3 | sed 's/^/      /'; fi
done
echo "  ($dom_green/$dom_suites suites green, $dom_assert assertions - both counted here, not typed)"

echo "── step 6b · the PLATFORM's own pgTAP suites (AT-CRIT-015 / AT-CRIT-016)"
# ─────────────────────────────────────────────────────────────────────────────────────────────────
# WHY THIS STEP EXISTS. Step 6 discovers suites from `migrations/tests/*.sql`, which is OUR
# directory. Beside the makerkit helpers this script has always read sits
# `apps/web/supabase/tests/database/`, and every `.test.sql` in it had NEVER RUN - not once, on any
# machine, in any wave. That mattered more after the migration rename, because our 69 migrations now
# apply inside the platform's own history and dom060-dom066 added sixteen permission values and six
# roles to the authorisation model those suites assert about. The count below is derived from the
# directory (rule 14); nothing here is a typed number.
#
# WHAT IS DONE TO EACH FILE BEFORE IT RUNS, and it is exactly two things, both fixture plumbing and
# neither an assertion:
#
#  1. `create extension "basejump-supabase_test_helpers" version '0.0.6'` becomes
#     `create extension IF NOT EXISTS ...`. Step 5 already created it, so 24 of the 26 files aborted
#     on their SECOND LINE with `extension already exists` and reported nothing at all. (The two
#     that did not are the two SVaaN wrote, which use `if not exists`.) Every suite is
#     BEGIN…ROLLBACK, so each one's create/drop is its own business either way.
#
#  2. `migrations/harness/platform-suite-fixtures.sql` is spliced in immediately after that line.
#     Twelve suites open by stamping a test identifier onto an auth.users row FOUND BY EMAIL, and
#     nothing in this repository creates a single `@makerkit.dev` user any more - Makerkit's stock
#     seed.sql, which used to, was replaced by this project's own. The fixture is injected INTO each
#     suite's transaction rather than seeded once, so it rolls back with the suite: the database
#     leaving this step is the database that entered it, and no domestic count can move because of
#     it. See that file's header for what it deliberately does not do.
#
# THE VERDICT IS psql's EXIT STATUS AND THE pgTAP PLAN, exactly as step 6 - never a count of `ok`
# lines. Note that 20 of the 26 use `no_plan()`, where `finish()` prints the plan it actually ran;
# ON_ERROR_STOP is what stops a suite that dies early from reporting a smaller plan and passing.
#
# THE REGISTER BELOW IS NOT A MUTE LIST. A suite in it that FAILS is reported red and does not fail
# the run. A suite NOT in it that fails DOES fail the run. And a suite in it that starts PASSING
# fails the run too, loudly, because that means the reason it was quarantined has gone and the
# register is now a lie. Every entry carries why.
#
#   super-admin-delete-user-fk     REAL, AND DELIBERATELY LEFT RED. Its catalogue assertion wants 0
#                                  public.* FKs to auth.users with implicit NO ACTION and finds 16,
#                                  15 of them ours: every created_by / issued_by / uploaded_by /
#                                  approved_by across credit notes, customer invoices, rate cards,
#                                  receipts, charge lines, cost lines, documents, vendors, provision
#                                  entries and the drawdown ledger. Deleting a user from Supabase
#                                  Auth fails if they ever created an invoice. The obvious repair,
#                                  ON DELETE SET NULL, erases WHO ISSUED a statutory tax document
#                                  under a six-year retention rule - a decision for the founder's
#                                  accountant, recorded in docs/08, not for a lane. This check now
#                                  RUNS, and stays visibly red until that decision lands.
#   schema-conditions              REAL, AND DELIBERATELY LEFT RED - the same shape as the entry
#                                  above. It asserts that EVERY table in `public` has RLS enabled.
#                                  It was red for three tables and this entry used to blame the
#                                  platform's own `ai_token_usage`; migration dom106 gave those two
#                                  RLS, so that reason is spent. Exactly one table is left and it IS
#                                  ours:
#                                      public.trz_mawb_write_ticket | relrowsecurity = f
#                                  and it is CORRECT as it stands. Migration dom089 creates it as a
#                                  one-transaction permit to write master_shipments.mawb_number,
#                                  carries `revoke all ... from public`, grants nothing to
#                                  authenticated, anon or service_role, and says so in its table
#                                  comment. dom090's trigger refuses any write to that column
#                                  without an open ticket, and a ticket can only be opened inside
#                                  dom089's SECURITY DEFINER functions. Being unreadable by every
#                                  role is the whole mechanism.
#                                  DO NOT MAKE THIS SUITE GREEN BY ENABLING RLS ON THAT TABLE.
#                                  migrations/grants/GRANT-BRIDGE.sql grants CRUD to `authenticated`
#                                  on every RLS-enabled public base table that lets it read nothing,
#                                  and `relrowsecurity` is the key it selects on - so a grant-free
#                                  table is skipped only while its RLS is OFF, and switching it on
#                                  is the act that hands every signed-in user insert and update on
#                                  the permit table. The MAWB write gate would stop being a gate.
#                                  The column-grant clause the bridge gained in PR 40 does not save
#                                  it either: it holds no grant at all, at table or column level, to
#                                  be narrowed.
#                                  The suite stays quarantined rather than gaining an exemption,
#                                  because the exemption would have to go in the premise of
#                                  check_schema_conditions() - an ASSERTION inside Malvin's file.
#                                  Step 6b rewrites those files for fixture plumbing and nothing
#                                  else (docs/CLEANROOM.md), the directory is re-exported from
#                                  upstream, and an edit there would be dropped on the next export
#                                  taking the exemption with it and leaving the trap unguarded.
#                                  The exemption is asserted on OUR side instead, as a set of
#                                  exactly one named table, by MOD-13 in
#                                  migrations/tests/mas_master_shipments.test.sql - which fails if a
#                                  SECOND public table loses RLS, and fails if anyone enables RLS on
#                                  this one. Without it the quarantine is a blind spot: step 4b
#                                  asserts RLS_DISABLED at zero but only over tables CARRYING
#                                  account_id, and this table carries none, so a new account_id-free
#                                  table with RLS off was caught by nothing.
#                                  Full finding: docs/SEC-finding-env-tolerated-security-gap.md.
#   otp                            The harness over-grant (step 5) hands `authenticated` EXECUTE on
#   transfer-ownership             functions the product restricts to service_role, so four suites
#   personal-billing-subscriptions that assert that restriction cannot see it. The fix is a derived
#   invitations                    function grant in GRANT-BRIDGE.sql; see step 5's note.
#   team-accounts                  43 of its 48 pass; the 5 that do not are the same over-grant plus
#                                  a member-visibility read this fixture does not reproduce.
#   storage                        `permission denied for table storage.objects` - the shim's
#                                  storage schema carries no grants.
#   super-admin                    `public.is_super_admin()` reads the session AAL out of
#   super-admin-edge-cases         `auth.sessions` rather than the JWT claim ("more reliable than
#                                  JWT claim", its own comment), and nothing in this harness creates
#                                  an auth.sessions row - so it reads NULL. Fixing it means
#                                  `makerkit.set_session_aal` writing the table, which is the
#                                  platform's file, not ours.
#   delete-membership              Fixture fidelity: the reconstructed seat cannot SEE the row, so
#                                  RLS matches zero rows and the exception the suite wants is never
#                                  raised. A silent refusal, not a missing one (the family
#                                  docs/CLEANROOM.md already names).
# ─────────────────────────────────────────────────────────────────────────────────────────────────
PLAT_DIR="$REPO/apps/web/supabase/tests/database"
PLAT_FIX="$PWD/migrations/harness/platform-suite-fixtures.sql"
# THREE ENTRIES REMOVED by the change that bounded step 5's function grants: invitations (13/13),
# personal-billing-subscriptions (18/18) and transfer-ownership all PASSED once the harness stopped
# handing `authenticated` EXECUTE on functions the product restricts to service_role, which is
# exactly the restriction those three assert. The register is not a mute list - a suite in it that
# passes FAILS the run and names itself - so it named all three and this is that instruction
# carried out. `otp` was the fourth suite the old note predicted would recover and it did NOT; it
# stays, and its reason is now unknown rather than attributed to the blanket grant.
PLAT_KNOWN_RED=" super-admin-delete-user-fk schema-conditions otp team-accounts storage super-admin super-admin-edge-cases delete-membership "
if [ ! -f "$PLAT_FIX" ]; then
  echo "  ← FAIL: the fixture $PLAT_FIX is missing; this step cannot be trusted without it"; fail=1
else
# Discovery that finds nothing is a broken check, not a clean one - the shape step 5b already
# guards against. Without this the unmatched glob would be handed to psql as a literal filename and
# reported as one failing suite called `*.test.sql`, which fails the run for the right reason with
# entirely the wrong message.
PLAT_N=$(ls "$PLAT_DIR"/*.test.sql 2>/dev/null | wc -l | tr -d ' ')
if [ "$PLAT_N" -eq 0 ]; then
  echo "  ← FAIL: found no .test.sql under $PLAT_DIR, which means the discovery itself broke"; fail=1
else
PLAT_TMP=$(mktemp -d)
plat_suites=0; plat_green=0; plat_assert=0; plat_red=0
for t in "$PLAT_DIR"/*.test.sql; do
  n=$(basename "$t" .test.sql); plat_suites=$((plat_suites+1))
  awk -v fix="$PLAT_FIX" '
    { print }
    !spliced && tolower($0) ~ /create extension .*basejump-supabase_test_helpers/ {
      while ((getline line < fix) > 0) print line
      close(fix); spliced = 1
    }' "$t" \
  | sed -E 's/create extension ("basejump-supabase_test_helpers")/create extension if not exists \1/I' > "$PLAT_TMP/$n.sql"
  out=$(psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$PLAT_TMP/$n.sql" 2>&1); rc=$?
  p=$(echo "$out" | grep -cE "^ ?ok"); nf=$(echo "$out" | grep -cE "^ ?not ok")
  planned=$(echo "$out" | grep -oE "^ ?1\.\.[0-9]+" | tail -1 | grep -oE "[0-9]+$")
  why=""
  [ "$rc" -eq 0 ] || why="psql exit $rc"
  [ -n "$planned" ] || why="${why:+$why; }no pgTAP plan (1..N) - the suite never reached its plan"
  [ -n "$planned" ] && [ "$p" -ne "$planned" ] && why="${why:+$why; }ran $p of $planned planned"
  [ "$nf" -eq 0 ] || why="${why:+$why; }$nf failing assertion(s)"
  known=1; case "$PLAT_KNOWN_RED" in *" $n "*) : ;; *) known=0 ;; esac
  if [ -z "$why" ]; then
    # Counted as green either way: the summary below must describe what actually happened, and a
    # count that under-reports in exactly the run somebody is reading closely is the wrong count.
    plat_green=$((plat_green+1)); plat_assert=$((plat_assert+p))
    if [ "$known" -eq 1 ]; then
      printf "  %-40s ok=%s/%s  ← FAIL: the register says this is red and it PASSED. The reason it was quarantined is gone; take '%s' out of PLAT_KNOWN_RED.\n" "$n" "$p" "${planned:-?}" "$n"
      fail=1
    else
      printf "  %-40s ok=%s/%s\n" "$n" "$p" "${planned:-?}"
    fi
  elif [ "$known" -eq 1 ]; then
    plat_red=$((plat_red+1))
    printf "  %-40s ok=%s/%s  ← known red (see the register above): %s\n" "$n" "$p" "${planned:-?}" "$why"
    echo "$out" | grep -E "^ ?not ok|ERROR" | head -1 | sed 's/^/      /'
  else
    fail=1
    printf "  %-40s ok=%s/%s  ← FAIL: %s\n" "$n" "$p" "${planned:-?}" "$why"
    echo "$out" | grep -E "^ ?not ok|ERROR" | head -3 | sed 's/^/      /'
  fi
done
rm -rf "$PLAT_TMP"
echo "  ($plat_green/$plat_suites platform suites green, $plat_assert assertions, $plat_red known red - all four counted here, not typed)"
echo "  (pgTAP altogether: $((dom_green + plat_green))/$((dom_suites + plat_suites)) suites green, $((dom_assert + plat_assert)) assertions)"
fi
fi

echo "── step 6c · attach race: switching a custom role on waits for a permission another session is attaching (two sessions)"
# scripts/custom-role-attach-race.sh needs two concurrent sessions and so cannot be a pgTAP suite. It copies this clean-room database
# (a template copy, so no session may still be attached: none is, step 6 and 6b have finished) into <db>_race, runs the interleavings
# there, and removes the copy. It needs no node toolchain, so it runs in degraded mode too. PASS is asserted by its own verdict line;
# the exit status alone is not taken as evidence. The script refuses a run without an explicit PGHOST and PGPORT and refuses a list
# of hosts, so it is given the connection this run itself is using, as psql reports it (:HOST and :PORT of the session on "$DB"),
# not the server's own account of its address. A refusal by the script (no stamp, or a name that is not this clean room) fails the step.
race_conn=$(psql -tA -d "$DB" 2>/dev/null <<'SQL'
\echo :HOST :PORT
SQL
)
race_host="${race_conn% *}"
race_port="${race_conn##* }"
race_out=$(PGHOST="$race_host" PGPORT="$race_port" bash scripts/custom-role-attach-race.sh "$DB" 2>&1); race_rc=$?
if [ "$race_rc" -eq 0 ] && echo "$race_out" | grep -q "^ATTACH RACE PROBE: PASS"; then
  echo "$race_out" | grep -E "^── |^  ✓|^ATTACH" | sed 's/^/  /'
else
  echo "$race_out" | sed 's/^/  /'
  echo "  ← FAIL: the attach race probe did not pass (exit $race_rc); see its output above"
  fail=1
fi

echo "── step 6d · portal grant lock order: revoke checks before it locks, the backfill holds the relationships it reads (two sessions)"
# scripts/portal-grant-lock-order.sh (dom182, TRZ-319; Sai's review points 3 and 4) needs two concurrent sessions, like 6c, and
# is run the same way: a template copy of this database (<db>_grantlock), removed when it finishes, the same connection, and
# PASS asserted by its own verdict line. Each case carries a control that rebuilds the function without the fix and must show
# the defect.
grantlock_out=$(PGHOST="$race_host" PGPORT="$race_port" bash scripts/portal-grant-lock-order.sh "$DB" 2>&1); grantlock_rc=$?
if [ "$grantlock_rc" -eq 0 ] && echo "$grantlock_out" | grep -q "^GRANT LOCK ORDER PROBE: PASS"; then
  echo "$grantlock_out" | grep -E "^── |^  ✓|^GRANT" | sed 's/^/  /'
else
  echo "$grantlock_out" | sed 's/^/  /'
  echo "  ← FAIL: the portal grant lock order probe did not pass (exit $grantlock_rc); see its output above"
  fail=1
fi

echo "── step 7 · service integration (vitest; the count of record is the Tests line below)"
# ONE invocation now, where there used to be two. The first piped vitest into `grep | sed`, so its
# `|| fail=1` tested sed's status and could never fire, and the second re-ran both suites with the
# output discarded purely to recover an honest exit code - paying for every assertion twice to work
# around a pipeline. run_suite writes to a file, so the status is vitest's own and the grep is only
# display. Note the old grep pattern: `Tests .*passed` matches nothing when a suite ERRORS, which is
# how this step printed an empty line and moved on.
SVC7_OUT="/tmp/svc7_suite_cleanroom_$$.txt"
# eventVersion.integration.test.ts (dom112), outboxAccountScope.integration.test.ts (TRZ-200: the outbox
# processor drains the one tenant it names) and outboxSendGate.integration.test.ts (TRZ-202: its send stage
# calls an adapter only for a dispatch the session can record) are named HERE and nowhere else on purpose.
# Step 5b runs every test file this script does not name, with no database, and a database suite that is
# not named would be picked up there and skip itself for want of TRIZEL_TEST_DB: present, counted, and not run.
# Each builds its own fixtures inside one rolled-back transaction, so each belongs before the seed.
# outsidePartyContainment.integration.test.ts (TRZ-SEC, dom150) is the census of the outside-party containment policies; it reads the
# migrations and the catalogue of the clean-room database, writes nothing it does not roll back, and needs no seed. It was named in no step
# and so skipped in 5b unseen; step 5b's orphan check now fails the run for any such file. (It lives in the security lane: in a tree
# without that lane's file this line makes vitest report "No test files found", which is the right noise for a missing gated suite.)
run_suite_db "step 7 (service integration)" "$SVC7_OUT" \
  packages/domain/tests/spendAuthService.integration.test.ts \
  packages/domain/tests/masterShipmentService.integration.test.ts \
  packages/domain/tests/eventVersion.integration.test.ts \
  packages/domain/tests/outboxAccountScope.integration.test.ts \
  packages/domain/tests/outboxSendGate.integration.test.ts \
  packages/domain/tests/outsidePartyContainment.integration.test.ts

echo "── step 7b · TRZ-TEN the tenant context: the four failure modes, and a customer refused a staff context"
# HERE, BEFORE THE SEED, AND THE POSITION IS THE CLAIM. AT-PLT-006's suite builds its own three
# accounts, five users and two customer relationships inside one transaction and rolls the whole
# thing back (nerv/SESSIONS.md rule 11), so it depends on no fixture any other lane owns and gives
# the same result in any run order. Running it BEFORE scripts/seed-demo.sql is what proves that;
# move it after the seed and the claim quietly stops being tested.
# Own invocation, because the position above is the claim and a shared one would not keep it. The
# sentence that used to sit here explained that the output goes to a file "so the exit status is
# vitest's own and not grep's - the trap step 7 above works around by running vitest twice". Both
# halves are spent: run_suite does that for every suite step now, and step 7 no longer runs anything
# twice (docs/GATE-finding-silently-skipped-steps.md).
TEN_OUT="/tmp/ten_suite_cleanroom_$$.txt"
run_suite_db "step 7b (TRZ-TEN tenant context)" "$TEN_OUT" \
  packages/domain/tests/tenantContext.integration.test.ts

# The suites are DISCOVERED, not listed. The header used to read "(mobile 18 + ops 26)" while
# THREE suites ran under it - portal.integration.test.ts had been added and named nowhere - and the
# two counts were typed. A fourth file added to packages/demo-api now joins this line by itself.
DEMO_SUITE_FILES=$(find packages/demo-api -name "*.integration.test.ts" ! -path "*/node_modules/*" | sort)
DEMO_SUITE_N=$(printf '%s\n' "$DEMO_SUITE_FILES" | grep -c . )
# `paste -sd", "` cycles through the delimiter CHARACTERS - it joins with "," then with " " - which
# rendered "demoApi,opsDesktop portal". One delimiter, then widen it.
DEMO_SUITE_NAMES=$(printf '%s\n' "$DEMO_SUITE_FILES" | while read -r f; do basename "$f" .integration.test.ts; done | paste -sd, - | sed 's/,/, /g')
echo "── step 8 · demo seed + the demo API's $DEMO_SUITE_N black-box suites ($DEMO_SUITE_NAMES) on a throwaway port"
psql -v ON_ERROR_STOP=1 -d "$DB" -f scripts/seed-demo.sql >/dev/null 2>&1 || { echo "  seed-demo FAILED"; fail=1; }

# FIN lane · the invoice chain needs the seed (charge lines, POs, the finance seat), so it runs
# here and not in step 7. Unlike the demo-API suite it rolls its transaction back, so it leaves
# the fixtures exactly as it found them and may be re-run on the same database.
echo "── step 8b · finance chain: invoice generation, GST split, PO drawdown (vitest; count below)"
FIN_OUT="/tmp/fin_suite_cleanroom_$$.txt"
# 22 Oct 2026 · FOUR MORE DATABASE SUITES LIVE HERE AND NOWHERE ELSE, by the same rule as step 7's note: step 5b runs every
# test file this script does not name with no TRIZEL_TEST_DB, and these four skip themselves without it, so unnamed they were
# "present, counted and not run" behind a green summary.
#   finSeedContract.integration        what the SEED promises: the series (BLI/BLC/OTH/OTC {fy}/{seq6}), every seeded number legal
#                                      under GST's 16-character rule, the counters at 9010 / 9001, the receivables flag. It reads the
#                                      database the seed just built, so it can only run after the seed and before any suite that
#                                      issues an invoice (which is why it is in this step and not after step 8).
#   documentNumberIssue.integration    the issue-time guard, and that a refused issue leaves no state behind
#   creditNoteMirror.integration       a credit note must mirror the invoice it reverses (dom134)
#   consolidatedSlotConcurrency.integration  the consolidated-slot trigger under two real connections (dom131)
#   cw1MappingIssue.integration        an unmapped CW1 code is refused before the PO draw and the number (dom183, TRZ-213)
# All five roll back or clean up after themselves, so the database leaves this step as it entered it.
run_suite_db "step 8b (finance chain)" "$FIN_OUT" \
  --no-file-parallelism \
  packages/domain/tests/invoiceNumbering.test.ts \
  packages/domain/tests/invoiceService.integration.test.ts \
  packages/domain/tests/finSeedContract.integration.test.ts \
  packages/domain/tests/documentNumberIssue.integration.test.ts \
  packages/domain/tests/creditNoteMirror.integration.test.ts \
  packages/domain/tests/consolidatedSlotConcurrency.integration.test.ts \
  packages/domain/tests/cw1MappingIssue.integration.test.ts
# A SKIPPED TEST IS NOT A PASS HERE. Every suite above gates itself on TRIZEL_TEST_DB (describe.runIf) and run_suite_db sets it,
# so a skip means the variable did not arrive, or a suite was edited to skip, and the summary line would still have read
# "N passed". This step has no legitimate skip, so one is a failure, named. (The mutation that proves it: delete the counter
# block from seed-demo-fin2.sql and finSeedContract and invoiceService go red; restore it and they go green.)
if [ "$degraded" != "1" ] && grep -qE "^ *Tests .*[0-9]+ skipped" "$FIN_OUT"; then
  echo "  ← FAIL: step 8b reported SKIPPED tests, and this step has no legitimate skip:"
  grep -E "^ *Tests " "$FIN_OUT" | sed 's/^/      /'
  grep -E "↓|skipped" "$FIN_OUT" | head -8 | sed 's/^/      /'
  fail=1
fi

# dom154 · TRZ-PORTAL deadlock: two portal reads of one customer at once. Its own step, on the SEEDED database,
# with TRIZEL_TEST_DB set (run_suite_db), because the suite reads the seeded Nilgiri customer and the staff seat
# and skips itself without the variable. It opens several sessions at once, so it commits a refreshed projection
# and one throwaway customer that it removes again; that is why it is not folded into a step that rolls back.
echo "── step 8b1 · dom154 portal projection lock order: concurrent refreshes of one customer take turns (vitest; count below)"
LOCK154_OUT="/tmp/lock154_suite_cleanroom_$$.txt"
run_suite_db "step 8b1 (portal projection lock order)" "$LOCK154_OUT" \
  packages/domain/tests/portalProjectionLockOrder.integration.test.ts
# A SKIPPED TEST IS NOT A PASS HERE EITHER. The suite gates itself on TRIZEL_TEST_DB (describe.runIf) and run_suite_db
# sets it, so a skip means the variable did not arrive or a test was edited to skip, and the summary would still read
# "N passed". This step has no legitimate skip, so one is a failure, named (same guard as step 8b above).
if [ "$degraded" != "1" ] && grep -qE "^ *Tests .*[0-9]+ skipped" "$LOCK154_OUT"; then
  echo "  ← FAIL: step 8b1 reported SKIPPED tests, and this step has no legitimate skip:"
  grep -E "^ *Tests " "$LOCK154_OUT" | sed 's/^/      /'
  grep -E "↓|skipped" "$LOCK154_OUT" | head -8 | sed 's/^/      /'
  fail=1
fi

DEMO_PORT=$(( 18800 + RANDOM % 1000 ))
DEMO_API_LOG="/tmp/demo_api_cleanroom_$DEMO_PORT.log"
# The demo API is launched with a PINNED environment rather than an inherited one. server.ts
# derives `DEMO_MODE = process.env.NODE_ENV !== 'production'` and, in demo mode, returns the
# one-time code in the /auth/otp/request body - which is the whole point of the DEC-19 sign-in
# walkthrough and precisely what its test asserts. This line set no NODE_ENV until 6 Sep, so the
# demo API took whatever the CALLER happened to export, and the two runners of this gate never
# agreed:
#   - trizel-ci/watch.sh runs as `sai` with NODE_ENV unset -> demo mode -> DEC-19 green on every
#     run it has ever made, including aa0d1a5 on 31 Aug and 71de153 on 5 Sep.
#   - engine-nerve-builder-trizel.service declares `Environment=NODE_ENV=production` - which is
#     correct, it IS production infrastructure - and every process it spawns inherits it. Its
#     demo API therefore booted in production mode, withheld `demo`/`demo_code`, and DEC-19
#     failed on `expected undefined to be true` from 30 Aug to 6 Sep on a branch that took
#     exactly one commit in that window and never touched the test, the seed or the server.
# Six milestones in a row were abandoned on it, each correctly reporting that the failure
# reproduced on the untouched base commit after a `git stash`. It did - because `git stash`
# cannot isolate a variable that was never in the tree. A verification whose verdict depends on
# who launched it is not a verification; vitest.config.ts already records the same reasoning for
# the timeout it had to raise. So NODE_ENV is pinned to `test` (what the runner that passed
# effectively had), and the demo server's two other behaviour knobs are UNSET rather than
# re-declared here, which leaves server.ts's own defaults the single source of truth for them.
# Since TRZ-322 demo mode is also an explicit opt-in: server.ts turns it on only for
# TRIZEL_DEMO_MODE=1 outside production, so a launch that forgets the variable gets no demo
# sign-in at all, rather than one that hands out codes. This line opts in on purpose.
# In degraded mode there is no tsx to launch it with, so the launch is SKIPPED rather than attempted
# and then reported as a failure: a missing toolchain is one finding, already named by step 0, and
# turning it into a second one about the demo API would bury it.
if [ "$degraded" = "1" ]; then
  api_up=0
  echo "  ⊘ the demo API was not started (no node toolchain; see step 0)"
else
# TRZ-334 · the server verifies real Supabase Auth tokens (HS256, the local CLI's signing) with a secret made for
# this run only, and packages/demo-api/supabaseSession.integration.test.ts signs its tokens with the same one.
# SUPABASE_URL is unset on purpose: no JWKS fetch and no issuer check, so the run needs no network. The demo
# sign-in the other demo suites log in with is opted into explicitly (TRIZEL_DEMO_MODE=1, the one switch,
# demoSignIn.ts); supabaseSession.integration.test.ts starts a second server without it to prove the off state.
CLEANROOM_JWT_SECRET="cleanroom-$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')"
env -u DEMO_OTP -u ACCESS_TTL_MS -u SUPABASE_URL NODE_ENV=test TRIZEL_DEMO_MODE=1 \
  SUPABASE_JWT_SECRET="$CLEANROOM_JWT_SECRET" \
  TRIZEL_TEST_DB="$DB" PORT="$DEMO_PORT" "$TSX" packages/demo-api/server.ts > "$DEMO_API_LOG" 2>&1 &
DEMO_PID=$!
# THE READINESS LOOP USED TO HAVE NO VERDICT. It waited up to thirty seconds for /version and then
# carried on without ever asking whether the answer came, so a demo API that never booted - the
# certainty in a checkout with no node_modules, where tsx cannot resolve the server's imports -
# became twelve consecutive suite failures, each reporting a refused connection and none of them
# naming the cause. The loop now reports, and the suites that need HTTP are skipped BY NAME rather
# than run twelve times against nothing.
api_up=0
for i in $(seq 1 30); do
  if curl -sf -o /dev/null "http://127.0.0.1:$DEMO_PORT/version"; then api_up=1; break; fi
  sleep 1
done
if [ "$api_up" = "1" ]; then
  echo "  ✓ the demo API answered /version on port $DEMO_PORT after ${i}s"
else
  echo "  ← FAIL: the demo API never answered http://127.0.0.1:$DEMO_PORT/version in 30s."
  echo "      Its own log is $DEMO_API_LOG; its last lines were:"
  tail -6 "$DEMO_API_LOG" 2>/dev/null | sed 's/^/      /'
  fail=1
fi
# Set once, here, rather than prefixed onto a dozen invocations: the port is not known before this
# point and every HTTP suite reads the same value.
export TRIZEL_API_BASE="http://127.0.0.1:$DEMO_PORT"
export TRIZEL_TEST_JWT_SECRET="$CLEANROOM_JWT_SECRET"
fi
# ONE run only: this suite advances the seeded LRs, so a second pass on the same db fails on
# fixture state (not a defect). Exit status decides; the grep is display.
# --no-file-parallelism, for the same reason as step 8c below: these three files ADVANCE seeded
# fixtures on one shared database, so interleaving them makes the run order - and therefore the
# result - a scheduling accident. It hid a real defect until 23 Aug (opsDesktop departed the LR
# demoApi needed at_airport; see LR MUTATION OWNERSHIP in scripts/seed-demo.sql). Serial gives one
# deterministic order, so the next fixture collision fails here instead of passing by luck.
DEMO_OUT="/tmp/demo_suite_cleanroom_$DEMO_PORT.txt"
run_suite_api "step 8 (demo API black-box suites)" "$DEMO_OUT" \
  --no-file-parallelism packages/demo-api

echo "── step 8b2 · SVC notification pipeline (pre-alert dispatch, DSR) on the seeded db"
# Own vitest invocation, AFTER the demo suite, so the two never race on the same fixtures.
SVC_OUT="/tmp/svc_suite_cleanroom_$DEMO_PORT.txt"
run_suite_api "step 8b2 (SVC notifications)" "$SVC_OUT" \
  packages/domain/tests/svcNotifications.integration.test.ts

echo "── step 8b3 · SVC-01 outbox contract: atomic commit, crash-after-commit delivery, forced-redelivery idempotency, ordered correlation"
# Own vitest invocation, AFTER the SVC notification suite. This one creates its own fixtures
# (fresh LRs and a fresh master shipment through the ops command API) rather than reusing any
# seeded row, so it does not need to run before or after anything on fixture-collision grounds -
# only after the demo API is up on $DEMO_PORT.
#
# Rewired from the bare `npx vitest ... || fail=1` this step was written against in September.
# run_suite_api supplies the three things that invocation cannot: $VITEST, the repo-pinned binary,
# rather than whatever npx resolves out of its own cache (#42 found it pulling vitest 4.1.11
# against the pinned ^2.1.8); a REQUIRED `Tests` summary line, so a run that executed nothing
# cannot pass by printing a header; and a named skip when the demo API never answered, instead of
# a bare failure with no cause. TRIZEL_API_BASE is exported once above step 8 and TRIZEL_TEST_DB
# is set by run_suite_db, so neither belongs on this line any more.
SVC_IDEM_OUT="/tmp/svc_idempotency_suite_cleanroom_$DEMO_PORT.txt"
run_suite_api "step 8b3 (SVC-01 outbox contract)" "$SVC_IDEM_OUT" \
  packages/domain/tests/svcIdempotency.integration.test.ts

echo "── step 8c · COM rate cards: the resolver, auto-application at LR creation, the buy side, the CONF-07 negative suite, and the ops money panel's refusal"
# Own vitest invocation, AFTER the SVC one, and --no-file-parallelism because comRoutes creates a
# deliberately ambiguous rate card for the same customer the service suite prices against: run in
# parallel, one suite's fixture would decide the other's outcome.
# opsMoneyPanel (TRZ-MONEY) joins this step rather than getting its own because it needs the SAME
# two things: the seeded charge and cost lines, and the demo API on $DEMO_PORT for its HTTP half.
# It rolls its own transaction back and mutates nothing committed, so its position inside the group
# is not load-bearing - unlike comRoutes, whose fixtures are.
COM_OUT="/tmp/com_suite_cleanroom_$DEMO_PORT.txt"
run_suite_api "step 8c (COM rate cards)" "$COM_OUT" \
  --no-file-parallelism \
  packages/domain/tests/rateResolver.test.ts \
  packages/domain/tests/rateCardService.integration.test.ts \
  packages/domain/tests/buySideConfidentiality.test.ts \
  packages/domain/tests/comRoutes.integration.test.ts \
  packages/domain/tests/opsMoneyPanel.integration.test.ts
echo "── step 8d · TRZ-DOC documents: the lorry receipt, the air waybill record and the tax invoice"
# TWO invocations, in this order, and the order is load-bearing.
#   1. the pure templates + the service suite, which rolls its transaction back
#   2. docRoutes, which COMMITS - an operator generates a document and the customer's portal page
#      stops apologising, which cannot be shown inside a rolled-back transaction.
# Nothing that MUTATES may run after (2) on this database. (1) resets its own view of documents and
# invoices inside its transaction, so it is green whichever order a developer runs them in by hand;
# the order here is what keeps the clean-room's own run honest. Step 8e (RPT) does follow, and is the
# one thing that may: it rebuilds the reporting projection and then READS, and every number it
# asserts it recomputes from the operational tables at that moment, so documents this step committed
# change nothing it claims.
DOC_OUT="/tmp/doc_suite_cleanroom_$DEMO_PORT.txt"
run_suite_db "step 8d (TRZ-DOC templates and service)" "$DOC_OUT" \
  --no-file-parallelism \
  packages/domain/tests/documentRender.test.ts \
  packages/domain/tests/documentService.integration.test.ts

DOCR_OUT="/tmp/docroutes_suite_cleanroom_$DEMO_PORT.txt"
run_suite_api "step 8d (TRZ-DOC docRoutes)" "$DOCR_OUT" \
  packages/domain/tests/docRoutes.integration.test.ts

echo "── step 8e · RPT the report set: the projection, the projector, the filter model and the touching-guard"
# LAST of the vitest steps and its own invocation: it rebuilds the reporting projection first, so it
# must not race a suite that is still advancing LRs - and must run after every suite that MUTATES one,
# or it reports numbers that were true a moment ago. Labelled 8e because TRZ-DOC claimed 8d in the
# same wave; the LABEL is cosmetic, the position is not. Every number it asserts is computed in the test
# from the operational tables (grossProfit.ts, the drawdown ledger, Date arithmetic), never by running
# the report query twice.
RPT_OUT="/tmp/rpt_suite_cleanroom_$DEMO_PORT.txt"
run_suite_api "step 8e (RPT report set)" "$RPT_OUT" \
  --no-file-parallelism \
  packages/domain/tests/reportQuery.test.ts \
  packages/domain/tests/rptReports.integration.test.ts

echo "── step 8f · FIN2 provision and AR tracking, credit notes, and the customer finance view"
# LAST, and its own invocation. It ROLLS BACK, so it leaves the database exactly as it found it and
# may be re-run; it is nevertheless placed after 8e because it reads the seeded AR states (the
# 001004-001009 block and the 09006-09010 invoices) and asserts that the demo reaches every value of
# the client's §15.1 vocabulary - a claim about the seeded tenant, which must not be made while
# another suite is still moving it. Every money figure it asserts is recomputed in the test from the
# invoice lines, the credit notes and the receipt rows, never by running the same query twice.
# TRZ-178 joins it: lrBillingPath.integration.test.ts issues invoices and reverses them with credit
# notes, so it belongs beside the credit-note suite. It also rolls back, builds its own customers and
# LRs, and touches no seeded row.
FIN2_OUT="/tmp/fin2_suite_cleanroom_$DEMO_PORT.txt"
run_suite_api "step 8f (FIN2 AR and credit notes)" "$FIN2_OUT" \
  --no-file-parallelism \
  packages/domain/tests/fin2ArAndCreditNotes.integration.test.ts \
  packages/domain/tests/lrBillingPath.integration.test.ts

echo "── step 8g · TRZ-PLT the authorisation model: the write-path census, the field-command refusals, the ops refusals, and RLS agreeing with the API"
# LAST, and its own invocation. It MUTATES NOTHING: every command it posts carries a UUID that is
# not an LR, because this lane owns no LR block and the point of the file is which REASON comes
# back, not whether a shipment moved. It does insert processed_operations rows (the idempotency
# record is written for a rejection too), which is append-only on fresh operation_ids and collides
# with nothing. Placed after 8e because it signs in as six seats and reads the reporting projection
# through /rpt/reports; running it before RPT's own rebuild would prove nothing different but would
# make the log confusing.
PLT_OUT="/tmp/plt_suite_cleanroom_$DEMO_PORT.txt"
run_suite_api "step 8g (TRZ-PLT authorisation model)" "$PLT_OUT" \
  --no-file-parallelism \
  packages/domain/tests/pltNegativePaths.integration.test.ts

echo "── step 8h · TRZ-GST the customer GST identity: which row the invoice reads, and the refusal without a GSTIN"
# LAST, and its own invocation. It ROLLS BACK - one transaction, rolled back in afterAll - so it
# leaves the database exactly as it found it and may be re-run on the same one. It advances no LR,
# issues no invoice number and stores no document past the rollback; it owns no LR block because
# every claim it makes is about WHICH ROW the generator read, not about a shipment moving. Placed
# after 8g because it picks an ISSUED invoice by query, and 8d committed one.
GST_OUT="/tmp/gst_suite_cleanroom_$DEMO_PORT.txt"
run_suite_db "step 8h (TRZ-GST customer GST identity)" "$GST_OUT" \
  --no-file-parallelism \
  packages/domain/tests/gstIdentity.integration.test.ts
echo "── step 8i · TRZ-CFG the tenant configuration registry the Settings screen is built from"
# PURE: no database, no server, no fixtures. It runs anywhere and mutates nothing, so its position
# is free; it sits here because it is the newest. What it holds is a claim that is easy to make and
# easy to break silently - that the Settings screen renders what is REGISTERED rather than a form
# somebody typed. One `if (key === ...)` in the screen and that stops being true while the screen
# still renders perfectly. The DATABASE half of this lane is migrations/tests/cfg_tenant_settings.test.sql
# in step 6, which needs no wiring here because step 6 discovers every file in migrations/tests/.
CFG_OUT="/tmp/cfg_suite_cleanroom_$DEMO_PORT.txt"
run_suite_db "step 8i (TRZ-CFG settings registry)" "$CFG_OUT" \
  packages/domain/tests/settingsConfig.test.ts
echo "── step 8j · TRZ-ROL role management: the refusal matrix at the API and at Postgres, the escalation probes, and the invite round trip"
# LAST, and its own invocation. It MUTATES MEMBERSHIPS - the only suite in the build that does - so
# it must not run while another suite is signing in as the seats it re-seats. It owns `bala` and
# `nithya` (ROLE MUTATION OWNERSHIP in scripts/seed-demo.sql), puts both back in afterAll, and
# deletes the invitation and the invited member it creates, so it is re-runnable on one database.
# Placed after 8g because PLT's suite signs in as six seats and asserts their platform roles; this
# one changes roles, and running it first would make PLT's assertions depend on this file's cleanup.
ROL_OUT="/tmp/rol_suite_cleanroom_$DEMO_PORT.txt"
run_suite_api "step 8j (TRZ-ROL role management)" "$ROL_OUT" \
  --no-file-parallelism \
  packages/domain/tests/rolNegativePaths.integration.test.ts

echo "── step 8k · TRZ-MAS the master shipment: the MAWB command, re-entry, and the write gate"
# LAST, and its own invocation, and the position is the claim. This suite DRAINS THE OUTBOX, and
# step 8b's first assertion is "the demo run left events to drain" (before.unprocessed > 0) - so a
# suite that drained the queue before it would turn a green test red for a reason that has nothing
# to do with notifications. It also CREATES its own booking, its own LR (a run-time number from the
# 001025+ range), its own two flights MAS-901/MAS-902 and its own MAWBs, and advances nothing that
# any other suite owns. Nothing after it reads the outbox.
MAS_OUT="/tmp/mas_suite_cleanroom_$DEMO_PORT.txt"
run_suite_api "step 8k (TRZ-MAS master shipment)" "$MAS_OUT" \
  --no-file-parallelism \
  packages/domain/tests/masMasterShipments.integration.test.ts
echo "── step 8l · TRZ-FLT driver and vehicle management: the refusal matrix at the API and at Postgres, and the one transaction that binds a person to a handset"
# LAST, and its own invocation. It MUTATES FLEET ROWS - `Selvam R`, the persona `selvam` and the
# vehicle `TN 09 CF 7781`, recorded as FLT-owned under FLEET MUTATION OWNERSHIP in
# scripts/seed-demo.sql - and it resets those three both BEFORE and after it runs, so it is
# re-runnable on one database whichever way a previous run ended. Placed after 8j because ROL's
# suite re-seats `bala` and `nithya`, and this file's census assertions read `bala`'s seat.
# No count in this label: rule 14, a number typed into a sentence a human reads goes stale the next
# time somebody adds an assertion. The measured line is the one vitest prints below.
FLT_OUT="/tmp/flt_suite_cleanroom_$DEMO_PORT.txt"
run_suite_api "step 8l (TRZ-FLT driver and vehicle)" "$FLT_OUT" \
  --no-file-parallelism \
  packages/domain/tests/fltFleet.integration.test.ts
echo "── step 8m · TRZ-CUS the customer master: one list of states, one sentence per constraint, and no hard delete"
# LAST, and its own invocation. It is the only suite that CREATES A CUSTOMER, and it does so through
# the API rather than a seed, because that is the claim: before wave 8 a customer could only come
# from a seed script. It owns DEMO-C8 and nothing else (CUSTOMER MUTATION OWNERSHIP in
# scripts/seed-demo.sql), restores that customer's identity and status in afterAll, and aims every
# refusal it probes at a customer it does NOT own - so it is re-runnable on one database.
# Placed after 8j because it signs in as four seats and reads the customer list, and 8j is the one
# suite in the build that changes memberships; running before it would make these assertions depend
# on that file's cleanup.
CUS_OUT="/tmp/cus_suite_cleanroom_$DEMO_PORT.txt"
run_suite_api "step 8m (TRZ-CUS customer master)" "$CUS_OUT" \
  --no-file-parallelism \
  packages/domain/tests/cusCustomers.integration.test.ts
echo "── step 8n · TRZ-OPS10 the invoice cancel-draft path: the route, the reason, the released LR, and Postgres refusing an issued one"
# LAST, and its own invocation. It COMMITS - it drives HTTP, so a rolled-back transaction is not
# available to it - and it therefore creates every row it touches: its own LR (OPS10/MAA/26/990001,
# outside every reserved series), its own four invoices, its own link, all deleted in afterAll, so
# it is re-runnable on one database and advances no seeded shipment. Placed after 8m because it
# signs in as four seats including a customer principal and 8m is the suite that mutates DEMO-C8.
# The DATABASE half of this lane is migrations/tests/ops10_invoice_draft_lifecycle.test.sql in
# step 6, which needs no wiring here because step 6 discovers every file in migrations/tests/.
OPS10_OUT="/tmp/ops10_suite_cleanroom_$DEMO_PORT.txt"
run_suite_api "step 8n (TRZ-OPS10 invoice cancel-draft)" "$OPS10_OUT" \
  --no-file-parallelism \
  packages/domain/tests/ops10InvoiceCancel.integration.test.ts

echo "── step 8o · TRZ-DOC10 the document upload path and access-control inheritance at the API"
# LAST, and its own invocation, and LAST is the claim. This suite UPLOADS documents - it is the only
# one that writes to public.lr_documents over HTTP - and it deletes every row it wrote in afterAll
# through a direct pg connection, asserting afterwards that none is left. So it is re-runnable on one
# database and leaves the fixture exactly as it found it, but anything that COUNTED documents while
# it ran would see rows that are about to vanish. It also needs step 8d to have committed a tax
# invoice, because "a driver cannot fetch the printed invoice by its id" needs a printed invoice.
# It touches only BLIS/MAA/26/000983 (TRZ-DOC's own block) and one portal shipment's `lr` slot.
# The database half of the same claim is migrations/tests/doc_access_inheritance.test.sql, which
# step 6 discovers on its own.
DOC10_OUT="/tmp/doc10_suite_cleanroom_$DEMO_PORT.txt"
run_suite_api "step 8o (TRZ-DOC10 document upload)" "$DOC10_OUT" \
  --no-file-parallelism \
  packages/domain/tests/docUpload.integration.test.ts

echo "── step 8p · TRZ-179 the write gates on the core domestic tables: the census, the floor under the services, and every platform role against every gated table"
# LAST, and its own invocation. It ROLLS BACK - one transaction, rolled back in afterAll - and builds its own tenant, a user
# for every platform role and one specimen row in each of the 34 gated tables, so it touches no seeded row and may be re-run
# on one database. It needs the database only (no demo API), and it is named HERE so that step 5b does not also run it, with no
# database, and count a skipped suite. The DATABASE half of the same claim is migrations/tests/fin_issued_invoice_seal,
# fin_write_gates, com_write_gates, ops_write_gates, rpt_write_gates and num_write_gates, which step 6 discovers on its own.
WG_OUT="/tmp/wg_suite_cleanroom_$DEMO_PORT.txt"
run_suite_db "step 8p (TRZ-179 write gates)" "$WG_OUT" \
  --no-file-parallelism \
  packages/domain/tests/writeGates.integration.test.ts

# Guarded: the script runs under `set -u` and in degraded mode the demo API is never launched, so
# DEMO_PID does not exist. The bare form killed the whole run here with an unbound-variable error
# AFTER every step had finished, which is the worst possible place to lose a verdict.
[ -n "${DEMO_PID:-}" ] && kill "$DEMO_PID" 2>/dev/null
echo
# THE SKIP CENSUS, and then a verdict with THREE outcomes where there used to be two.
# "All steps ran and passed" and "the steps that ran, passed" are not the same sentence, and until
# 9 Oct they were the same exit status. A run that could not execute nineteen of its steps has not
# tested the claim this gate exists to make, so it may not reach PASS - and it must say which steps,
# by name, because a count nobody can expand is the defect one layer down
# (domestic/docs/SEC-finding-env-tolerated-security-gap.md: the count was printed, the names were
# not, and nothing asserted either).
if [ "$skipcount" -ne 0 ]; then
  echo "── steps that DID NOT RUN ($skipcount)"
  printf '%s\n' "$SKIPPED_STEPS" | grep . | sed 's/^/  ⊘ /'
  echo
fi
if [ "$fail" -ne 0 ]; then
  echo "CLEAN-ROOM VERDICT: FAIL"
  echo "  stock default table privileges: $stockacl_word (CLEANROOM_STOCK_DEFAULT_ACL)"
  [ "$skipcount" -ne 0 ] && echo "  (and $skipcount step(s) did not run at all; see the census above)"
  exit 1
elif [ "$skipcount" -ne 0 ]; then
  echo "CLEAN-ROOM VERDICT: INCOMPLETE · the steps that ran, passed. $skipcount did not run."
  echo "  stock default table privileges: $stockacl_word (CLEANROOM_STOCK_DEFAULT_ACL)"
  echo "  THIS IS NOT A PASS. The gate exists to show that a fresh clone reproduces green, and it"
  echo "  could not execute $skipcount of its steps, so that claim is untested by this run."
  echo "  Exit status 2, distinct from both PASS (0) and FAIL (1), so no caller can read it as either."
  exit 2
else
  echo "CLEAN-ROOM VERDICT: PASS · the whole stack reproduces green from an empty database,"
  echo "  and every step ran: nothing was skipped."
  echo "  stock default table privileges: $stockacl_word (CLEANROOM_STOCK_DEFAULT_ACL)"
  exit 0
fi
