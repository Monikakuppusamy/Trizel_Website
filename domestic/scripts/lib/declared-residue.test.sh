#!/usr/bin/env bash
# Property test for declared-residue.awk, on crafted fingerprints rather than a live database.
#
# WHY IT EXISTS · the awk is a TOLERANCE, and a tolerance is worth exactly what its tightest end is
# worth. Arguing about regex shapes is how both halves of the RLS tolerance were nearly shipped on
# reasoning alone; the same mistake here would be worse, because this one decides whether a real
# leftover in a rollback is reported or waved through. So the negatives are the point: four of the
# cases below are things that must FAIL, and a change that makes any of them pass has broken the
# contract even if the whole per-file walk still goes green.
#
#   bash scripts/lib/declared-residue.test.sh
#
# No database, no migrations, runs in under a second.
set -uo pipefail
cd "$(dirname "$0")"
AWK_F="declared-residue.awk"
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
pass=0; fail=0

# A fingerprint, in the real sections and the real line shapes schema-snapshot.sh emits.
# macOS ships bash 3.2, where `"${ARR[@]}"` on an EMPTY array under `set -u` is an unbound
# variable rather than nothing at all. Same family as the missing `mapfile` that stopped the
# per-file rehearsal running on a Mac at all. So every array is emitted through this.
emit() { [ "$#" -eq 0 ] || printf '%s\n' "$@"; }
n_() { printf '%s' "$#"; }

fp() {
  local out="$1"; shift
  { printf '── SCHEMAS\npublic\n'
    printf '── TABLES (schema.name|relkind|rls_enabled|rls_forced)\n'; emit ${TABLES[@]+"${TABLES[@]}"}
    printf '── COLUMNS (schema.table.column|ordinal|type|nullable|default)\n'; emit ${COLUMNS[@]+"${COLUMNS[@]}"}
    printf '── CONSTRAINTS (schema.table|name|definition)\n'; emit ${CONSTRAINTS[@]+"${CONSTRAINTS[@]}"}
    printf '── INDEXES\n'; emit ${INDEXES[@]+"${INDEXES[@]}"}
    printf '── POLICIES\n'; emit ${POLICIES[@]+"${POLICIES[@]}"}
    printf '── TABLE GRANTS (grantee|schema.table|privilege)\n'; emit ${TGRANTS[@]+"${TGRANTS[@]}"}
    printf '── COLUMN GRANTS (grantee|schema.table.column|privilege), only where NOT implied by a table grant\n'; emit ${CGRANTS[@]+"${CGRANTS[@]}"}
    printf '── COUNTS\n'
    printf 'tables=%s\n' "$(n_ ${TABLES[@]+"${TABLES[@]}"})"
    printf 'columns=%s\n' "$(n_ ${COLUMNS[@]+"${COLUMNS[@]}"})"
    printf 'constraints=%s\n' "$(n_ ${CONSTRAINTS[@]+"${CONSTRAINTS[@]}"})"
    printf 'indexes=%s\n' "$(n_ ${INDEXES[@]+"${INDEXES[@]}"})"
    printf 'policies=%s\n' "$(n_ ${POLICIES[@]+"${POLICIES[@]}"})"
  } > "$out"
}

# One case: set the two fingerprints and the declarations, then demand a verdict.
#   $1 name   $2 expected PASS|FAIL
check() {
  local name="$1" want="$2"
  local got; got=$(awk -f "$AWK_F" -v before="$W/before" -v after="$W/after" \
                        -v carriers="$W/carriers" -v labels="$W/labels" \
                        -v noop=0 -v noop_changed=0 2>&1)
  # The awk prints `VERDICT<TAB>OK` or `VERDICT<TAB>FAIL`. Read the field, not a guessed word:
  # a first draft of this harness grepped for `^VERDICT (PASS|FAIL)` and reported NO-VERDICT on
  # all six cases while the awk had in fact judged every one of them correctly.
  local verdict; verdict=$(printf '%s\n' "$got" | awk -F'\t' '$1=="VERDICT"{print $2}' | tail -1)
  [ "$verdict" = "OK" ] && verdict="PASS"
  [ -z "$verdict" ] && verdict="NO-VERDICT"
  if [ "$verdict" = "$want" ]; then
    printf '  ok    %-62s %s\n' "$name" "$verdict"; pass=$((pass+1))
  else
    printf '  FAIL  %-62s wanted %s, got %s\n' "$name" "$want" "$verdict"; fail=$((fail+1))
    printf '%s\n' "$got" | sed 's/^/          /' | head -6
  fi
}

