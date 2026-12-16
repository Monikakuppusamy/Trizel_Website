#!/bin/bash
# WHAT A REVERSE IS ALLOWED TO LEAVE BEHIND, and how the rehearsal checks that. Sourced, never run.
#
#   source scripts/lib/declared-tolerance.sh
#
#   read_declared  <reverse.sql> <residue-out> <rls-out> [<over-out>]
#                                                          enum labels + RLS tables it declares, and
#                                                          (optional) the privileges its 2d over-revokes
#   read_leaves    <reverse.sql> <carriers-out>            objects it ALTERS BUT DOES NOT OWN
#   explained      "<diff line>" <residue> <rls> [<over>]   the combined mode's per-line rule
#   unexplained_lines <diff> <residue> <rls> [<over>]       the changed lines of a diff that no declaration explains
#   overrevoked_unrestored <diff> <over>                   declared privileges still baseline-only in a diff
#   remedy_unexpected      <diff> <lost>                   what a remedy changed beyond restoring <lost>
#   reapply_unexpected     <diff> <lost>                   what a re-apply lacks beyond what the reverse removed
#   reverse_vs_baseline <baseline> <reversed> <reverse.sql> <workprefix> [rls]
#                                                          plt05's comparison of the reverse with the baseline
#   reapply_vs_first <applied> <reapplied> <lost> <workprefix>
#                                                          plt05's comparison of the second apply with the first
#   rls_lost       <before> <after>                        tables that lost row level security
#   declared_check <before> <reversed> <applied> <reverse.sql> <workprefix>
#                                                          the per-file mode's whole comparison
#   declared_mutations <same arguments>                    --self-test: prove it can go red
#
# WHY IT IS A LIBRARY. The first two functions lived in apply-reverse-rehearsal.sh. The rehearsal
# needs this against a live database and lib/declared-tolerance.test.sh needs it against crafted
# fingerprints with no database at all, and two copies of a tolerance drift. A drifted tolerance
# does not fail, it forgives something, which is the one direction this check is not allowed to be
# wrong in. Same reason lib/schema-dump.sh is one copy that both its callers source.
#
# THE DECLARATIONS, all read out of the reverse's OWN header and never from REVERSE.sql, so a
# per-file run cannot tolerate more than that one migration said about itself:
#
#   `<type> += '<label>'`                       enum labels it cannot take back (postgres has no
#                                               DROP VALUE)
#   `public.<t> RLS stays enabled`              a platform table it left RLS-enabled, by decision
#   `leaves public.<o> [verbs] <- <migration>`  an object it ALTERS BUT DOES NOT OWN, which an
#                                               earlier migration's reverse removes, not this one's
#
# The first two were forgiven before this file existed. The third is the one the per-file mode could
# not forgive: an alter-only migration owns nothing, so its reverse is an honest no-op and the
# fingerprint cannot come back, which made the walk red by construction for every migration of that
# kind. lib/declared-residue.awk is the object-level comparison for it and
# lib/declared-residue.test.sh proves that half on its own; this file is the wiring, and the wiring
# has one job the awk cannot do.
#
# ROW LEVEL SECURITY IS NEVER FORGIVEN WHEN LOST. A TABLES line carries rls_enabled and rls_forced,
# so for a DECLARED carrier the awk would excuse any change to that line, a protection lost included,
# and `alter table t disable row level security` is recognised by the generator as an alteration of t
# and so would declare it. Replacing the old comparison wholesale would therefore have turned a red
# into a green on the one transition a rollback must never be wrong in. rls_lost() below is checked
# on EVERY table, declared or not, carrier or not, and the old directional rule in explained() is
# kept for the declared RLS tables the awk does not see as carriers.
#
# THE REVERSE'S OWN CONDUCT. A declaration says what the FILE leaves behind and the awk cannot tell who
# took a line away, so it forgave every line that hangs off a declared object, a column the reverse
# dropped without the file ever touching it included. _dt_conduct() compares three fingerprints
# (before the file, after it, after its reverse) and refuses a line that the reverse removed although
# it stood both before and after, a line it added although it stood in neither, and an object it
# destroyed although the file kept it (a column the file retyped, a function it redefined).
# Nothing declared can excuse any of the three.
#
# TWO THINGS THE FINGERPRINT NEEDS DONE TO IT BEFORE THE AWK CAN READ IT, both applied to both sides so
# neither can hide a difference: the blank line an empty section is dumped as is dropped, and a
# multi-line constraint definition is folded back onto its record (_dt_fold). A table or view that
# vanishes or appears is never residue, and the failure names it (_dt_relations).
#
# bash 3.2 (macOS) throughout: no mapfile, no associative arrays, and no "${arr[@]}" on an array
# that may be empty under `set -u`.
_DT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Both declared sets, read out of whichever reverse is being rehearsed. Kept in one function so
# the combined and per-file modes cannot drift apart on what they are willing to forgive.
#   $1 = the reverse .sql to read    $2 = enum residue outfile    $3 = declared-RLS outfile
read_declared() {
  grep -oE "^--     [a-z_]+ \+= '[^']+'" "$1" \
    | sed -E "s/^--     ([a-z_]+) \+= '(.*)'\$/\1|\2/" | sort > "$2"
  grep -oE "^--     public\.[a-z_0-9]+ RLS stays enabled" "$1" \
    | sed -E "s/^--     (public\.[a-z_0-9]+) RLS stays enabled\$/\1/" | sort > "$3"
  # TRZ-198 · the table privileges the reverse's 2d revokes even where the baseline already held them,
  # as `grantee|schema.table|PRIVILEGE`, the exact shape of a TABLE GRANTS line in the fingerprint.
  # Optional fourth argument, so the per-file caller is unchanged.
  if [ -n "${4:-}" ]; then
    grep -oE "^--     public\.[a-z_0-9]+ [a-z_]+ [A-Z]+ over-revoked" "$1" \
      | sed -E "s/^--     (public\.[a-z_0-9]+) ([a-z_]+) ([A-Z]+) over-revoked\$/\2|\1|\3/" | sort -u > "$4" || true
  fi
}

