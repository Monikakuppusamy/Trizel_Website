#!/bin/bash
# AT-DECA-013 · every assertion count an evidence README states must match the
# `select plan(N);` declared by the pgTAP suite it names, not a number someone typed.
#
# For each docs/evidence/*/README.md, this finds paragraphs that name a
# migrations/tests/*.test.sql suite alongside a stated assertion count (**N assertions**,
# **N pgTAP assertions**, **N/N**, or plain "N assertions"), resolves that suite under
# migrations/tests/, and compares the stated count against its actual plan(N). Any
# disagreement is a stale README, and the script fails and names it.
#
#   bash scripts/check-evidence-assertion-counts.sh
#   bash scripts/check-evidence-assertion-counts.sh --selftest
#
# WHY THE SELFTEST EXISTS, and why it arrived later than the detector. This script was
# committed with no caller: until 13 Oct 2026 `grep -rn check-evidence-assertion-counts`
# over the whole repository matched one line, its own usage comment. It was wired into
# nothing - no step of cleanroom-verify.sh, no CI job - and in that window the exact
# defect it was written to catch landed and sat unreported: PR #41 raised
# mas_master_shipments.test.sql from plan(61) to plan(62) on 9 Oct without touching the
# evidence README that names the number, and the README still said 61 four days later.
# IT HAS TWO CALLERS NOW, and the count is the point: step 3d of
# scripts/cleanroom-verify.sh, and .github/workflows/evidence-counts.yml, which runs on
# every pull request whatever its base. The workflow is separate from .github/workflows/
# workflow.yml on purpose: that one was scoped to main/develop/qa, none of which exist on
# the remote, and the domestic work lands on domestic/phase-1a, so a job added there would
# not have run on a single domestic PR. workflow.yml now also matches 'domestic/**'
# (13 Oct 2026), but the separation stands, because it uses actions/checkout and cannot
# start at all while allowed_actions is local_only. If you add a third caller, say so here;
# if you ever find this list empty again, that is the finding and not a detail.
#
# A detector whose RED branch is never exercised is a detector that has quietly stopped
# detecting, so both callers run --selftest first and test its status separately from the
# verdict's: twenty-four synthetic cases, twelve of which MUST come back red.
set -u
# Addressed from domestic/ whatever the caller's cwd, so the two defaults below are the repository's
# own and `bash domestic/scripts/check-evidence-assertion-counts.sh` works from anywhere. The cd is
# deliberately BEFORE the arguments are read, which means a RELATIVE --evidence-dir or --tests-dir
# resolves against domestic/ and not against where you typed it. Pass those two absolute; the
# selftest does, since mktemp -d hands back an absolute path.
cd "$(dirname "$0")/.."

EVIDENCE_DIR="docs/evidence"
TESTS_DIR="migrations/tests"
selftest=0

while [ "$#" -gt 0 ]; do
  case "$1" in
    --selftest)     selftest=1 ;;
    --evidence-dir) EVIDENCE_DIR="${2:?--evidence-dir needs a directory}"; shift ;;
    --tests-dir)    TESTS_DIR="${2:?--tests-dir needs a directory}"; shift ;;
    -h|--help)
      echo "usage: check-evidence-assertion-counts.sh [--selftest]"
      echo "                                          [--evidence-dir DIR] [--tests-dir DIR]"
      echo
      echo "Defaults are docs/evidence and migrations/tests under domestic/, whatever the cwd."
      echo "Pass the two overrides ABSOLUTE: they are read after this script cd-s to domestic/."
      exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
  shift
done