BASE_TABLES=('public.orders|r|t|f' 'public.lr_cost_lines|r|t|f')
BASE_COLUMNS=('public.orders.id|1|uuid|NO|' 'public.lr_cost_lines.id|1|uuid|NO|')

# ── 1 · a declared difference is tolerated ───────────────────────────────────────────────────
TABLES=("${BASE_TABLES[@]}"); COLUMNS=("${BASE_COLUMNS[@]}")
CONSTRAINTS=(); INDEXES=(); POLICIES=(); fp "$W/before"
COLUMNS=("${BASE_COLUMNS[@]}" 'public.lr_cost_lines.vendor_id|2|uuid|YES|'); fp "$W/after"
printf 'lr_cost_lines\n' > "$W/carriers"; : > "$W/labels"
check "a leftover column on a DECLARED carrier is tolerated" PASS

# ── 2 · an UNDECLARED difference fails. The whole point. ─────────────────────────────────────
printf 'orders\n' > "$W/carriers"
check "the same leftover on a carrier nobody declared FAILS" FAIL

# ── 3 · a declaration nothing witnessed fails. An over-broad list is how a real one hides. ───
TABLES=("${BASE_TABLES[@]}"); COLUMNS=("${BASE_COLUMNS[@]}")
CONSTRAINTS=(); INDEXES=(); POLICIES=(); fp "$W/before"; fp "$W/after"
printf 'lr_cost_lines\n' > "$W/carriers"
check "a declared carrier that leaves NOTHING behind FAILS (unwitnessed)" FAIL

# ── 4 · section awareness: a declared INDEX must not excuse an undeclared POLICY ─────────────
# Both sections are shaped `public.<table>|<name>|<definition>`, so a flat text comparison would
# let one stand in for the other. The fingerprints are read WITH their section headers for this.
TABLES=("${BASE_TABLES[@]}"); COLUMNS=("${BASE_COLUMNS[@]}")
CONSTRAINTS=(); INDEXES=('public.lr_cost_lines|idx_x|CREATE INDEX idx_x ON public.lr_cost_lines (id)')
POLICIES=(); fp "$W/before"
INDEXES=('public.lr_cost_lines|idx_x|CREATE INDEX idx_x ON public.lr_cost_lines (id)')
POLICIES=('public.orders|idx_x|((account_id = auth.uid()))'); fp "$W/after"
printf 'lr_cost_lines\n' > "$W/carriers"
check "a declared index does not excuse an undeclared policy of the same name" FAIL

# ── 5 · a TABLE appearing is a leftover, never residue, even if its name is declared ─────────
# Residue only ever alters an object that existed before the file ran. The tables= counter is
# therefore asserted to net ZERO rather than mapped to a tolerable section.
TABLES=("${BASE_TABLES[@]}"); COLUMNS=("${BASE_COLUMNS[@]}")
CONSTRAINTS=(); INDEXES=(); POLICIES=(); fp "$W/before"
TABLES=("${BASE_TABLES[@]}" 'public.leftover_t|r|f|f')
COLUMNS=("${BASE_COLUMNS[@]}" 'public.leftover_t.id|1|uuid|NO|'); fp "$W/after"
printf 'leftover_t\nlr_cost_lines\n' > "$W/carriers"
check "a whole TABLE left behind FAILS even when its name is declared" FAIL