# The objects a reverse declares it ALTERS BUT DOES NOT OWN, one bare name per line (no `public.`),
# which is the form lib/declared-residue.awk compares against.
#   $1 = the reverse .sql to read    $2 = carriers outfile
read_leaves() {
  grep -oE "^--   leaves public\.[a-z_0-9]+ \[" "$1" \
    | sed -E 's/^--   leaves public\.([a-z_0-9]+) \[$/\1/' | sort -u > "$2"
}

# Does this reverse say it has nothing to drop? The generator writes the phrase into line 1 of
# exactly the files whose every section is empty, and the awk turns it into a claim it then checks:
# a reverse that says NOTHING TO DROP must have changed nothing at all.
reverse_is_noop() { head -1 "$1" | grep -q 'NOTHING TO DROP'; }

# One diff line, against the declared sets. Returns 0 when the line is explained.
#   $1 = the raw diff line ("< payload" / "> payload")   $2 = enum residue   $3 = declared RLS
explained() {
  local _line="$1" _residue="$2" _rls="$3" _over="${4:-}" _payload="${1:2}" _side="${1:0:1}" _t _rt _op
  # the COUNTS line moves by exactly the enum residue, which is the same fact stated once more
  case "$_payload" in enum_labels=*) return 0 ;; esac
  if [ "$_side" = ">" ]; then
    # an enum label line looks like: public.<type>|<sortorder>|<label>
    _t=$(printf '%s' "$_payload" | sed -nE 's/^public\.([a-z_]+)\|[0-9.]+\|(.*)$/\1|\2/p')
    [ -n "$_t" ] && grep -qxF "$_t" "$_residue" && return 0
    # TABLES line: schema.name|relkind|rls_enabled|rls_forced. After the reverse a declared
    # table is RLS-ON and never FORCED. Matching `true|false` and nothing else is what keeps
    # this from excusing a relforcerowsecurity change nobody declared.
    _rt=$(printf '%s' "$_payload" | sed -nE 's/^(public\.[a-z_0-9]+)\|.\|true\|false$/\1/p')
    [ -n "$_rt" ] && grep -qxF "$_rt" "$_rls" && return 0
  else
    # ... and OFF at the baseline. The reverse transition is deliberately NOT matched here, so a
    # rehearsal that ends with LESS row level security than it started with still goes red.
    _rt=$(printf '%s' "$_payload" | sed -nE 's/^(public\.[a-z_0-9]+)\|.\|false\|false$/\1/p')
    [ -n "$_rt" ] && grep -qxF "$_rt" "$_rls" && return 0
    # TRZ-198 · a TABLE-level privilege the baseline held and the reverse removed, tolerated only when the
    # header names that exact grantee, table and privilege, and only on THIS side: a privilege the reverse
    # ADDS, or one it takes from a table nobody named, is still a difference. The pattern has no dot after
    # the table name, so a COLUMN GRANTS line (schema.table.column) can never match it.
    if [ -n "$_over" ]; then
      _op=$(printf '%s' "$_payload" | sed -nE 's/^([a-z_]+\|public\.[a-z_0-9]+\|[A-Z]+)$/\1/p')
      [ -n "$_op" ] && grep -qxF "$_op" "$_over" && return 0
    fi
  fi
  return 1
}