# The pairs one evidence README states: one line per match, "<basename.test.sql><TAB><count>".
# Paragraph at a time (RS="") with newlines folded to spaces, because the count and the suite
# name it belongs to are routinely on different LINES of the same sentence - which is exactly
# how the master-shipments README read, and so a line-at-a-time reader would have seen neither:
#   `domestic/migrations/tests/mas_master_shipments.test.sql` asserts all of it in **61 pgTAP
#   assertions** on its own fixtures, before the seed, with `makerkit.authenticate_as`.
#
# DELIBERATELY POSIX AWK, and CI is the only thing that proves it. No gensub, no asorti, no
# three-argument match, no IGNORECASE - only RS/FS, gsub, match, substr, split and
# RSTART/RLENGTH. That restraint is load-bearing, because the two awks this runs under are not
# the same program: a macOS dev machine has BSD awk ("awk version 20200816") and the
# ubuntu-24.04 runner has Ubuntu's default, mawk. Two constructs below sit exactly where those
# two have historically diverged - `RS = ""` paragraph mode, and the escaped slash in
# `gsub(/[^0-9\/]/, ...)` inside a bracket expression - so "it works on my machine" was never
# evidence about the other one.
#
# Until 13 Oct 2026 it had NEVER run on anything but BSD awk: there is no mawk, gawk, busybox or
# docker on the authoring machine, so the divergence was untestable locally rather than tested
# and cleared. GitHub Actions run 38360602272 (PR #71, image ubuntu24/20261004.327) is the first
# non-BSD execution, and it took all 24 selftest cases green - twelve of them the RED ones, so
# the paragraph reader was exercised in both directions, not merely not-crashed. That retires
# the portability residual.
#
# Keep it POSIX. And note that evidence is a CI log, which GitHub expires, so this comment is the
# durable record of it - do not replace it with a link.
stated_pairs() {
  awk '
    BEGIN { RS = ""; FS = "\n" }
    {
      para = $0
      gsub(/\n/, " ", para)
      gsub(/  +/, " ", para)

      start = 1
      while (match(substr(para, start), /[A-Za-z0-9_.\/-]+\.test\.sql/)) {
        # save the filename match position before any further match() calls
        # overwrite RSTART/RLENGTH -- otherwise `start` never advances and
        # this loops forever on a paragraph with no count pattern.
        fRSTART = RSTART
        fRLENGTH = RLENGTH
        fname = substr(para, start + fRSTART - 1, fRLENGTH)
        rest  = substr(para, start + fRSTART - 1)

        count = ""
        if (match(rest, /\*\*[0-9]+\/[0-9]+\*\*/)) {
          s = substr(rest, RSTART, RLENGTH)
          gsub(/[^0-9\/]/, "", s)
          split(s, arr, "/")
          count = arr[1]
        } else if (match(rest, /\*\*[0-9]+ (pgTAP )?assertions\*\*/)) {
          s = substr(rest, RSTART, RLENGTH)
          gsub(/[^0-9]/, "", s)
          count = s
        } else if (match(rest, /[0-9]+ (pgTAP )?assertions/)) {
          s = substr(rest, RSTART, RLENGTH)
          gsub(/[^0-9]/, "", s)
          count = s
        }

        if (count != "") {
          n = split(fname, parts, "/")
          print parts[n] "\t" count
        }

        start = start + fRSTART + fRLENGTH - 1
      }
    }
  ' "$1"
}