# ── 6 · a TABLES-section difference hangs off the right object ───────────────────────────────
# The TABLES payload is `schema.name|relkind|rls_enabled|rls_forced`, so the carrier is field 1.
# A removed branch here used to take field 2, which is relkind: it would have declared every
# table's carrier to be "r". Unreachable as written, so this pins the behaviour rather than the
# branch, and a reintroduction fails here instead of in a rollback.
TABLES=("${BASE_TABLES[@]}"); COLUMNS=("${BASE_COLUMNS[@]}")
CONSTRAINTS=(); INDEXES=(); POLICIES=(); fp "$W/before"
TABLES=('public.orders|r|t|f' 'public.lr_cost_lines|r|f|f'); fp "$W/after"
printf 'r\n' > "$W/carriers"; : > "$W/labels"
check "declaring the relkind 'r' does NOT tolerate a TABLES difference" FAIL
TABLES=('public.orders|r|t|f' 'public.lr_cost_lines|r|f|f'); fp "$W/after"
printf 'lr_cost_lines\n' > "$W/carriers"
check "declaring the table name is what tolerates it" PASS

# ── 7 · identical fingerprints with nothing declared is the ordinary green case ──────────────
TABLES=("${BASE_TABLES[@]}"); COLUMNS=("${BASE_COLUMNS[@]}")
CONSTRAINTS=(); INDEXES=(); POLICIES=(); fp "$W/before"; fp "$W/after"
: > "$W/carriers"; : > "$W/labels"
check "an exact round trip with no declarations PASSES" PASS

# ── 8 · a grant hangs off the TABLE in field 2, never off the ROLE in field 1 ────────────────
# TABLE GRANTS and COLUMN GRANTS arrive here as the sections "TABLE" and "COLUMN", one letter from
# "TABLES" and "COLUMNS", and their payloads are grantee|schema.table[.column]|privilege. Read as
# field 1, every grant on every table would have the same carrier ("authenticated"), so a declared
# `leaves public.t [grants]` could neither excuse its own grants nor be witnessed by them.
TABLES=("${BASE_TABLES[@]}"); COLUMNS=("${BASE_COLUMNS[@]}")
CONSTRAINTS=(); INDEXES=(); POLICIES=(); TGRANTS=(); CGRANTS=(); fp "$W/before"
TGRANTS=('authenticated|public.lr_cost_lines|SELECT'); fp "$W/after"
printf 'lr_cost_lines\n' > "$W/carriers"; : > "$W/labels"
check "a table grant on a DECLARED table is tolerated" PASS
printf 'authenticated\n' > "$W/carriers"
check "declaring the ROLE's name does NOT tolerate a table grant" FAIL
printf 'orders\n' > "$W/carriers"
check "a table grant on a table nobody declared FAILS" FAIL
TGRANTS=(); CGRANTS=('authenticated|public.lr_cost_lines.id|SELECT'); fp "$W/after"
printf 'lr_cost_lines\n' > "$W/carriers"
check "a column grant on a DECLARED table is tolerated" PASS
printf 'authenticated\n' > "$W/carriers"
check "declaring the ROLE's name does NOT tolerate a column grant" FAIL

# ── 9 · only PUBLIC objects can be declared ──────────────────────────────────────────────────
# A column's carrier is the second dot-separated part of its name. Without a look at the first, a
# column of auth.lr_cost_lines would be excused by a declared public.lr_cost_lines.
TABLES=("${BASE_TABLES[@]}"); COLUMNS=("${BASE_COLUMNS[@]}")
CONSTRAINTS=(); INDEXES=(); POLICIES=(); TGRANTS=(); CGRANTS=(); fp "$W/before"
COLUMNS=("${BASE_COLUMNS[@]}" 'auth.lr_cost_lines.extra|2|text|YES|'); fp "$W/after"
printf 'lr_cost_lines\n' > "$W/carriers"
check "a column of another schema's same-named table is NOT excused" FAIL
TGRANTS=('authenticated|auth.lr_cost_lines|SELECT'); COLUMNS=("${BASE_COLUMNS[@]}"); fp "$W/after"
check "a grant on another schema's same-named table is NOT excused" FAIL
TGRANTS=()

printf '\n%s passed, %s failed\n' "$pass" "$fail"
[ "$fail" -eq 0 ] || exit 1