# Every changed line of a `diff baseline reversed` that no declaration explains, one per line in diff order, and nothing
# when the reverse left behind exactly what its header says. It is `explained` applied to each line of the diff, the
# rule apply-reverse-rehearsal.sh applies inline, as a function so that reverse_vs_baseline and the property test run
# the same lines. plt05-reference-rehearsal.sh runs the same REVERSE.sql against three migrations and used to keep a
# copy of that loop which knew the enum labels and nothing else, so where the bridge holds the privileges 2d removes it
# reported them as differences nothing explained. A copy of a tolerance does not fail when it drifts, it forgives or
# refuses the wrong thing. The caller counts, caps and words the report.
#   $1 = a `diff baseline reversed` output   $2 = enum residue   $3 = declared RLS   $4 = declared over-revoked (optional)
unexplained_lines() {
  local _l
  while IFS= read -r _l; do
    case "$_l" in '<'*|'>'*) ;; *) continue ;; esac
    explained "$_l" "$2" "$3" "${4:-}" || printf '%s\n' "$_l"
  done < "$1"
  return 0
}

# TRZ-198 · which DECLARED over-revoked privileges are missing in this diff against the baseline? One
# `grantee|schema.table|PRIVILEGE` per line. Used twice by the rehearsal: on `diff baseline reversed` it is
# the set the reverse really removed (so nothing is claimed for a privilege the baseline never held), and
# on `diff baseline remedied` it is the set the remedy failed to put back. Only a baseline-only line (`<`)
# that is itself declared counts: an undeclared difference is the main comparison's business, and a line on
# the added side is not a privilege that went missing.
#   $1 = a `diff baseline <other>` output    $2 = the declared over-revoked file read_declared wrote
overrevoked_unrestored() {
  local _l
  while IFS= read -r _l; do
    case "$_l" in '<'*) ;; *) continue ;; esac
    grep -qxF -e "${_l:2}" "$2" && printf '%s\n' "${_l:2}"
  done < "$1"
  return 0
}

# TRZ-198 · after the remedy, did the bridge change ANYTHING other than put back what the reverse removed?
# Prints every line of `diff reversed remedied` that is not an added-side line naming one of the privileges
# that was really lost. A bridge that also grants something the baseline never held is reported here, and
# so is one that removes something.
#   $1 = `diff reversed remedied` output    $2 = the privileges really lost (overrevoked_unrestored on
#        `diff baseline reversed`)
remedy_unexpected() {
  local _l
  while IFS= read -r _l; do
    case "$_l" in '<'*|'>'*) ;; *) continue ;; esac
    if [ "${_l:0:1}" = ">" ] && grep -qxF -e "${_l:2}" "$2"; then continue; fi
    printf '%s\n' "$_l"
  done < "$1"
  return 0
}

# After a reverse that removed declared privileges the baseline held, and the migrations applied a second time, the
# second apply lacks exactly those: what the migrations grant does not include them, the bridge is what grants them.
# So the first apply and the second differ by those lines and by nothing else, and this prints every line of
# `diff applied reapplied` that is not a baseline-only line (`<`, the first apply had it) naming one of the privileges
# really lost. A re-apply that also loses something else, or gains anything, is reported. It is remedy_unexpected's
# mirror image: that one allows the added side because a remedy puts privileges back, this one the removed side.
#   $1 = `diff applied reapplied` output    $2 = the privileges really lost (overrevoked_unrestored on `diff baseline reversed`)
reapply_unexpected() {
  local _l
  while IFS= read -r _l; do
    case "$_l" in '<'*|'>'*) ;; *) continue ;; esac
    if [ "${_l:0:1}" = "<" ] && grep -qxF -e "${_l:2}" "$2"; then continue; fi
    printf '%s\n' "$_l"
  done < "$1"
  return 0
}