# Reads an evidence tree against a suite tree and returns 1 if any stated count disagrees.
#
# The third argument is the COMPARISON FLOOR: the fewest counts this scan may compare and still
# pass. A detector that compared nothing has not reported a clean tree, it has reported that it
# found nothing to read - the shape steps 5b and 6b of the clean room already name as "discovery
# that finds nothing is a broken check, not a clean one".
#
# IT IS A MINIMUM COUNT AND NOT A ZERO-CHECK, and that distinction is the whole value. The real
# repository states four counts. A floor of 1 would catch only the case where ALL FOUR stop being
# read, and the likely accident is one README sentence being reworded, which drops ONE - leaving
# three compared, a PASS printed, and the fourth silently unchecked for as long as nobody counts
# the number in the verdict line. So the floor is the measured 4.
#
# THE RULE IS THE MIRROR OF THE RLS CEILINGS in cleanroom-verify.sh step 4b, and for the same
# reason: a ceiling may only ever be LOWERED, so a floor may only ever be RAISED. Raise it when a
# README gains a count. Lowering it is allowed only when a count legitimately goes away - a suite
# deleted, a README retired - and then it is a deliberate edit with a reason, never a way to make
# a run pass.
#
# It is 0 in the selftest, because several of those cases are trees that legitimately state no
# count at all, and the floor's own behaviour is pinned in its own cases instead.
scan() {
  local evidence_dir="$1" tests_dir="$2" floor="${3:-0}"
  local fail=0 checked=0
  local readme pairs suite stated suite_path planned

  for readme in "$evidence_dir"/*/README.md; do
    [ -f "$readme" ] || continue

    pairs=$(stated_pairs "$readme")
    [ -z "$pairs" ] && continue

    while IFS=$'\t' read -r suite stated; do
      [ -z "$suite" ] && continue

      suite_path=$(find "$tests_dir" -maxdepth 1 -name "$suite" 2>/dev/null | head -n1)

      if [ -z "$suite_path" ]; then
        echo "MISMATCH: $readme references '$suite' (stated $stated assertions) but no such file exists under $tests_dir/"
        fail=1
        continue
      fi

      planned=$(grep -oE 'plan\([0-9]+\)' "$suite_path" | head -n1 | grep -oE '[0-9]+')

      if [ -z "$planned" ]; then
        echo "MISMATCH: $suite_path has no 'select plan(N);' to compare $readme against"
        fail=1
        continue
      fi

      checked=$((checked + 1))

      if [ "$stated" != "$planned" ]; then
        echo "MISMATCH: $readme states **${stated} assertions** for $suite, but $suite_path declares plan(${planned})"
        echo "  - README:  $stated"
        echo "  + suite:   $planned"
        fail=1
      fi
    done <<< "$pairs"
  done

  if [ "$fail" -eq 0 ] && [ "$checked" -lt "$floor" ]; then
    echo "MISMATCH: this check compared $checked count(s) under $evidence_dir/, and its floor is"
    echo "  $floor. Either the phrasing the detector reads has moved in a README (see"
    echo "  stated_pairs() in this script) or the directories are wrong. A green verdict over"
    echo "  FEWER comparisons than last time is not a clean tree: the counts that stopped being"
    echo "  read are now unchecked, and that is the defect this script exists to object to."
    echo "  If a README legitimately lost a count, LOWER the floor deliberately and say why."
    fail=1
  fi

  echo
  if [ "$fail" -eq 0 ]; then
    echo "EVIDENCE ASSERTION COUNTS: PASS ($checked count(s) checked, all match their suite's plan())"
    return 0
  fi
  echo "EVIDENCE ASSERTION COUNTS: FAIL"
  return 1
}

# ── the selftest ───────────────────────────────────────────────────────────────────────────
# Each case builds a throwaway evidence tree and a throwaway suite tree, runs the detector
# over them, and asserts the VERDICT - red ones included. Proving it both ways is the point:
# a deliberately stale README must fail and a correct one must pass, and neither claim is
# worth anything without the other (nerv/SESSIONS.md rule 12).
case_pass=0
case_fail=0

# expect <RED|GREEN> <title> <readme-body> [<suite-filename>:<plan|noplan> ...]
# A line reading %%NEXT README%% in the body starts a second evidence directory.
expect() {
  local want="$1" title="$2" body="$3"; shift 3
  local d i line dir spec name plan out rc got

  d=$(mktemp -d "${TMPDIR:-/tmp}/evidence_counts_selftest.XXXXXX") || return 1
  mkdir -p "$d/migrations/tests"

  i=1; dir="$d/docs/evidence/case$i"; mkdir -p "$dir"; : > "$dir/README.md"
  while IFS= read -r line; do
    if [ "$line" = "%%NEXT README%%" ]; then
      i=$((i + 1)); dir="$d/docs/evidence/case$i"; mkdir -p "$dir"; : > "$dir/README.md"
      continue
    fi
    printf '%s\n' "$line" >> "$dir/README.md"
  done <<< "$body"

  for spec in "$@"; do
    name="${spec%%:*}"; plan="${spec##*:}"
    if [ "$plan" = "noplan" ]; then
      printf 'BEGIN;\n-- a suite that declares no plan at all\nselect 1;\nROLLBACK;\n' \
        > "$d/migrations/tests/$name"
    else
      printf 'BEGIN;\nselect plan(%s);\nselect pass(1);\nROLLBACK;\n' "$plan" \
        > "$d/migrations/tests/$name"
    fi
  done

  out=$(scan "$d/docs/evidence" "$d/migrations/tests" "${EXPECT_FLOOR:-0}" 2>&1); rc=$?
  rm -rf "$d"

  if [ "$rc" -eq 0 ]; then got=GREEN; else got=RED; fi
  if [ "$got" = "$want" ]; then
    case_pass=$((case_pass + 1))
    printf '  ok   expected %-5s %s\n' "$want" "$title"
  else
    case_fail=$((case_fail + 1))
    printf '  FAIL expected %-5s got %-5s %s\n' "$want" "$got" "$title"
    printf '%s\n' "$out" | sed 's/^/       /'
  fi
}

run_selftest() {
  # The happy path, and the defect this detector exists for, in the same two cases.
  expect GREEN "a stated count that matches its suite's plan" \
    'The suite `migrations/tests/a.test.sql` asserts all of it in **62 pgTAP assertions**.' \
    a.test.sql:62
  expect RED "the master-shipments shape: a suite that outgrew its README (61 stated, plan 62)" \
    'The suite `migrations/tests/a.test.sql` asserts all of it in **61 pgTAP assertions**.' \
    a.test.sql:62

  # The real defect was WRAPPED across a line break. A line-at-a-time reader sees a filename
  # on one line and a number on the next and matches neither, so this is the shape that
  # matters most and it is pinned in both directions.
  expect RED "a stale count wrapped across a line break, exactly as the real one read" \
    '`domestic/migrations/tests/a.test.sql` asserts all of it in **61 pgTAP
assertions** on its own fixtures, before the seed.' \
    a.test.sql:62
  expect GREEN "the same wrapped count, matching" \
    '`domestic/migrations/tests/a.test.sql` asserts all of it in **62 pgTAP
assertions** on its own fixtures, before the seed.' \
    a.test.sql:62

  # Each spelling an evidence README actually uses, both ways. A form that stops being
  # recognised is a count that stops being checked, and nothing else here would say so.
  expect GREEN "the **N/N** form" \
    'Run against the seeded database: `migrations/tests/b.test.sql` **14/14**.' \
    b.test.sql:14
  expect RED "the **N/N** form, stale" \
    'Run against the seeded database: `migrations/tests/b.test.sql` **13/13**.' \
    b.test.sql:14
  expect RED "the **N/N** form recording a run that did not pass its own plan" \
    'Run against the seeded database: `migrations/tests/b.test.sql` **61/62**.' \
    b.test.sql:62
  expect GREEN "the **N assertions** form, no pgTAP in the phrase" \
    'The COM suite `migrations/tests/c.test.sql` covers the resolver in **79 assertions**.' \
    c.test.sql:79
  expect RED "the **N assertions** form, stale" \
    'The COM suite `migrations/tests/c.test.sql` covers the resolver in **78 assertions**.' \
    c.test.sql:79
  expect GREEN 'the unemphasised N-assertions form, no asterisks' \
    'The GST suite `migrations/tests/d.test.sql` went green at 48 assertions.' \
    d.test.sql:48
  expect RED 'the unemphasised N-assertions form, no asterisks, stale' \
    'The GST suite `migrations/tests/d.test.sql` went green at 47 assertions.' \
    d.test.sql:48

  # Resolution by basename, so a README may name the suite the way a reader would paste it.
  expect GREEN "a suite named by its repository path, resolved by basename" \
    'See `domestic/migrations/tests/a.test.sql` for the **62 assertions**.' \
    a.test.sql:62

  # The two ways the comparison itself can have nothing to compare, which must be loud and
  # not silently skipped: the suite was renamed away, or it declares no plan to read.
  expect RED "a README naming a suite that is not on disk" \
    'See `migrations/tests/renamed_away.test.sql` for the **30 assertions**.'
  expect RED "a suite that declares no plan(N) to compare against" \
    'See `migrations/tests/e.test.sql` for the **10 assertions**.' \
    e.test.sql:noplan

  # One stale README must not be masked by a correct one beside it, in either order.
  expect RED "a stale README in the directory after a correct one" \
    'The suite `migrations/tests/a.test.sql` asserts it in **62 pgTAP assertions**.
%%NEXT README%%
The suite `migrations/tests/b.test.sql` asserts it in **13 pgTAP assertions**.' \
    a.test.sql:62 b.test.sql:14
  expect RED "a stale README in the directory before a correct one" \
    'The suite `migrations/tests/b.test.sql` asserts it in **13 pgTAP assertions**.
%%NEXT README%%
The suite `migrations/tests/a.test.sql` asserts it in **62 pgTAP assertions**.' \
    a.test.sql:62 b.test.sql:14

  # Prose that states nothing checkable is not a failure. The second of these is the awk
  # loop's own termination: a paragraph that names a suite and gives no count advanced
  # `start` by zero before 9 Oct and hung the script forever rather than passing it.
  expect GREEN "an evidence README that names no suite at all" \
    'Fourteen screenshots, each paired with the rows behind it. 62 rows in all.'
  expect GREEN "a paragraph that names a suite and states no count" \
    'The fixtures for `migrations/tests/a.test.sql` are built by the seed, not by hand.' \
    a.test.sql:62

  # `**14 tests**` beside a pgTAP count is the real README's own shape: the vitest suite's
  # test count is not an assertion count and must not be compared to a plan.
  expect GREEN "an integration suite's **14 tests** beside a matching pgTAP count" \
    '`migrations/tests/a.test.sql` asserts all of it in **62 pgTAP assertions**, and
`packages/domain/tests/mas.integration.test.ts` runs the chain end to end in **14 tests**.' \
    a.test.sql:62

  # An evidence directory that is a screenshot drop with no README, which several are.
  expect GREEN "an evidence directory carrying no README" ''

  # The floor itself, both ways on the same tree: a tree stating no count is green with the
  # floor off and red with it on. The real run sets it, so a README reworded past the
  # detector's reach fails instead of printing a PASS over zero comparisons.
  EXPECT_FLOOR=1 expect RED "a tree that states no count at all, with the floor on" \
    'Fourteen screenshots, each paired with the rows behind it.'
  expect GREEN "the same tree with the floor off, as the selftest's own cases need" \
    'Fourteen screenshots, each paired with the rows behind it.'

  # THE FLOOR IS A MINIMUM COUNT, NOT A ZERO-CHECK, and this pair is the difference. A tree that
  # states ONE correct count passes a floor of 1 and fails a floor of 2, so the realistic accident
  # - one README sentence reworded out of the detector's reach while the others keep matching - is
  # caught. A zero-check would have printed PASS over it, which is the shape of the defect this
  # script was written for and then suffered itself for four days.
  EXPECT_FLOOR=2 expect RED "one correct count where the floor expects two: a count stopped being read" \
    '`migrations/tests/a.test.sql` asserts it in **62 assertions**.' \
    a.test.sql:62
  EXPECT_FLOOR=1 expect GREEN "the same tree at a floor of one, which it meets" \
    '`migrations/tests/a.test.sql` asserts it in **62 assertions**.' \
    a.test.sql:62

  printf '  selftest: %d passed, %d failed\n' "$case_pass" "$case_fail"
  [ "$case_fail" -eq 0 ] || return 1
  return 0
}

if [ "$selftest" -eq 1 ]; then
  run_selftest
  exit $?
fi

# FOUR is measured, not chosen: the four counts this repository's evidence READMEs state today are
# portal_projection 105, flt_fleet_management 76, mas_master_shipments 62 and
# ops10_invoice_draft_lifecycle 14, across 17 evidence directories of which 9 name a suite at all.
# Raise this the day a README gains a fifth; see scan() for why it may not be lowered to pass.
scan "$EVIDENCE_DIR" "$TESTS_DIR" 4
exit $?