# plt05-reference-rehearsal.sh's comparison of the reverse with the baseline, as a function so that the property test
# runs the very lines the script does and not a copy of them. It reads the declarations out of <reverse.sql>, diffs the
# two fingerprints and sorts every changed line into explained and not. Sets
#   CMP_LABELS CMP_RLS CMP_OVER   how many enum labels, RLS tables and over-revoked privileges the header declares
#   CMP_LOST                      how many of those privileges the baseline held and the reverse removed
#   CMP_EXPLAINED                 how many changed lines the declarations explain
#   CMP_UNEXPLAINED               how many changed lines nothing declared explains, -1 when it could not be counted
# and writes <workprefix>-lost.txt and <workprefix>-unexplained.txt, in diff order. Returns 0 only when nothing is
# unexplained, and a comparison that could not be made is not 0: a fingerprint that is missing or empty (a dump that
# failed, since every real one opens with its section headers) or a work prefix that cannot be written is refused with
# the counters at -1. The enum labels and the over-revoked privileges are tolerated. The declared RLS flags are NOT,
# unless the fifth argument says "rls": three migrations that enable row level security on no platform table have no
# use for the class, and a tolerance a run cannot need is one a regression can hide in.
#   $1 = fingerprint of the baseline   $2 = fingerprint after the reverse   $3 = the reverse .sql   $4 = workprefix
#   $5 = "rls" to tolerate the declared RLS flags as well (optional)
# shellcheck disable=SC2034  # the CMP_* variables are outputs, read by the caller
reverse_vs_baseline() {
  local _w="$4" _rls _rc=0
  CMP_LABELS=0; CMP_RLS=0; CMP_OVER=0; CMP_LOST=0; CMP_EXPLAINED=0; CMP_UNEXPLAINED=-1
  [ -s "$1" ] && [ -s "$2" ] || return 2
  : > "$_w-diff.txt" || return 2
  read_declared "$3" "$_w-residue.txt" "$_w-rls.txt" "$_w-over.txt"
  CMP_LABELS=$(wc -l < "$_w-residue.txt" | tr -d ' ')
  CMP_RLS=$(wc -l < "$_w-rls.txt" | tr -d ' ')
  CMP_OVER=$(wc -l < "$_w-over.txt" | tr -d ' ')
  _rls="$_w-rls.txt"
  if [ "${5:-}" != "rls" ]; then : > "$_w-rls-none.txt"; _rls="$_w-rls-none.txt"; fi
  diff "$1" "$2" > "$_w-diff.txt" || _rc=$?
  [ "$_rc" -le 1 ] || return 2
  overrevoked_unrestored "$_w-diff.txt" "$_w-over.txt" > "$_w-lost.txt"
  CMP_LOST=$(wc -l < "$_w-lost.txt" | tr -d ' ')
  unexplained_lines "$_w-diff.txt" "$_w-residue.txt" "$_rls" "$_w-over.txt" > "$_w-unexplained.txt"
  CMP_UNEXPLAINED=$(wc -l < "$_w-unexplained.txt" | tr -d ' ')
  CMP_EXPLAINED=$(( $(grep -c '^[<>]' "$_w-diff.txt" || true) - CMP_UNEXPLAINED ))
  [ "$CMP_UNEXPLAINED" -eq 0 ]
}

# The second half of plt05's cycle: the migrations applied again onto what the reverse left. The second apply may lack
# the declared privileges the reverse removed, because none of the migrations grants them (the bridge does), and nothing
# else. Sets
#   CMP_REAPPLY_DIFF         how many lines differ between the two applies, -1 when they could not be compared
#   CMP_REAPPLY_UNEXPECTED   how many of those are not a privilege the reverse really removed, -1 when not countable
# and writes <workprefix>-reapply-unexpected.txt. Returns 0 only when there are none, so an identical schema is the case
# with nothing missing, and a comparison that could not be made is not 0 (a fingerprint that is missing or empty, or a work
# prefix that cannot be written, as for reverse_vs_baseline). A lost-privileges file that is missing or empty excuses
# nothing.
#   $1 = fingerprint after the first apply   $2 = fingerprint after the second   $3 = the privileges the reverse really
#   removed (<workprefix>-lost.txt of reverse_vs_baseline)   $4 = workprefix
# shellcheck disable=SC2034  # the CMP_* variables are outputs, read by the caller
reapply_vs_first() {
  local _w="$4" _rc=0
  CMP_REAPPLY_DIFF=-1; CMP_REAPPLY_UNEXPECTED=-1
  [ -s "$1" ] && [ -s "$2" ] || return 2
  : > "$_w-reapply-diff.txt" || return 2
  diff "$1" "$2" > "$_w-reapply-diff.txt" || _rc=$?
  [ "$_rc" -le 1 ] || return 2
  CMP_REAPPLY_DIFF=$(grep -c '^[<>]' "$_w-reapply-diff.txt" || true)
  reapply_unexpected "$_w-reapply-diff.txt" "$3" > "$_w-reapply-unexpected.txt"
  CMP_REAPPLY_UNEXPECTED=$(wc -l < "$_w-reapply-unexpected.txt" | tr -d ' ')
  [ "$CMP_REAPPLY_UNEXPECTED" -eq 0 ]
}

# Tables that LOST row level security between two fingerprints: enabled and no longer, or forced and
# no longer. One `table<TAB>what` line each. Not a function of any declaration, deliberately.
#   $1 = fingerprint before    $2 = fingerprint after (blank lines already stripped)
rls_lost() {
  awk -F'|' '
    /^── / { in_t = ($0 ~ /^── TABLES/); next }
    !in_t || NF < 4 { next }
    FILENAME == ARGV[1] { en[$1] = $3; fo[$1] = $4; next }
    ($1 in en) {
      if (en[$1] == "true" && $3 == "false") printf "%s\trow level security was disabled\n", $1
      if (fo[$1] == "true" && $4 == "false") printf "%s\trow level security is no longer forced\n", $1
    }
  ' "$1" "$2"
}

# Fold the continuation lines of a multi-line CONSTRAINTS definition back onto their record, reading
# stdin and writing stdout. pg_get_constraintdef puts a CASE expression on several lines, the dump is
# line-oriented, and so a CHECK like `CASE WHEN channel = 'whatsapp' THEN ... ELSE ... END` arrives as
# five lines of which only the first has a table in front of it. The awk reads a line as
# `schema.table|name|definition`, so the first line had a carrier and the other four had none:
# a declared object's own constraint could never be tolerated, and the four stray lines were
# reported as undeclared leftovers. Measured on the full domestic schema (15 Oct 2026): two such
# constraints, eight stray lines, and no other section has a line that is not shaped like its
# record. Both fingerprints go through this, so the folding cannot hide a difference, only keep one
# constraint to one line, which is also what the COUNTS line counts.
_dt_fold() {
  awk '
    function flush() { if (held != "") { print held; held = "" } }
    /^── /                                        { flush(); in_c = ($0 ~ /^── CONSTRAINTS/); print; next }
    !in_c                                         { print; next }
    $0 ~ /^[A-Za-z_0-9]+\.[^|]+\|[^|]+\|/          { flush(); held = $0; next }
    held != ""                                    { sub(/^[ \t]+/, ""); held = held " " $0; next }
                                                  { print }
    END                                           { flush() }
  '
}

# What the REVERSE did, as opposed to what the file did. Three fingerprints: before the file (B), after
# the file applied (P), after its reverse (R). The file moved the schema from B towards P, and a
# reverse can only honestly move it back. Two rules, one about LINES and one about OBJECTS, because
# each catches what the other cannot:
#
#   LINES    for every line, R's count has to lie between B's and P's: fully undone (R = B), left alone
#            (R = P), or anything in between. Below both, the reverse REMOVED a line that stood before
#            the file and after it. Above both, it ADDED a line that stood in neither state.
#   OBJECTS  an object the file KEPT (it stands in B and in P, though the file may have altered it: a
#            column's type, a function's body, a constraint's definition) must still stand in R, or the
#            reverse DESTROYED it. The line rule cannot see this: a column the file retyped has a line in
#            B and a different line in P, so deleting the column puts R at zero for both, inside both
#            intervals. dom078 is the case: its `drop type ... cascade` takes the column typed with the
#            enum, and with it the data.
#
# The declarations cannot excuse either, because they say what the FILE leaves behind, and the awk
# cannot tell who took a line away: a declared table's lines are forgiven whoever removed them, so a
# reverse that dropped an unrelated column of a declared table passed. The COUNTS section is exempt
# from the line rule, since a count is derived and a partial undo legitimately lands on a value that is
# neither B's nor P's; the awk reconciles the counts against the lines instead.
#
# An object's identity is its line up to the attributes that may legitimately change: schema.table.column
# for a column, table|name for a constraint, index, policy or trigger, the name for a table, view or
# function (whose signature is part of it). Enum labels, grants and schemas are their own identity.
# One `<verb><TAB><section><TAB><line>` per violation, with DESTROYED reported once per object.
#   $1 = B   $2 = P   $3 = R    (blank lines stripped, constraints folded)
_dt_conduct() {
  awk '
    function ident(sec, line,   f) {
      split(line, f, "|")
      if (sec == "COLUMNS" || sec == "TABLES" || sec == "VIEWS" || sec == "FUNCTIONS" || sec == "SEQUENCES") return f[1]
      if (sec == "CONSTRAINTS" || sec == "INDEXES" || sec == "POLICIES" || sec == "TRIGGERS") return f[1] "|" f[2]
      return ""
    }
    FNR == 1 { fileno++ }
    /^── /   { sec = $2; next }
    sec == "COUNTS" || $0 == "" { next }
    {
      k = sec SUBSEP $0; seen[k] = 1
      if (fileno == 1) cb[k]++; else if (fileno == 2) cp[k]++; else cr[k]++
      id = ident(sec, $0)
      if (id != "") {
        ik = sec SUBSEP id; idseen[ik] = 1
        if (fileno == 1) ib[ik]++; else if (fileno == 2) ip[ik]++; else ir[ik]++
        lineid[k] = ik
      }
    }
    END {
      for (ik in idseen) {
        if (ib[ik] > 0 && ip[ik] > 0 && ir[ik] + 0 == 0) {
          destroyed[ik] = 1
          split(ik, f, SUBSEP); printf "DESTROYED\t%s\t%s\n", f[1], f[2]
        }
      }
      for (k in seen) {
        if ((k in lineid) && (lineid[k] in destroyed)) continue
        b = cb[k] + 0; p = cp[k] + 0; r = cr[k] + 0
        lo = (b < p ? b : p); hi = (b < p ? p : b)
        split(k, f, SUBSEP)
        if (r < lo)      printf "REMOVED\t%s\t%s\n", f[1], f[2]
        else if (r > hi) printf "ADDED\t%s\t%s\n", f[1], f[2]
      }
    }
  ' "$1" "$2" "$3"
}

# The names of the relations (tables, views) in a fingerprint, sorted, one per line.
#   $1 = fingerprint (blank lines already stripped)
_dt_relations() {
  awk -F'|' '/^── / { in_t = ($0 ~ /^── TABLES/); next } in_t && NF >= 4 { print $1 }' "$1" | sort -u
}

# The comparison itself, given the three declarations as files. Sets
#   DECL_FAILS      how many things are wrong (0 = the reverse left behind exactly what it declared)
#   DECL_TOLERATED  how many fingerprint lines the declarations excused
#   DECL_NOOP       1 when the reverse says NOTHING TO DROP
# and writes the wrong things, one per line and sorted, to <workprefix>-failures.txt.
#
# Four ways to be wrong, and the awk reports four of them as records:
#   UNTOLERATED  a line the reverse left behind (or took too much of) that no declaration covers
#   UNWITNESSED  a declaration nothing in the fingerprint backs: an over-broad list is how a real
#                leftover hides, so this is as much a failure as an undeclared line
#   COUNTS       the fingerprint's own tally moved by something other than the tolerated lines
#   NOOP         a reverse that says it drops nothing, and changed something
# plus two that are this file's and not the awk's, both about protection and both beyond any
# declaration: RLS LOST, and the reverse's own conduct (REVERSE DESTROYED / REMOVED / ADDED).
#
#   $1 before  $2 after-the-reverse  $3 after-the-apply  $4 reverse.sql  $5 workprefix
#   $6 enum residue file  $7 declared-RLS file  $8 carriers file
_declared_run() {
  local _before="$1" _after="$2" _applied="$3" _rf="$4" _w="$5" _res="$6" _rls="$7" _car="$8"
  local _noop=0 _nc=0 _k _a _b _c _side _verdict="" _t _what _rel=0
  DECL_FAILS=0; DECL_TOLERATED=0; DECL_NOOP=0
  : > "$_w-failures.txt"

  if reverse_is_noop "$_rf"; then
    _noop=1; DECL_NOOP=1
    _nc=$(diff "$_applied" "$_after" | grep -c '^[<>]')
  fi

  # An empty section is dumped as one blank line, so a section that goes from empty to populated
  # (or back) is a blank line appearing or vanishing. It is not an object and no declaration can
  # name it, which would make the first column-level grant in a database an undeclared leftover.
  # A multi-line constraint definition is folded to one line for the reason _dt_fold gives.
  grep -v '^$' "$_before"  | _dt_fold > "$_w-b.txt"
  grep -v '^$' "$_after"   | _dt_fold > "$_w-a.txt"
  grep -v '^$' "$_applied" | _dt_fold > "$_w-p.txt"

  awk -f "$_DT_DIR/declared-residue.awk" \
      -v before="$_w-b.txt" -v after="$_w-a.txt" \
      -v carriers="$_car" -v labels="$_res" \
      -v noop="$_noop" -v noop_changed="$_nc" > "$_w-records.txt" 2> "$_w-awk.err"

  while IFS=$'\t' read -r _k _a _b _c; do
    case "$_k" in
      TOLERATED) DECL_TOLERATED=$((DECL_TOLERATED + _a)) ;;
      VERDICT)   _verdict="$_a" ;;
      UNTOLERATED)
        # _a is the side (+ present after the reverse, - present before it), _b the section.
        if [ "$_a" = "+" ]; then _side=">"; else _side="<"; fi
        # The awk has no notion of a declared RLS table that is not also a carrier, and no notion of
        # direction. This is the rule it never gets to see, and it only applies to a TABLES line.
        if [ "$_b" = "TABLES" ] && explained "$_side $_c" /dev/null "$_rls"; then
          DECL_TOLERATED=$((DECL_TOLERATED + 1))
        else
          DECL_FAILS=$((DECL_FAILS + 1)); printf '%s %s\n' "$_side" "$_c" >> "$_w-failures.txt"
        fi ;;
      UNWITNESSED)
        DECL_FAILS=$((DECL_FAILS + 1))
        printf 'UNWITNESSED %s %s: declared in the header, and nothing in the fingerprint backs it\n' \
          "$_a" "$_b" >> "$_w-failures.txt" ;;
      COUNTS)
        DECL_FAILS=$((DECL_FAILS + 1))
        printf 'COUNTS %s moved by %s, the tolerated lines account for %s\n' \
          "$_a" "$_b" "$_c" >> "$_w-failures.txt"
        case "$_a" in tables|views) _rel=1 ;; esac ;;
      NOOP)
        DECL_FAILS=$((DECL_FAILS + 1))
        printf 'NOOP the reverse says NOTHING TO DROP and changed %s fingerprint lines\n' \
          "$_a" >> "$_w-failures.txt" ;;
    esac
  done < "$_w-records.txt"

  # A check that cannot report is indistinguishable from one that found nothing.
  if [ -z "$_verdict" ]; then
    DECL_FAILS=$((DECL_FAILS + 1))
    printf 'the tolerance check produced no verdict: %s\n' "$(head -1 "$_w-awk.err")" >> "$_w-failures.txt"
  fi

  while IFS=$'\t' read -r _t _what; do
    [ -n "$_t" ] || continue
    DECL_FAILS=$((DECL_FAILS + 1))
    printf 'RLS LOST %s: %s\n' "$_t" "$_what" >> "$_w-failures.txt"
  done < <(rls_lost "$_w-b.txt" "$_w-a.txt")

  # The reverse's own conduct, which no declaration can excuse (see _dt_conduct).
  while IFS=$'\t' read -r _k _a _b; do
    [ -n "$_k" ] || continue
    DECL_FAILS=$((DECL_FAILS + 1))
    case "$_k" in
      DESTROYED) printf 'REVERSE DESTROYED %s: the file kept it (at most altered it) and the reverse took it away: %s\n' "$_a" "$_b" >> "$_w-failures.txt" ;;
      REMOVED)   printf 'REVERSE REMOVED %s: it stood before the file and after it, so the file never touched it: %s\n' "$_a" "$_b" >> "$_w-failures.txt" ;;
      *)         printf 'REVERSE ADDED %s: it stood neither before the file nor after it: %s\n' "$_a" "$_b" >> "$_w-failures.txt" ;;
    esac
  done < <(_dt_conduct "$_w-b.txt" "$_w-p.txt" "$_w-a.txt" | sort)

  # A table or view that appeared or vanished is never residue, and the awk can only say THAT the
  # tally moved, not WHICH relation. Name them, because "views moved by -1" sends a person looking
  # for a needle: it is what a reverse looks like when a drop ... cascade takes a view the file did
  # not own, and the view is simply gone.
  if [ "$_rel" -eq 1 ]; then
    _dt_relations "$_w-b.txt" > "$_w-rel-b.txt"; _dt_relations "$_w-a.txt" > "$_w-rel-a.txt"
    while IFS= read -r _t; do
      [ -n "$_t" ] && printf 'RELATION GONE %s: it existed before the file and does not after its reverse\n' "$_t" >> "$_w-failures.txt"
    done < <(comm -23 "$_w-rel-b.txt" "$_w-rel-a.txt")
    while IFS= read -r _t; do
      [ -n "$_t" ] && printf 'RELATION LEFT BEHIND %s: the reverse did not take it off\n' "$_t" >> "$_w-failures.txt"
    done < <(comm -13 "$_w-rel-b.txt" "$_w-rel-a.txt")
  fi

  sort "$_w-failures.txt" -o "$_w-failures.txt"
}

# Read the three declarations out of $4 and compare. Also sets what it read, so the caller can say it:
#   DECL_LABELS enum labels   DECL_RLS RLS tables   DECL_OBJECTS altered-not-owned objects
#   $1 before  $2 after-the-reverse  $3 after-the-apply  $4 reverse.sql  $5 workprefix
# shellcheck disable=SC2034  # DECL_LABELS and DECL_RLS are outputs, read by the caller
declared_check() {
  local _before="$1" _after="$2" _applied="$3" _rf="$4" _w="$5" _raw
  read_declared "$_rf" "$_w-residue.txt" "$_w-rls.txt"
  read_leaves "$_rf" "$_w-carriers.txt"
  DECL_LABELS=$(wc -l < "$_w-residue.txt" | tr -d ' ')
  DECL_RLS=$(wc -l < "$_w-rls.txt" | tr -d ' ')
  DECL_OBJECTS=$(wc -l < "$_w-carriers.txt" | tr -d ' ')
  _declared_run "$_before" "$_after" "$_applied" "$_rf" "$_w" \
                "$_w-residue.txt" "$_w-rls.txt" "$_w-carriers.txt"
  # Counted, not trusted: the generator's header is what this reads, and a declaration the reader
  # cannot parse would otherwise shrink the tolerance without saying why.
  _raw=$(grep -c '^--   leaves ' "$_rf")
  if [ "$_raw" -ne "$DECL_OBJECTS" ]; then
    DECL_FAILS=$((DECL_FAILS + 1))
    printf 'the header declares %s altered-not-owned objects and only %s could be read\n' \
      "$_raw" "$DECL_OBJECTS" >> "$_w-failures.txt"
    sort "$_w-failures.txt" -o "$_w-failures.txt"
  fi
}

# --self-test, the half the table-withholding sabotage cannot reach: prove the tolerance can go red.
# Run on a file whose declared_check came back clean, so every declaration is known to be witnessed,
# which is what makes both mutations decisive:
#   withhold one declared object   its lines become UNDECLARED, so it must fail and name the object
#   invent one declared object     nothing backs it, so it must fail as UNWITNESSED, naming it
# The object withheld is never one that is ALSO a declared RLS table: the directional rule would
# still excuse that one's TABLES line, so withholding it proves nothing and would be reported as a
# broken self-test when the tolerance is in fact behaving.
# Sets DECL_MUTATIONS (how many ran) and DECL_MUTATIONS_BAD (how many did not go red). Leaves the
# DECL_* of the real check as it found them.
#   same arguments as declared_check, and declared_check must have run first with the same $5
declared_mutations() {
  local _before="$1" _after="$2" _applied="$3" _rf="$4" _w="$5" _x
  local _s_fails="$DECL_FAILS" _s_tol="$DECL_TOLERATED" _s_noop="$DECL_NOOP"
  DECL_MUTATIONS=0; DECL_MUTATIONS_BAD=0
  [ -s "$_w-carriers.txt" ] || return 0

  _x=$(awk 'FILENAME == ARGV[1] { rls[$0] = 1; next } !(("public." $0) in rls) { print; exit }' \
         "$_w-rls.txt" "$_w-carriers.txt")
  if [ -n "$_x" ]; then
    grep -vxF "$_x" "$_w-carriers.txt" > "$_w-m1-carriers.txt"
    _declared_run "$_before" "$_after" "$_applied" "$_rf" "$_w-m1" \
                  "$_w-residue.txt" "$_w-rls.txt" "$_w-m1-carriers.txt"
    DECL_MUTATIONS=$((DECL_MUTATIONS + 1))
    if [ "$DECL_FAILS" -gt 0 ] && grep -qF "$_x" "$_w-m1-failures.txt"; then
      echo "    SELF-TEST: withholding the declaration of public.$_x went red, and named it"
    else
      echo "    ← SELF-TEST BROKEN: withholding the declaration of public.$_x did NOT go red"
      DECL_MUTATIONS_BAD=$((DECL_MUTATIONS_BAD + 1))
    fi
  fi

  _x="__selftest_object_nobody_altered__"
  { cat "$_w-carriers.txt"; echo "$_x"; } > "$_w-m2-carriers.txt"
  _declared_run "$_before" "$_after" "$_applied" "$_rf" "$_w-m2" \
                "$_w-residue.txt" "$_w-rls.txt" "$_w-m2-carriers.txt"
  DECL_MUTATIONS=$((DECL_MUTATIONS + 1))
  if [ "$DECL_FAILS" -gt 0 ] && grep -qF "$_x" "$_w-m2-failures.txt"; then
    echo "    SELF-TEST: declaring an object nothing altered went red, as unwitnessed"
  else
    echo "    ← SELF-TEST BROKEN: declaring an object nothing altered did NOT go red"
    DECL_MUTATIONS_BAD=$((DECL_MUTATIONS_BAD + 1))
  fi

  DECL_FAILS="$_s_fails"; DECL_TOLERATED="$_s_tol"; DECL_NOOP="$_s_noop"
}
