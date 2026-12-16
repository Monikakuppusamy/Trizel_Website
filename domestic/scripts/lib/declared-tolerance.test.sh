#!/usr/bin/env bash
# Property test for lib/declared-tolerance.sh, on crafted fingerprints and crafted reverse headers
# rather than a live database. declared-residue.test.sh proves the awk on its own; this proves the
# WIRING around it, which is where the rehearsal's tolerance is actually decided.
#
# WHY IT EXISTS · the rehearsal's tolerance is worth exactly what its tightest end is worth, and the
# wiring has ends the awk does not: the header reader, the RLS rule, and the one transition that must
# never be forgiven. So the negatives are the point. Every case marked REFUSED below is something that
# must FAIL, and a change that makes any of them pass has widened the tolerance, which is the one thing
# this is for, even if the whole per-file walk still goes green.
#
#   bash scripts/lib/declared-tolerance.test.sh
#
# No database, no migrations needed beyond the generated headers it reads for the real-header cases and the
# plt05 script that section 19 runs with its database tools replaced. Under a minute.
set -uo pipefail
cd "$(dirname "$0")"
source ./declared-tolerance.sh
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
pass=0; fail=0

# The fingerprint's own section headers, copied from lib/schema-dump.sh and checked against it below,
# so a crafted fingerprint cannot quietly stop looking like a real one.
H_TABLES='── TABLES (schema.name|relkind|rls_enabled|rls_forced)'
H_COLUMNS='── COLUMNS (schema.table.column|ordinal|type|nullable|default)'
H_ENUM='── ENUM LABELS (type|sortorder|label)'
H_CONSTRAINTS='── CONSTRAINTS (schema.table|name|definition)'
H_INDEXES='── INDEXES'
H_POLICIES='── POLICIES (schema.table|name|permissive|roles|cmd|md5(qual)|md5(with_check))'
H_TRIGGERS='── TRIGGERS'
H_VIEWS='── VIEWS (schema.name|md5(definition))'
H_FUNCTIONS='── FUNCTIONS (schema.name(args)|md5(definition))'
H_SEQUENCES='── SEQUENCES'
H_TGRANTS='── TABLE GRANTS (grantee|schema.table|privilege)'
H_CGRANTS='── COLUMN GRANTS (grantee|schema.table.column|privilege), only where NOT implied by a table grant'
drift=0
for h in "$H_TABLES" "$H_COLUMNS" "$H_ENUM" "$H_CONSTRAINTS" "$H_INDEXES" "$H_POLICIES" "$H_TRIGGERS" \
         "$H_VIEWS" "$H_FUNCTIONS" "$H_SEQUENCES" "$H_TGRANTS" "$H_CGRANTS"; do
  grep -qF "echo \"$h\"" schema-dump.sh || { echo "  FAIL  schema-dump.sh no longer emits the section: $h"; drift=1; }
done
[ "$drift" -eq 0 ] && { printf '  ok    %-62s\n' "the crafted section headers are the ones schema-dump.sh emits"; pass=$((pass+1)); } \
                   || fail=$((fail+1))

# macOS ships bash 3.2, where "${ARR[@]}" on an EMPTY array under `set -u` is an unbound variable.
# Every array is expanded through the ${ARR[@]+"${ARR[@]}"} form for that reason.
n_() { printf '%s' "$#"; }
# How many TABLES entries have this relkind (r table, p partitioned, v view, m materialized view).
nk() { local k="$1" n=0 x; shift; for x in "$@"; do case "$x" in *"|$k|"*) n=$((n+1)) ;; esac; done; printf '%s' "$n"; }
# An empty section is dumped as ONE BLANK LINE (schema-dump.sh prints Q's output with printf '%s\n'
# and Q's output is empty), so the crafted fingerprints do the same.
sect() { local h="$1"; shift; printf '%s\n' "$h"; if [ "$#" -eq 0 ]; then echo; else printf '%s\n' "$@"; fi; }

reset() {
  TABLES=(); COLUMNS=(); ENUMS=(); CONSTRAINTS=(); INDEXES=(); POLICIES=(); FUNCTIONS=(); TGRANTS=(); CGRANTS=()
  LEAVES=(); LABELS=(); RLST=(); NOOP=0
}

fp() {
  { echo '── SCHEMAS'; echo public
    sect "$H_TABLES" ${TABLES[@]+"${TABLES[@]}"}
    sect "$H_COLUMNS" ${COLUMNS[@]+"${COLUMNS[@]}"}
    sect "$H_ENUM" ${ENUMS[@]+"${ENUMS[@]}"}
    sect "$H_CONSTRAINTS" ${CONSTRAINTS[@]+"${CONSTRAINTS[@]}"}
    sect "$H_INDEXES" ${INDEXES[@]+"${INDEXES[@]}"}
    sect "$H_POLICIES" ${POLICIES[@]+"${POLICIES[@]}"}
    sect "$H_TRIGGERS"
    sect "$H_VIEWS"
    sect "$H_FUNCTIONS" ${FUNCTIONS[@]+"${FUNCTIONS[@]}"}
    sect "$H_SEQUENCES"
    sect "$H_TGRANTS" ${TGRANTS[@]+"${TGRANTS[@]}"}
    sect "$H_CGRANTS" ${CGRANTS[@]+"${CGRANTS[@]}"}
    echo '── COUNTS'
    printf 'tables=%s\n' "$(( $(nk r ${TABLES[@]+"${TABLES[@]}"}) + $(nk p ${TABLES[@]+"${TABLES[@]}"}) ))"
    printf 'views=%s\n' "$(( $(nk v ${TABLES[@]+"${TABLES[@]}"}) + $(nk m ${TABLES[@]+"${TABLES[@]}"}) ))"
    printf 'columns=%s\n' "$(n_ ${COLUMNS[@]+"${COLUMNS[@]}"})"
    printf 'policies=%s\n' "$(n_ ${POLICIES[@]+"${POLICIES[@]}"})"
    printf 'indexes=%s\n' "$(n_ ${INDEXES[@]+"${INDEXES[@]}"})"
    printf 'constraints=%s\n' "$(n_ ${CONSTRAINTS[@]+"${CONSTRAINTS[@]}"})"
    printf 'enum_labels=%s\n' "$(n_ ${ENUMS[@]+"${ENUMS[@]}"})"
    printf 'functions=%s\n' "$(n_ ${FUNCTIONS[@]+"${FUNCTIONS[@]}"})"
    printf 'triggers=0\n'
  } > "$1"
}

# A per-file reverse reduced to the header the rehearsal reads, in the exact shapes
# scripts/generate-reverse.py writes them.
mkrev() {
  local n l
  { if [ "$NOOP" = 1 ]; then
      echo '-- t.reverse.sql - the down path for t.sql alone. NOTHING TO DROP: this migration only alters objects an earlier one owns.'
    else
      echo '-- t.reverse.sql - the down path for t.sql alone.'
    fi
    echo '-- GENERATED by scripts/generate-reverse.py. Do not hand-edit; regenerate.'
    echo '--'
    if [ "${#LEAVES[@]}" -gt 0 ]; then
      echo '-- WHAT THIS FILE ALTERS BUT DOES NOT OWN. Every object below is created by an EARLIER'
      for n in "${LEAVES[@]}"; do echo "--   leaves public.$n [alters] <- 20260823140001_dom000_x.sql"; done
    fi
    echo '-- WHAT THIS CANNOT UNDO. Postgres has no DROP VALUE. They stay:'
    if [ "${#LABELS[@]}" -gt 0 ]; then
      for l in "${LABELS[@]}"; do echo "--     ${l%%|*} += '${l#*|}'"; done
    fi
    echo '-- AND WHAT THIS WILL NOT UNDO. These names are declared so the rehearsal tolerates them:'
    if [ "${#RLST[@]}" -gt 0 ]; then
      for n in "${RLST[@]}"; do echo "--     public.$n RLS stays enabled"; done
    fi
    echo
    echo 'begin;'
    echo 'commit;'
  } > "$1"
}

# Run declared_check on $W/before, $W/reversed, $W/applied and the header just written, then demand a
# verdict and, for a refusal, that the failure NAMES what was wrong rather than failing for some other
# reason that happens to be nearby.
#   $1 name   $2 PASS|FAIL   $3 (optional) text the failure must contain
check() {
  local name="$1" want="$2" needle="${3:-}" got
  mkrev "$W/rev"
  declared_check "$W/before" "$W/reversed" "$W/applied" "$W/rev" "$W/run"
  if [ "$DECL_FAILS" -eq 0 ]; then got=PASS; else got=FAIL; fi
  if [ "$got" != "$want" ]; then
    printf '  FAIL  %-62s wanted %s, got %s\n' "$name" "$want" "$got"; fail=$((fail+1))
    sed 's/^/          /' "$W/run-failures.txt" | head -6
  elif [ -n "$needle" ] && ! grep -qF "$needle" "$W/run-failures.txt"; then
    printf '  FAIL  %-62s failed, but not on %s\n' "$name" "$needle"; fail=$((fail+1))
    sed 's/^/          /' "$W/run-failures.txt" | head -6
  else
    printf '  ok    %-62s %s\n' "$name" "$got"; pass=$((pass+1))
  fi
}

BASE_T=('public.orders|r|true|false' 'public.lr_cost_lines|r|true|false')
BASE_C=('public.orders.id|1|uuid|NO|' 'public.lr_cost_lines.id|1|uuid|NO|')
snap() { fp "$W/reversed"; cp "$W/reversed" "$W/applied"; }

# ── 1 · the case the wiring exists for ──────────────────────────────────────────────────────
reset; TABLES=("${BASE_T[@]}"); COLUMNS=("${BASE_C[@]}"); fp "$W/before"
COLUMNS+=('public.lr_cost_lines.vendor_id|2|uuid|YES|'); snap
NOOP=1; LEAVES=(lr_cost_lines)
check "an alter-only file's leftover column on its DECLARED object is tolerated" PASS

# ── 2 · REFUSED · the same leftover when the header declares nothing ─────────────────────────
LEAVES=()
check "REFUSED  the same leftover with nothing declared" FAIL "lr_cost_lines"

# ── 3 · REFUSED · declared on one object, left on another ────────────────────────────────────
LEAVES=(orders)
check "REFUSED  a leftover on an object the header did not name" FAIL "lr_cost_lines"
check "REFUSED  ... and the object it did name is reported unwitnessed" FAIL "UNWITNESSED object public.orders"

# ── 4 · REFUSED · a declaration nothing backs ────────────────────────────────────────────────
reset; TABLES=("${BASE_T[@]}"); COLUMNS=("${BASE_C[@]}"); fp "$W/before"; snap
NOOP=1; LEAVES=(lr_cost_lines)
check "REFUSED  a declared object that left nothing behind (unwitnessed)" FAIL "UNWITNESSED object public.lr_cost_lines"

# ── 5 · REFUSED · a declared INDEX must not excuse an undeclared POLICY of the same name ─────
# CONSTRAINTS, INDEXES and POLICIES lines all read public.<table>|<name>|..., so the comparison is
# per section. The declared object here is the INDEX's table, the policy is on another one.
reset; TABLES=("${BASE_T[@]}"); COLUMNS=("${BASE_C[@]}"); fp "$W/before"
INDEXES=('public.lr_cost_lines|idx_x|CREATE INDEX idx_x ON public.lr_cost_lines (id)')
POLICIES=('public.orders|idx_x|((account_id = auth.uid()))'); snap
NOOP=1; LEAVES=(lr_cost_lines)
check "REFUSED  a declared index does not excuse an undeclared policy" FAIL "public.orders|idx_x"

# ── 6 · REFUSED · a TABLE left behind is a leftover, never residue, even with its name declared ─
reset; TABLES=("${BASE_T[@]}"); COLUMNS=("${BASE_C[@]}"); fp "$W/before"
TABLES+=('public.leftover_t|r|false|false'); COLUMNS+=('public.leftover_t.id|1|uuid|NO|'); snap
NOOP=1; LEAVES=(leftover_t)
check "REFUSED  a whole table left behind, its name declared" FAIL "RELATION LEFT BEHIND public.leftover_t"

# ── 6b · REFUSED · a view that VANISHED, which is what a cascade looks like from outside ─────
# dom078 creates an enum type and redefines a view on top of it. The reverse drops the type with
# cascade, which takes the view too, and the view existed BEFORE the file. Every line it takes with
# it hangs off a declared object, so only the tally can say something is wrong, and the failure has
# to say WHICH relation or it sends a person looking for a needle.
reset; TABLES=("${BASE_T[@]}" 'public.v_detail|v|false|false'); COLUMNS=("${BASE_C[@]}" 'public.v_detail.id|1|uuid|YES|')
fp "$W/before"
TABLES=("${BASE_T[@]}"); COLUMNS=("${BASE_C[@]}"); snap
NOOP=1; LEAVES=(v_detail)
check "REFUSED  a declared view that is simply gone after the reverse" FAIL "RELATION GONE public.v_detail"
check "REFUSED  ... and the tally says so as well" FAIL "COUNTS views"

# ── 6c · a constraint whose definition spans several lines ───────────────────────────────────
# pg_get_constraintdef puts a CASE on several lines and the dump is line-oriented, so only the first
# line of such a constraint has a table in front of it. dom108's WhatsApp shape is one. Folded back
# to one line it is an ordinary constraint of a declared object, and the stray lines are not
# separate undeclared leftovers.
reset; TABLES=("${BASE_T[@]}"); COLUMNS=("${BASE_C[@]}"); fp "$W/before"
CONSTRAINTS=("public.lr_cost_lines|lr_cost_lines_shape|CHECK (((channel)::text = ANY (ARRAY['a'::text])) AND
CASE
    WHEN ((channel)::text = 'whatsapp'::text) THEN ((template_name IS NOT NULL))
    ELSE (template_name IS NULL)
END))"); snap
NOOP=1; LEAVES=(lr_cost_lines)
check "a multi-line constraint on a DECLARED object is tolerated" PASS
LEAVES=()
check "REFUSED  the same multi-line constraint with nothing declared" FAIL "lr_cost_lines_shape"
# ONE record for the constraint (the tally is a second, separate statement), not one per line of it.
recs=$(grep -c '^[<>] ' "$W/run-failures.txt")
if [ "$recs" -eq 1 ]; then
  printf '  ok    %-62s %s\n' "... and it is ONE record, not one per line of its definition" PASS; pass=$((pass+1))
else
  printf '  FAIL  %-62s %s records\n' "a multi-line constraint is reported as one record" "$recs"; fail=$((fail+1))
  sed 's/^/          /' "$W/run-failures.txt" | head -6
fi

# ── 6d · the REVERSE's own conduct: it may only move a line between its two known states ───────
# B is the fingerprint before the file, P after the file applied, R after its reverse. The awk forgives
# every line that hangs off a declared object, whoever removed or added it, so before this rule a
# reverse that dropped an unrelated column of a declared table was forgiven: the line is declared,
# and the tally reconciles because the tolerated lines account for it. Neither B nor P has the new
# line, or both have the missing one, and that is what gives it away.
reset; TABLES=("${BASE_T[@]}"); COLUMNS=("${BASE_C[@]}"); fp "$W/before"
COLUMNS=("${BASE_C[@]}" 'public.lr_cost_lines.vendor_id|2|uuid|YES|'); fp "$W/applied"
COLUMNS=('public.orders.id|1|uuid|NO|' 'public.lr_cost_lines.vendor_id|2|uuid|YES|'); fp "$W/reversed"
LEAVES=(lr_cost_lines)
check "REFUSED  a reverse that drops an UNRELATED column of a declared table" FAIL "REVERSE DESTROYED COLUMNS"
check "REFUSED  ... and it names the column the file never touched" FAIL "public.lr_cost_lines.id"

reset; TABLES=("${BASE_T[@]}"); COLUMNS=("${BASE_C[@]}"); fp "$W/before"
COLUMNS=("${BASE_C[@]}" 'public.lr_cost_lines.vendor_id|2|uuid|YES|'); fp "$W/applied"
COLUMNS=("${BASE_C[@]}" 'public.lr_cost_lines.vendor_id|2|uuid|YES|' 'public.lr_cost_lines.zz|3|text|YES|'); fp "$W/reversed"
LEAVES=(lr_cost_lines)
check "REFUSED  a reverse that invents a line neither state had" FAIL "REVERSE ADDED COLUMNS"

# The same rule at the level of the OBJECT. A column the file RETYPED has one line in B and a different one
# in P, so a reverse that deletes the column puts R at zero for both and the line rule is satisfied twice
# over. dom078 does exactly this: `drop type ... cascade` takes the column typed with the enum, and the
# data with it. The object stood in B and in P, so it has to stand in R.
reset; TABLES=("${BASE_T[@]}"); COLUMNS=("${BASE_C[@]}" 'public.lr_cost_lines.category|3|text|false|'); fp "$W/before"
COLUMNS=("${BASE_C[@]}" 'public.lr_cost_lines.category|3|vendor_category|false|'); fp "$W/applied"
COLUMNS=("${BASE_C[@]}"); fp "$W/reversed"
LEAVES=(lr_cost_lines)
check "REFUSED  a reverse that deletes a column the file only RETYPED" FAIL "REVERSE DESTROYED COLUMNS"
check "REFUSED  ... naming the column, which a line-level rule cannot" FAIL "public.lr_cost_lines.category"
# the same shape for a function the file redefined: it must still be there afterwards
reset; TABLES=("${BASE_T[@]}"); COLUMNS=("${BASE_C[@]}"); FUNCTIONS=('public.emit_domain_event(p_x uuid)|aaaa'); fp "$W/before"
FUNCTIONS=('public.emit_domain_event(p_x uuid)|bbbb'); fp "$W/applied"
FUNCTIONS=(); fp "$W/reversed"
LEAVES=(emit_domain_event)
check "REFUSED  a reverse that deletes a function the file only REDEFINED" FAIL "REVERSE DESTROYED FUNCTIONS"
# ... whereas what the FILE dropped may stay dropped, and what the file altered may stay altered.
reset; TABLES=("${BASE_T[@]}"); COLUMNS=("${BASE_C[@]}" 'public.lr_cost_lines.old_col|3|text|true|'); fp "$W/before"
COLUMNS=("${BASE_C[@]}"); fp "$W/applied"; fp "$W/reversed"
LEAVES=(lr_cost_lines)
check "a column the FILE dropped may stay dropped" PASS
reset; TABLES=("${BASE_T[@]}"); COLUMNS=("${BASE_C[@]}" 'public.lr_cost_lines.category|3|text|false|'); fp "$W/before"
COLUMNS=("${BASE_C[@]}" 'public.lr_cost_lines.category|3|vendor_category|false|'); fp "$W/applied"; fp "$W/reversed"
LEAVES=(lr_cost_lines)
check "a column the file RETYPED may stay retyped (a declared leftover)" PASS

# ... and the two honest shapes must still pass, or the rule would be a blanket refusal instead.
reset; TABLES=("${BASE_T[@]}"); COLUMNS=("${BASE_C[@]}"); fp "$W/before"
COLUMNS=("${BASE_C[@]}" 'public.lr_cost_lines.c1|2|text|YES|' 'public.lr_cost_lines.c2|3|text|YES|'); fp "$W/applied"
COLUMNS=("${BASE_C[@]}" 'public.lr_cost_lines.c1|2|text|YES|'); fp "$W/reversed"
LEAVES=(lr_cost_lines)
check "a PARTIAL undo (one of two added columns taken back) passes" PASS
reset; TABLES=("${BASE_T[@]}"); COLUMNS=("${BASE_C[@]}"); fp "$W/before"
TABLES=("${BASE_T[@]}" 'public.owned_t|r|true|false'); COLUMNS=("${BASE_C[@]}" 'public.owned_t.id|1|uuid|NO|'); fp "$W/applied"
TABLES=("${BASE_T[@]}"); COLUMNS=("${BASE_C[@]}"); fp "$W/reversed"
check "a full undo of an OWNED table (the ordinary owner file) passes" PASS

# ── 7 · the counts have to agree with the lines ──────────────────────────────────────────────
reset; TABLES=("${BASE_T[@]}"); COLUMNS=("${BASE_C[@]}"); fp "$W/before"
COLUMNS+=('public.lr_cost_lines.vendor_id|2|uuid|YES|'); snap
sed 's/^columns=.*/columns=999/' "$W/reversed" > "$W/x" && mv "$W/x" "$W/reversed" && cp "$W/reversed" "$W/applied"
NOOP=1; LEAVES=(lr_cost_lines)
check "REFUSED  a fingerprint whose own tally disagrees with its lines" FAIL "COUNTS columns"

# ── 8 · a reverse that says it drops nothing must have changed nothing ───────────────────────
reset; TABLES=("${BASE_T[@]}"); COLUMNS=("${BASE_C[@]}"); fp "$W/before"; snap
COLUMNS+=('public.lr_cost_lines.vendor_id|2|uuid|YES|'); fp "$W/applied"
NOOP=1; LEAVES=()
check "REFUSED  NOTHING TO DROP, yet the reverse changed the fingerprint" FAIL "NOOP"

# ── 9 · the ordinary green case ──────────────────────────────────────────────────────────────
reset; TABLES=("${BASE_T[@]}"); COLUMNS=("${BASE_C[@]}"); fp "$W/before"; snap
check "an exact round trip with nothing declared PASSES" PASS

# ── 10 · enum residue, which postgres cannot take back ───────────────────────────────────────
reset; TABLES=("${BASE_T[@]}"); COLUMNS=("${BASE_C[@]}"); ENUMS=('public.shipment_status|1|BOOKED'); fp "$W/before"
ENUMS=('public.shipment_status|1|BOOKED' 'public.shipment_status|2|CUSTOMS_HOLD'); snap
LABELS=('shipment_status|CUSTOMS_HOLD')
check "an enum label the header declares is tolerated" PASS
LABELS=()
check "REFUSED  the same label when the header declares none" FAIL "CUSTOMS_HOLD"
LABELS=('shipment_status|CUSTOMS_HOLD' 'shipment_status|NEVER_ADDED')
check "REFUSED  a declared label that is not there (unwitnessed)" FAIL "UNWITNESSED enum label shipment_status|NEVER_ADDED"
reset; TABLES=("${BASE_T[@]}"); COLUMNS=("${BASE_C[@]}")
ENUMS=('public.shipment_status|1|BOOKED' 'public.shipment_status|2|CUSTOMS_HOLD'); fp "$W/before"
ENUMS=('public.shipment_status|1|BOOKED'); snap
LABELS=('shipment_status|CUSTOMS_HOLD')
check "REFUSED  a label MISSING after the reverse is never residue" FAIL "CUSTOMS_HOLD"

# ── 11 · row level security: the direction is the whole point ────────────────────────────────
# A declared RLS table that is not a carrier goes through the old directional rule.
reset; TABLES=('public.orders|r|true|false' 'public.plat_t|r|false|false'); COLUMNS=("${BASE_C[@]}"); fp "$W/before"
TABLES=('public.orders|r|true|false' 'public.plat_t|r|true|false'); snap
RLST=(plat_t)
check "RLS gained on a table the header declares is tolerated" PASS
RLST=()
check "REFUSED  RLS gained on a table nobody declared" FAIL "public.plat_t"

# The refusal the awk alone would get wrong: a protection LOST, with the table declared in BOTH ways.
reset; TABLES=('public.orders|r|true|false' 'public.plat_t|r|true|false'); COLUMNS=("${BASE_C[@]}"); fp "$W/before"
TABLES=('public.orders|r|true|false' 'public.plat_t|r|false|false'); snap
NOOP=1; LEAVES=(plat_t); RLST=(plat_t)
check "REFUSED  RLS LOST on a table declared as altered AND as RLS" FAIL "RLS LOST public.plat_t"
RLST=()
check "REFUSED  RLS LOST on a table declared as altered" FAIL "RLS LOST public.plat_t"
LEAVES=()
check "REFUSED  RLS LOST on a table nobody declared" FAIL "RLS LOST public.plat_t"

reset; TABLES=('public.orders|r|true|false' 'public.plat_t|r|true|true'); COLUMNS=("${BASE_C[@]}"); fp "$W/before"
TABLES=('public.orders|r|true|false' 'public.plat_t|r|true|false'); snap
NOOP=1; LEAVES=(plat_t)
check "REFUSED  FORCE row level security lost on a declared object" FAIL "no longer forced"

reset; TABLES=('public.orders|r|true|false' 'public.plat_t|r|false|false'); COLUMNS=("${BASE_C[@]}"); fp "$W/before"
TABLES=('public.orders|r|true|false' 'public.plat_t|r|true|false'); snap
NOOP=1; LEAVES=(plat_t)
check "RLS GAINED on a table the header declares as altered is tolerated" PASS

# ── 12 · grants hang off the table they are on, not the role they are granted to ─────────────
reset; TABLES=("${BASE_T[@]}"); COLUMNS=("${BASE_C[@]}"); fp "$W/before"
TGRANTS=('authenticated|public.lr_cost_lines|SELECT'); snap
NOOP=1; LEAVES=(lr_cost_lines)
check "a table grant on a DECLARED object is tolerated" PASS
LEAVES=()
check "REFUSED  a table grant on an object nobody declared" FAIL "authenticated|public.lr_cost_lines|SELECT"
LEAVES=(orders)
check "REFUSED  a grant is not excused by declaring the ROLE's name as an object" FAIL "authenticated|public.lr_cost_lines|SELECT"
reset; TABLES=("${BASE_T[@]}"); COLUMNS=("${BASE_C[@]}"); fp "$W/before"
CGRANTS=('authenticated|public.lr_cost_lines.id|SELECT'); snap
NOOP=1; LEAVES=(lr_cost_lines)
check "a column grant on a DECLARED object is tolerated, and the blank line vanishing is not a difference" PASS
LEAVES=(orders)
check "REFUSED  a column grant on an object nobody declared" FAIL "lr_cost_lines.id"

# ── 13 · the two real shapes this was written for ────────────────────────────────────────────
# dom112: a column, a check constraint and a function whose signature gained an argument.
reset; TABLES=("${BASE_T[@]}"); COLUMNS=("${BASE_C[@]}")
FUNCTIONS=('public.emit_domain_event(p_account_id uuid, p_version integer)|39b9'); fp "$W/before"
COLUMNS+=('public.lr_cost_lines.version|2|integer|NO|1')
CONSTRAINTS=('public.lr_cost_lines|lr_cost_lines_version_positive|CHECK ((version >= 1))')
FUNCTIONS=('public.emit_domain_event(p_account_id uuid, p_version integer, p_x integer)|0298'); snap
NOOP=1; LEAVES=(lr_cost_lines emit_domain_event)
check "dom112's shape: column, constraint, redefined function" PASS
# dom120: three primary keys and a unique re-keyed, each a constraint line and an index line, net zero.
reset; TABLES=("${BASE_T[@]}"); COLUMNS=("${BASE_C[@]}")
CONSTRAINTS=('public.orders|orders_pkey|PRIMARY KEY (id)' 'public.lr_cost_lines|lr_cost_lines_pkey|PRIMARY KEY (id)')
INDEXES=('public.orders|orders_pkey|CREATE UNIQUE INDEX orders_pkey ON public.orders USING btree (id)'
         'public.lr_cost_lines|lr_cost_lines_pkey|CREATE UNIQUE INDEX lr_cost_lines_pkey ON public.lr_cost_lines USING btree (id)')
fp "$W/before"
CONSTRAINTS=('public.orders|orders_pkey|PRIMARY KEY (account_id, id)' 'public.lr_cost_lines|lr_cost_lines_pkey|PRIMARY KEY (account_id, id)')
INDEXES=('public.orders|orders_pkey|CREATE UNIQUE INDEX orders_pkey ON public.orders USING btree (account_id, id)'
         'public.lr_cost_lines|lr_cost_lines_pkey|CREATE UNIQUE INDEX lr_cost_lines_pkey ON public.lr_cost_lines USING btree (account_id, id)')
snap
NOOP=1; LEAVES=(orders lr_cost_lines)
check "dom120's shape: keys re-keyed on two tables, a constraint and an index each" PASS
LEAVES=(orders)
check "REFUSED  ... with one of the two tables undeclared" FAIL "lr_cost_lines_pkey"

# ── 14 · the self-test's mutations, on the case above ────────────────────────────────────────
LEAVES=(orders lr_cost_lines)
mkrev "$W/rev"; declared_check "$W/before" "$W/reversed" "$W/applied" "$W/rev" "$W/run"
declared_mutations "$W/before" "$W/reversed" "$W/applied" "$W/rev" "$W/run" > "$W/mut.out"
if [ "$DECL_MUTATIONS" -eq 2 ] && [ "$DECL_MUTATIONS_BAD" -eq 0 ] && [ "$DECL_FAILS" -eq 0 ]; then
  printf '  ok    %-62s %s\n' "both --self-test mutations go red, and leave the real result alone" PASS; pass=$((pass+1))
else
  printf '  FAIL  %-62s ran=%s bad=%s fails=%s\n' "the --self-test mutations" "$DECL_MUTATIONS" "$DECL_MUTATIONS_BAD" "$DECL_FAILS"
  sed 's/^/          /' "$W/mut.out"; fail=$((fail+1))
fi
# An object that is ALSO a declared RLS table is skipped by the withholding mutation, because the
# directional rule would still excuse its TABLES line and the mutation would then misreport.
reset; TABLES=('public.orders|r|true|false' 'public.plat_t|r|false|false'); COLUMNS=("${BASE_C[@]}"); fp "$W/before"
TABLES=('public.orders|r|true|false' 'public.plat_t|r|true|false'); snap
NOOP=1; LEAVES=(plat_t); RLST=(plat_t)
mkrev "$W/rev"; declared_check "$W/before" "$W/reversed" "$W/applied" "$W/rev" "$W/run"
declared_mutations "$W/before" "$W/reversed" "$W/applied" "$W/rev" "$W/run" > "$W/mut.out"
if [ "$DECL_MUTATIONS" -eq 1 ] && [ "$DECL_MUTATIONS_BAD" -eq 0 ]; then
  printf '  ok    %-62s %s\n' "an object that is also a declared RLS table is not withheld" PASS; pass=$((pass+1))
else
  printf '  FAIL  %-62s ran=%s bad=%s\n' "mutation skipping the doubly declared object" "$DECL_MUTATIONS" "$DECL_MUTATIONS_BAD"
  sed 's/^/          /' "$W/mut.out"; fail=$((fail+1))
fi

# ── 15 · the header reader, on the headers the generator really wrote ────────────────────────
# Counted, not trusted: every `leaves` line in every real per-file reverse has to be readable, or a
# format change in the generator would silently shrink the tolerance to nothing and the walk would
# go red for a reason nobody could see. Skipped, loudly, if the directory is not there.
PF="../../migrations/reverse/per-file"
if ls "$PF"/*.reverse.sql >/dev/null 2>&1; then
  files=0; objs=0; unreadable=0
  for f in "$PF"/*.reverse.sql; do
    files=$((files+1))
    raw=$(grep -c '^--   leaves ' "$f"); read_leaves "$f" "$W/lv.txt"; got=$(wc -l < "$W/lv.txt" | tr -d ' ')
    objs=$((objs + got))
    [ "$raw" -eq "$got" ] || { unreadable=$((unreadable+1)); echo "          unreadable declarations in $(basename "$f"): $raw lines, $got read"; }
  done
  if [ "$unreadable" -eq 0 ] && [ "$objs" -gt 0 ]; then
    printf '  ok    %-62s %s\n' "every declaration in $files real per-file headers is readable ($objs objects)" PASS; pass=$((pass+1))
  else
    printf '  FAIL  %-62s\n' "the real per-file headers: $unreadable unreadable, $objs objects read"; fail=$((fail+1))
  fi
else
  printf '  FAIL  %-62s\n' "no per-file reverses at $PF to read"; fail=$((fail+1))
fi

# ── 16 · TRZ-198 · the over-revoked table privileges, in the combined mode's `explained` ────────────
# The reverse's 2d removes a table privilege even where the baseline held it, and declares each one. The
# tolerance is worth exactly what its refusals are worth, so the refusals are the point: the same line on
# the other side, a different privilege, a different table or grantee, a column-level line, and a caller
# that passes no declaration at all must all stay unexplained.
cat > "$W/over-hdr" <<'HDR'
-- AND THE PRIVILEGES 2d REVOKES. Declared per privilege:
--     public.ai_provider_api_keys authenticated SELECT over-revoked
--     public.ai_token_usage service_role INSERT over-revoked
HDR
read_declared "$W/over-hdr" "$W/o-res" "$W/o-rls" "$W/o-over"
: > "$W/none"
if [ "$(cat "$W/o-over")" = "$(printf 'authenticated|public.ai_provider_api_keys|SELECT\nservice_role|public.ai_token_usage|INSERT')" ]; then
  printf '  ok    %-62s %s\n' "read_declared reads over-revoked lines as fingerprint-shaped triples" PASS; pass=$((pass+1))
else
  printf '  FAIL  %-62s\n' "read_declared over-revoked output: $(tr '\n' ' ' < "$W/o-over")"; fail=$((fail+1))
fi

# $1 name  $2 wanted (0 explained, 1 unexplained)  $3 the diff line  $4 "without" = pass no declaration
ex() {
  local name="$1" want="$2" line="$3" mode="${4:-with}" got
  if [ "$mode" = "with" ]; then explained "$line" "$W/none" "$W/none" "$W/o-over"; else explained "$line" "$W/none" "$W/none"; fi
  got=$?
  if [ "$got" -eq "$want" ]; then
    printf '  ok    %-62s %s\n' "$name" "$([ "$want" -eq 0 ] && echo explained || echo unexplained)"; pass=$((pass+1))
  else
    printf '  FAIL  %-62s wanted %s, got %s\n' "$name" "$want" "$got"; fail=$((fail+1))
  fi
}
ex "a declared privilege the baseline held and the reverse removed"            0 '< authenticated|public.ai_provider_api_keys|SELECT'
ex "a second declared privilege on another table"                              0 '< service_role|public.ai_token_usage|INSERT'
ex "REFUSED  the same line when the caller passes no declaration"              1 '< authenticated|public.ai_provider_api_keys|SELECT' without
ex "REFUSED  a declared privilege appearing on the ADDED side"                 1 '> authenticated|public.ai_provider_api_keys|SELECT'
ex "REFUSED  a different privilege on the declared table"                      1 '< authenticated|public.ai_provider_api_keys|INSERT'
ex "REFUSED  the declared privilege on an undeclared table"                    1 '< authenticated|public.accounts|SELECT'
ex "REFUSED  the declared privilege for an undeclared grantee"                 1 '< anon|public.ai_provider_api_keys|SELECT'
ex "REFUSED  a column-level line on the declared table"                        1 '< authenticated|public.ai_provider_api_keys.account_id|SELECT'
ex "REFUSED  a lower-case privilege, which is not a fingerprint line"          1 '< authenticated|public.ai_provider_api_keys|select'
ex "REFUSED  a grantee that is the tail of a declared grantee"                 1 '< ated|public.ai_provider_api_keys|SELECT'
ex "REFUSED  the same on the second declared line"                             1 '< role|public.ai_token_usage|INSERT'
ex "REFUSED  a privilege that is the start of a declared one"                  1 '< authenticated|public.ai_provider_api_keys|SELEC'

# The refusals above have to be able to FAIL, and they are proven so by mutating the REAL function, not a
# stand-in. Each mutation edits the text of `explained` itself; if the edit does not change the text the
# mutation did not apply and that is a failure of this test, so it cannot pass vacuously.
#   M1  drop the membership check, so any table-privilege-shaped baseline-only line is excused
#   M2  send both sides through the baseline-only branch, so an ADDED-side line is excused
#   M3  match the declared line anywhere inside a declared line and not as the whole line, so the tail or the
#       start of a declared line is excused
_orig_explained=$(declare -f explained)
mutate() {  # $1 sed expression  -> sets MUT or returns 1 when nothing changed
  MUT=$(printf '%s\n' "$_orig_explained" | sed "$1")
  [ "$MUT" != "$_orig_explained" ]
}
FLIPPED=0
flips() {  # $1 mutated function text, the rest: diff lines that must now be excused. Sets FLIPPED to how many
           # were. NOT run in a subshell: the mutated function must really be the live one while it is tried,
           # and the original really restored after, or the "back in place" checks below prove nothing.
  local fn="$1" n=0 l; shift
  eval "$fn"
  for l in "$@"; do explained "$l" "$W/none" "$W/none" "$W/o-over" && n=$((n+1)); done
  eval "$_orig_explained"
  FLIPPED=$n
}
if mutate 's/grep -qxF "\$_op" "\$_over"/true/'; then
  flips "$MUT" '< authenticated|public.ai_provider_api_keys|INSERT' '< authenticated|public.accounts|SELECT' '< anon|public.ai_provider_api_keys|SELECT'; got=$FLIPPED
  [ "$got" = 3 ] && { printf '  ok    %-62s %s\n' "M1 dropping the membership check flips the privilege, table and grantee refusals" PASS; pass=$((pass+1)); } \
                 || { printf '  FAIL  %-62s flipped %s of 3\n' "M1 did not flip every refusal" "$got"; fail=$((fail+1)); }
else
  printf '  FAIL  %-62s\n' "M1 did not apply: the membership check was not found in explained"; fail=$((fail+1))
fi
if mutate 's/"\$_side" = ">"/"$_side" = "~"/'; then
  flips "$MUT" '> authenticated|public.ai_provider_api_keys|SELECT'; got=$FLIPPED
  [ "$got" = 1 ] && { printf '  ok    %-62s %s\n' "M2 routing both sides through the baseline-only branch flips the added-side refusal" PASS; pass=$((pass+1)); } \
                 || { printf '  FAIL  %-62s flipped %s of 1\n' "M2 did not flip the added-side refusal" "$got"; fail=$((fail+1)); }
else
  printf '  FAIL  %-62s\n' "M2 did not apply: the side test was not found in explained"; fail=$((fail+1))
fi
if mutate 's/grep -qxF "\$_op"/grep -qF "$_op"/'; then
  flips "$MUT" '< ated|public.ai_provider_api_keys|SELECT' '< role|public.ai_token_usage|INSERT' '< authenticated|public.ai_provider_api_keys|SELEC'; got=$FLIPPED
  [ "$got" = 3 ] && { printf '  ok    %-62s %s\n' "M3 matching inside a declared line flips the tail and the start refusals" PASS; pass=$((pass+1)); } \
                 || { printf '  FAIL  %-62s flipped %s of 3\n' "M3 did not flip every tail and start refusal" "$got"; fail=$((fail+1)); }
else
  printf '  FAIL  %-62s\n' "M3 did not apply: the whole-line match was not found in explained"; fail=$((fail+1))
fi
ex "the real rule is back in place after the mutations"                        1 '< authenticated|public.accounts|SELECT'
ex "... still refuses a tail of a declared line"                               1 '< ated|public.ai_provider_api_keys|SELECT'
ex "... still refuses the added side"                                          1 '> authenticated|public.ai_provider_api_keys|SELECT'
ex "... and still excuses the declared line"                                   0 '< authenticated|public.ai_provider_api_keys|SELECT'

# The remedy must change nothing except put back what the reverse removed.
printf '%s\n' '9899d9898' '> authenticated|public.ai_provider_api_keys|SELECT' '> service_role|public.ai_token_usage|INSERT' > "$W/rx0"
printf '%s\n' 'authenticated|public.ai_provider_api_keys|SELECT' 'service_role|public.ai_token_usage|INSERT' > "$W/lost2"
got=$(remedy_unexpected "$W/rx0" "$W/lost2")
[ -z "$got" ] && { printf '  ok    %-62s %s\n' "a remedy that restores exactly the lost privileges changes nothing else" PASS; pass=$((pass+1)); } \
              || { printf '  FAIL  %-62s got [%s]\n' "an exact remedy was reported" "$got"; fail=$((fail+1)); }
printf '%s\n' '> authenticated|public.ai_provider_api_keys|SELECT' '> authenticated|public.ai_provider_api_keys|INSERT' > "$W/rx1"
got=$(remedy_unexpected "$W/rx1" "$W/lost2")
[ "$got" = "> authenticated|public.ai_provider_api_keys|INSERT" ] \
  && { printf '  ok    %-62s %s\n' "REFUSED  a remedy that also grants a privilege the baseline never held" FAIL; pass=$((pass+1)); } \
  || { printf '  FAIL  %-62s got [%s]\n' "an over-granting remedy was not reported" "$got"; fail=$((fail+1)); }
printf '%s\n' '< service_role|public.ai_token_usage|DELETE' '> anon|public.ai_token_usage|SELECT' > "$W/rx2"
got=$(remedy_unexpected "$W/rx2" "$W/lost2" | wc -l | tr -d ' ')
[ "$got" = 2 ] && { printf '  ok    %-62s %s\n' "REFUSED  a remedy that removes something, or grants to another role" FAIL; pass=$((pass+1)); } \
               || { printf '  FAIL  %-62s reported %s of 2\n' "removal and foreign grant were not both reported" "$got"; fail=$((fail+1)); }

# The remedy check. A declared privilege still on the baseline-only side after the bridge is a failure;
# nothing else is.
printf '%s\n' '< authenticated|public.ai_provider_api_keys|SELECT' '< authenticated|public.accounts|SELECT' \
               '> service_role|public.ai_token_usage|INSERT' 'a stray line' > "$W/rd1"
printf '' > "$W/rd0"
got=$(overrevoked_unrestored "$W/rd1" "$W/o-over")
[ "$got" = "authenticated|public.ai_provider_api_keys|SELECT" ] \
  && { printf '  ok    %-62s %s\n' "REFUSED  a declared privilege the bridge did not restore is reported" FAIL; pass=$((pass+1)); } \
  || { printf '  FAIL  %-62s got [%s]\n' "the unrestored privilege was not reported alone" "$got"; fail=$((fail+1)); }
got=$(overrevoked_unrestored "$W/rd0" "$W/o-over")
[ -z "$got" ] \
  && { printf '  ok    %-62s %s\n' "an empty remedy diff reports nothing" PASS; pass=$((pass+1)); } \
  || { printf '  FAIL  %-62s got [%s]\n' "an empty remedy diff reported something" "$got"; fail=$((fail+1)); }
got=$(overrevoked_unrestored "$W/rd1" "$W/none")
[ -z "$got" ] \
  && { printf '  ok    %-62s %s\n' "with nothing declared the remedy check reports nothing" PASS; pass=$((pass+1)); } \
  || { printf '  FAIL  %-62s got [%s]\n' "the remedy check reported an undeclared line" "$got"; fail=$((fail+1)); }

# ── 17 · TRZ-198 · the header reader, on the REAL combined header ────────────────────────────────
# Counted, not trusted: the number of over-revoked lines the library reads must equal both the lines
# the generator wrote and the count the header itself states, or a format change would quietly shrink
# the tolerance to nothing (and the rehearsal would go red for a reason nobody could see).
RV="../../migrations/reverse/REVERSE.sql"
if [ -f "$RV" ]; then
  read_declared "$RV" "$W/r-res" "$W/r-rls" "$W/r-over"
  raw=$(grep ' over-revoked$' "$RV" | wc -l | tr -d ' '); got=$(wc -l < "$W/r-over" | tr -d ' ')
  stated=$(grep -oE '^-- [0-9]+ table privileges written' "$RV" | grep -oE '[0-9]+' | head -1)
  shaped=$(grep -E '^[a-z_]+\|public\.[a-z_0-9]+\|[A-Z]+$' "$W/r-over" | wc -l | tr -d ' ')
  if [ "$raw" -gt 0 ] && [ "$raw" -eq "$got" ] && [ "$got" -eq "${stated:-x}" ] && [ "$shaped" -eq "$got" ]; then
    printf '  ok    %-62s %s\n' "the real REVERSE.sql declares $got over-revoked privileges, all readable" PASS; pass=$((pass+1))
  else
    printf '  FAIL  %-62s raw=%s read=%s stated=%s shaped=%s\n' "the real combined header" "$raw" "$got" "${stated:-?}" "$shaped"; fail=$((fail+1))
  fi
else
  printf '  FAIL  %-62s\n' "no REVERSE.sql at $RV to read"; fail=$((fail+1))
fi

# ── 18 · the comparison plt05-reference-rehearsal.sh makes, built on the combined mode's `explained` ────────────────
# plt05 runs the same REVERSE.sql against three migrations and kept a copy of the loop that knew the enum labels and
# nothing else. On a baseline that holds the ten privileges 2d removes (the platform migration completes, so RLS is on
# and GRANT-BRIDGE.sql grants them: the Engine) it reported ten differences nothing explained, and its second apply
# differed by the same ten. Both comparisons now go through the library. This section runs the library's functions on a
# REAL diff of crafted fingerprints, an Engine-shaped baseline and what the reverse leaves of it, so the lines are in
# the format the script sees. The refusals are the point, as above: each REFUSED case must still be reported, and each
# is shown able to fail by mutating the real function. (apply-reverse-rehearsal.sh applies the same `explained` to each
# line inline; sections 16 and 17 test that rule, this one tests what plt05 builds on it.)
cat > "$W/eng-hdr" <<'HDR'
--     transport_mode += 'air_a2a'
--     public.ai_token_usage RLS stays enabled
--     public.ai_provider_api_keys authenticated SELECT over-revoked
--     public.ai_provider_api_keys service_role DELETE over-revoked
--     public.ai_provider_api_keys service_role INSERT over-revoked
--     public.ai_provider_api_keys service_role SELECT over-revoked
--     public.ai_provider_api_keys service_role UPDATE over-revoked
--     public.ai_token_usage authenticated SELECT over-revoked
--     public.ai_token_usage service_role DELETE over-revoked
--     public.ai_token_usage service_role INSERT over-revoked
--     public.ai_token_usage service_role SELECT over-revoked
--     public.ai_token_usage service_role UPDATE over-revoked
HDR
read_declared "$W/eng-hdr" "$W/e-res" "$W/e-rls" "$W/e-over"
: > "$W/none"

ENG_T=('public.accounts|r|true|false' 'public.ai_provider_api_keys|r|true|false' 'public.ai_token_usage|r|true|false')
ENG_C=('public.accounts.id|1|uuid|NO|' 'public.ai_provider_api_keys.id|1|uuid|NO|' 'public.ai_token_usage.id|1|uuid|NO|')
# What the bridge leaves on an Engine-shaped baseline: CRUD for both roles on both AI tables (16 privileges), and a
# platform grant the reverse must never touch. Sorted, as the fingerprint's own query sorts them.
ENG_G=()
while IFS= read -r _g; do ENG_G+=("$_g"); done < <(
  { echo 'authenticated|public.accounts|SELECT'
    for _t in ai_provider_api_keys ai_token_usage; do for _r in authenticated service_role; do for _p in DELETE INSERT SELECT UPDATE; do
      echo "$_r|public.$_t|$_p"
    done; done; done; } | LC_ALL=C sort)
tg_without() {   # TGRANTS := every member of ENG_G that is not a line of the file $1
  local _x; TGRANTS=()
  for _x in "${ENG_G[@]}"; do grep -qxF -e "$_x" "$1" || TGRANTS+=("$_x"); done
}
eng_case() {   # $1 = the file of grants the reverse removed. Leaves the baseline in $W/b18 and what is left in $W/r18
  reset; TABLES=("${ENG_T[@]}"); COLUMNS=("${ENG_C[@]}"); ENUMS=('public.transport_mode|1|road')
  TGRANTS=("${ENG_G[@]}"); fp "$W/b18"
  tg_without "$1"; fp "$W/r18"
}
ten_lines=$(sed 's/^/< /' "$W/e-over")

# $1 name   $2 the report wanted, exactly (one line per unexplained diff line, any order; empty for none)
# $3 residue file   $4 RLS file   $5 over-revoked file, or "-" for the three-argument call that passes none
# $6 optional tag: keep this diff as a refusal (or, tagged ok-, as an acceptance) for the mutations below
um() {
  local name="$1" want="$2" res="${3:-$W/e-res}" rls="${4:-$W/e-rls}" over="${5:-$W/e-over}" tag="${6:-}" got
  diff "$W/b18" "$W/r18" > "$W/d18"
  if [ "$over" = "-" ]; then got=$(unexplained_lines "$W/d18" "$res" "$rls" | LC_ALL=C sort)
  else got=$(unexplained_lines "$W/d18" "$res" "$rls" "$over" | LC_ALL=C sort); fi
  want=$(printf '%s' "$want" | LC_ALL=C sort)
  if [ "$got" = "$want" ]; then
    printf '  ok    %-62s %s\n' "$name" "$([ -z "$want" ] && echo explained || echo reported)"; pass=$((pass+1))
    # an acceptance (tag ok-<x>) is kept apart from the refusals: the mutations below expect those to report something
    if [ -n "$tag" ]; then case "$tag" in ok-*) cp "$W/d18" "$W/acc-${tag#ok-}.diff" ;; *) cp "$W/d18" "$W/ref-$tag.diff" ;; esac; fi
  else
    printf '  FAIL  %-62s\n' "$name"; fail=$((fail+1))
    printf '          wanted [%s]\n          got    [%s]\n' "$(printf '%s' "$want" | tr '\n' ';')" "$(printf '%s' "$got" | tr '\n' ';')"
  fi
}

# the case plt05 is in on the Engine: the reverse removed exactly the ten it declares
eng_case "$W/e-over"
diff "$W/b18" "$W/r18" > "$W/d18"
if [ "$(grep -c '^< ' "$W/d18")" = 10 ] && [ "$(grep -c '^> ' "$W/d18")" = 0 ]; then
  printf '  ok    %-62s %s\n' "premise: the reverse left ten baseline-only lines and added none" PASS; pass=$((pass+1))
else
  printf '  FAIL  %-62s\n' "premise: wanted ten '<' lines and no '>' line in the diff"; fail=$((fail+1)); sed 's/^/          /' "$W/d18" | head -5
fi
um "the ten declared privileges the reverse removed are all explained" "" "" "" "" "ok-ten"
um "REFUSED  the same diff when the caller passes no declaration" "$ten_lines" "" "" "-"
um "REFUSED  ... and when the declaration it passes is empty" "$ten_lines" "" "" "$W/none"
overrevoked_unrestored "$W/d18" "$W/e-over" > "$W/lost18"
if [ "$(wc -l < "$W/lost18" | tr -d ' ')" = 10 ]; then
  printf '  ok    %-62s %s\n' "overrevoked_unrestored reads the same ten back out of that diff" PASS; pass=$((pass+1))
else
  printf '  FAIL  %-62s\n' "overrevoked_unrestored did not return the ten the reverse removed"; fail=$((fail+1))
fi
# The lost set is what the second apply is allowed to lack, so a line counts as lost only if it is a declared line IN
# FULL: the tail of a declared grantee is not that privilege.
printf '%s\n' '< ated|public.ai_provider_api_keys|SELECT' '< authenticated|public.ai_provider_api_keys|SELECT' > "$W/dpart"
if [ "$(overrevoked_unrestored "$W/dpart" "$W/e-over")" = 'authenticated|public.ai_provider_api_keys|SELECT' ]; then
  printf '  ok    %-62s %s\n' "REFUSED  a lost privilege is a whole declared line, not a piece of one" PASS; pass=$((pass+1))
else
  printf '  FAIL  %-62s\n' "overrevoked_unrestored counted the tail of a declared line as lost"; fail=$((fail+1))
fi

# one more privilege removed than the header declares, on a declared table and then on a table nobody declared
{ cat "$W/e-over"; echo 'authenticated|public.ai_provider_api_keys|INSERT'; } > "$W/rm1"
eng_case "$W/rm1"
um "REFUSED  one more privilege removed on a declared table" '< authenticated|public.ai_provider_api_keys|INSERT' "" "" "" "extra-priv"
{ cat "$W/e-over"; echo 'authenticated|public.accounts|SELECT'; } > "$W/rm2"
eng_case "$W/rm2"
um "REFUSED  a privilege removed from a table nobody declared" '< authenticated|public.accounts|SELECT' "" "" "" "extra-table"

# a declared privilege the reverse ADDS (the baseline did not hold it) is a difference even though the header names it
printf '%s\n' 'service_role|public.ai_token_usage|DELETE' > "$W/rm3"
reset; TABLES=("${ENG_T[@]}"); COLUMNS=("${ENG_C[@]}"); ENUMS=('public.transport_mode|1|road')
tg_without "$W/rm3"; fp "$W/b18"
tg_without "$W/e-over"; TGRANTS+=('service_role|public.ai_token_usage|DELETE'); fp "$W/r18"
um "REFUSED  a declared privilege that appears on the ADDED side" '> service_role|public.ai_token_usage|DELETE' "" "" "" "added-priv"

# a column-level grant is a different line from the table-level one the header names
reset; TABLES=("${ENG_T[@]}"); COLUMNS=("${ENG_C[@]}"); ENUMS=('public.transport_mode|1|road')
CGRANTS=('authenticated|public.ai_provider_api_keys.account_id|SELECT' 'authenticated|public.ai_provider_api_keys.id|SELECT')
TGRANTS=("${ENG_G[@]}"); fp "$W/b18"
CGRANTS=('authenticated|public.ai_provider_api_keys.account_id|SELECT'); tg_without "$W/e-over"; fp "$W/r18"
um "REFUSED  a column-level grant removed from a declared table" '< authenticated|public.ai_provider_api_keys.id|SELECT' "" "" "" "column"

# the other two declared classes still work through the same function: enum labels, and RLS in one direction only
reset; TABLES=("${ENG_T[@]}"); COLUMNS=("${ENG_C[@]}"); ENUMS=('public.transport_mode|1|road'); TGRANTS=("${ENG_G[@]}"); fp "$W/b18"
ENUMS=('public.transport_mode|1|road' 'public.transport_mode|2|air_a2a' 'public.transport_mode|3|air_d2d'); tg_without "$W/e-over"; fp "$W/r18"
um "a declared enum label is explained and an undeclared one is reported" '> public.transport_mode|3|air_d2d' "" "" "" "label"
reset; TABLES=('public.accounts|r|true|false' 'public.ai_provider_api_keys|r|true|false' 'public.ai_token_usage|r|false|false')
COLUMNS=("${ENG_C[@]}"); TGRANTS=("${ENG_G[@]}"); fp "$W/b18"
TABLES=('public.accounts|r|true|false' 'public.ai_provider_api_keys|r|true|false' 'public.ai_token_usage|r|true|false'); tg_without "$W/e-over"; fp "$W/r18"
um "RLS gained on a declared table is explained" ""
reset; TABLES=('public.accounts|r|true|false' 'public.ai_provider_api_keys|r|false|false' 'public.ai_token_usage|r|true|false')
COLUMNS=("${ENG_C[@]}"); TGRANTS=("${ENG_G[@]}"); fp "$W/b18"
TABLES=('public.accounts|r|true|false' 'public.ai_provider_api_keys|r|true|false' 'public.ai_token_usage|r|true|false'); tg_without "$W/e-over"; fp "$W/r18"
um "REFUSED  RLS gained on a table nobody declared" $'< public.ai_provider_api_keys|r|false|false\n> public.ai_provider_api_keys|r|true|false' "" "" "" "rls-undeclared"
reset; TABLES=("${ENG_T[@]}"); COLUMNS=("${ENG_C[@]}"); TGRANTS=("${ENG_G[@]}"); fp "$W/b18"
TABLES=('public.accounts|r|true|false' 'public.ai_provider_api_keys|r|true|false' 'public.ai_token_usage|r|false|false'); tg_without "$W/e-over"; fp "$W/r18"
um "REFUSED  RLS LOST on the declared table" $'< public.ai_token_usage|r|true|false\n> public.ai_token_usage|r|false|false' "" "" "" "rls-lost"

# a host without pgsodium: the tables are bare, the baseline holds none of the ten, and the reverse has nothing to remove
reset; TABLES=("${ENG_T[@]}"); COLUMNS=("${ENG_C[@]}"); tg_without "$W/e-over"; fp "$W/b18"; cp "$W/b18" "$W/r18"
um "a baseline that holds none of the ten (no pgsodium) reports nothing" ""
diff "$W/b18" "$W/r18" > "$W/d18"; overrevoked_unrestored "$W/d18" "$W/e-over" > "$W/lost-none"
if [ ! -s "$W/lost-none" ]; then
  printf '  ok    %-62s %s\n' "... and none of the declared privileges counts as lost" PASS; pass=$((pass+1))
else
  printf '  FAIL  %-62s\n' "a privilege was counted as lost on a baseline that never held it"; fail=$((fail+1))
fi

# ── 18b · the second apply: it may lack what the reverse removed and nothing else ──────────────────────────────────
# Re-applying the three migrations does not grant the ten (the bridge does), so on the Engine the second apply differs
# from the first by exactly those lines. $W/a18 is the first apply, $W/p18 the second.
rp() {   # $1 name   $2 the report wanted, exactly   $3 the file of privileges really lost   $4 optional tag
  local name="$1" want="$2" lost="$3" tag="${4:-}" got
  diff "$W/a18" "$W/p18" > "$W/dre18"
  got=$(reapply_unexpected "$W/dre18" "$lost" | LC_ALL=C sort)
  want=$(printf '%s' "$want" | LC_ALL=C sort)
  if [ "$got" = "$want" ]; then
    printf '  ok    %-62s %s\n' "$name" "$([ -z "$want" ] && echo accepted || echo reported)"; pass=$((pass+1))
    if [ -n "$tag" ]; then case "$tag" in
      ok-*) cp "$W/dre18" "$W/racc-${tag#ok-}.diff"; cp "$lost" "$W/racc-${tag#ok-}.lost" ;;
      *)    cp "$W/dre18" "$W/rref-$tag.diff"; cp "$lost" "$W/rref-$tag.lost" ;;
    esac; fi
  else
    printf '  FAIL  %-62s\n' "$name"; fail=$((fail+1))
    printf '          wanted [%s]\n          got    [%s]\n' "$(printf '%s' "$want" | tr '\n' ';')" "$(printf '%s' "$got" | tr '\n' ';')"
  fi
}
reset; TABLES=("${ENG_T[@]}"); COLUMNS=("${ENG_C[@]}"); TGRANTS=("${ENG_G[@]}"); fp "$W/a18"
tg_without "$W/e-over"; fp "$W/p18"
rp "a second apply that lacks exactly the ten the reverse removed is accepted" "" "$W/lost18" "ok-ten"
rp "REFUSED  the same second apply when nothing was lost (no pgsodium)" "$ten_lines" "$W/lost-none" "nothing-lost"
head -9 "$W/lost18" > "$W/lost9"
rp "REFUSED  a declared privilege that was not really lost is reported" "< $(tail -1 "$W/lost18")" "$W/lost9" "not-lost"
{ cat "$W/e-over"; echo 'authenticated|public.accounts|SELECT'; } > "$W/rm2"
reset; TABLES=("${ENG_T[@]}"); COLUMNS=("${ENG_C[@]}"); TGRANTS=("${ENG_G[@]}"); fp "$W/a18"
tg_without "$W/rm2"; fp "$W/p18"
rp "REFUSED  a second apply that lost one more privilege than the reverse did" '< authenticated|public.accounts|SELECT' "$W/lost18" "lost-more"
tg_without "$W/e-over"; TGRANTS+=('anon|public.ai_token_usage|SELECT'); fp "$W/p18"
rp "REFUSED  a second apply that gained a privilege the first did not have" '> anon|public.ai_token_usage|SELECT' "$W/lost18" "gained"
printf '%s\n' 'service_role|public.ai_token_usage|DELETE' > "$W/rm3"
reset; TABLES=("${ENG_T[@]}"); COLUMNS=("${ENG_C[@]}"); tg_without "$W/rm3"; fp "$W/a18"
tg_without "$W/e-over"; TGRANTS+=('service_role|public.ai_token_usage|DELETE'); fp "$W/p18"
rp "REFUSED  a lost privilege that came back on the ADDED side" '> service_role|public.ai_token_usage|DELETE' "$W/lost18" "added-lost"
# a line that is only the TAIL of a lost one is not that privilege
reset; TABLES=("${ENG_T[@]}"); COLUMNS=("${ENG_C[@]}"); TGRANTS=("${ENG_G[@]}" 'ated|public.ai_provider_api_keys|SELECT'); fp "$W/a18"
tg_without "$W/e-over"; fp "$W/p18"
rp "REFUSED  a grantee that is only the tail of a lost one" '< ated|public.ai_provider_api_keys|SELECT' "$W/lost18" "partial"

# ── 18c · plt05's two comparisons, end to end on fingerprints ───────────────────────────────────────────────────────
# reverse_vs_baseline and reapply_vs_first are what the script calls. They hold the decisions that used to be typed into
# it: the declarations are read from a header, the fingerprints are diffed, a count decides, and the verdict is a return
# code. A grep for such lines in a script catches a deleted call and nothing else: a condition that accepts any
# difference, a count that ignores one side or a lost set that takes every removal all still contain the text of the
# call. So the decisions are functions, which this section runs, each of those widenings is a mutation in 18d, and
# section 19 runs the script itself against the same kind of damage.
CY_HDR="$W/eng-hdr"; RB_ARG=""; RB_R=""
chk() {   # $1 name  $2 what the run produced  $3 what it should have produced
  if [ "$2" = "$3" ]; then printf '  ok    %-62s %s\n' "$1" "$2"; pass=$((pass+1))
  else printf '  FAIL  %-62s got [%s], wanted [%s]\n' "$1" "$2" "$3"; fail=$((fail+1)); fi
}

# $1 name  $2 accepted|refused  $3 wanted CMP_LOST  $4 wanted CMP_UNEXPLAINED  $5 text the report must hold (or "")
# $6 tag: ref-<x> keeps the case as a refusal for the mutations, ok-<x> as an acceptance
# Reads $W/b18 (baseline), $RB_R or $W/r18 (after the reverse), $CY_HDR (the header) and $RB_ARG (the optional "rls").
rb() {
  local name="$1" want="$2" lost="$3" unexp="$4" needle="${5:-}" tag="${6:-}" r="${RB_R:-$W/r18}" rc bad="" s
  reverse_vs_baseline "$W/b18" "$r" "$CY_HDR" "$W/rb" ${RB_ARG:+"$RB_ARG"}; rc=$?
  if [ "$want" = accepted ]; then [ "$rc" -eq 0 ] || bad="$bad returned $rc;"; else [ "$rc" -ne 0 ] || bad="$bad returned 0;"; fi
  [ "$CMP_LOST" = "$lost" ] || bad="$bad CMP_LOST=$CMP_LOST, wanted $lost;"
  [ "$CMP_UNEXPLAINED" = "$unexp" ] || bad="$bad CMP_UNEXPLAINED=$CMP_UNEXPLAINED, wanted $unexp;"
  if [ -n "$needle" ] && ! grep -qF -e "$needle" "$W/rb-unexplained.txt" 2>/dev/null; then bad="$bad the report lacks [$needle];"; fi
  if [ -n "$bad" ]; then printf '  FAIL  %-62s%s\n' "$name" "$bad"; fail=$((fail+1)); return; fi
  printf '  ok    %-62s %s\n' "$name" "$want"; pass=$((pass+1))
  if [ -n "$tag" ]; then
    case "$tag" in ok-*) s="$W/rb-acc-${tag#ok-}" ;; *) s="$W/rb-ref-$tag" ;; esac
    cp "$W/b18" "$s.b"; if [ -f "$r" ]; then cp "$r" "$s.r"; elif [ -d "$r" ]; then cp -R "$r" "$s.r"; fi
    cp "$CY_HDR" "$s.hdr"; printf '%s' "$RB_ARG" > "$s.arg"
  fi
}

# the Engine: the reverse removed exactly the ten it declares
eng_case "$W/e-over"
rb "Engine-shaped: the ten declared privileges removed are accepted" accepted 10 0 "" "ok-engine"
chk "... and ten changed lines were explained, which the OK line prints" "$CMP_EXPLAINED" 10
# a host without pgsodium: the baseline holds none of the ten, so the reverse has nothing to remove
reset; TABLES=("${ENG_T[@]}"); COLUMNS=("${ENG_C[@]}"); tg_without "$W/e-over"; fp "$W/b18"; cp "$W/b18" "$W/r18"
rb "no pgsodium: nothing was held, nothing is lost, accepted" accepted 0 0 "" "ok-bare"
chk "... and nothing was explained, because nothing changed" "$CMP_EXPLAINED" 0
# the same Engine, with the reverse taking one privilege the header does not declare
eng_case "$W/rm1"
rb "REFUSED  one more privilege removed than the header declares" refused 10 1 'authenticated|public.ai_provider_api_keys|INSERT' "u-extra"
eng_case "$W/rm2"
rb "REFUSED  a privilege removed from a table nobody declared" refused 10 1 'authenticated|public.accounts|SELECT' "u-table"
# the live case: the header stops declaring one of the ten while 2d still removes it
grep -v 'ai_token_usage service_role UPDATE over-revoked' "$W/eng-hdr" > "$W/hdr9"
eng_case "$W/e-over"; CY_HDR="$W/hdr9"
rb "REFUSED  the header declares nine and the reverse removes ten" refused 9 1 'service_role|public.ai_token_usage|UPDATE' "u-hdr9"
CY_HDR="$W/eng-hdr"
# a declaration cannot be read at all: nothing is declared, so everything is a difference
CY_HDR="$W/no-such-header.sql"
rb "REFUSED  a reverse whose header cannot be read declares nothing" refused 0 10 "" "u-nohdr" 2>/dev/null
CY_HDR="$W/eng-hdr"
# row level security: plt05 tolerates none, the combined mode's directional rule only when asked for
reset; TABLES=('public.accounts|r|true|false' 'public.ai_provider_api_keys|r|true|false' 'public.ai_token_usage|r|false|false')
COLUMNS=("${ENG_C[@]}"); TGRANTS=("${ENG_G[@]}"); fp "$W/b18"
TABLES=('public.accounts|r|true|false' 'public.ai_provider_api_keys|r|true|false' 'public.ai_token_usage|r|true|false'); tg_without "$W/e-over"; fp "$W/r18"
rb "REFUSED  RLS gained on a declared table, which plt05 does not tolerate" refused 10 2 'public.ai_token_usage|r|true|false' "u-rls"
RB_ARG=rls
rb "... and accepted when the caller asks for the RLS class" accepted 10 0 "" "ok-rls"
reset; TABLES=("${ENG_T[@]}"); COLUMNS=("${ENG_C[@]}"); TGRANTS=("${ENG_G[@]}"); fp "$W/b18"
TABLES=('public.accounts|r|true|false' 'public.ai_provider_api_keys|r|true|false' 'public.ai_token_usage|r|false|false'); tg_without "$W/e-over"; fp "$W/r18"
rb "REFUSED  RLS LOST on the declared table, even when the class is asked for" refused 10 2 'public.ai_token_usage|r|false|false' "u-rlslost"
RB_ARG=""
# an enum label the header declares is tolerated, one it does not is not
reset; TABLES=("${ENG_T[@]}"); COLUMNS=("${ENG_C[@]}"); ENUMS=('public.transport_mode|1|road'); TGRANTS=("${ENG_G[@]}"); fp "$W/b18"
ENUMS=('public.transport_mode|1|road' 'public.transport_mode|2|air_a2a'); tg_without "$W/e-over"; fp "$W/r18"
rb "a declared enum label is accepted with the ten" accepted 10 0 "" "ok-label"
chk "... the label line and the two COUNTS lines are explained as well" "$CMP_EXPLAINED" 13
ENUMS=('public.transport_mode|1|road' 'public.transport_mode|2|air_a2a' 'public.transport_mode|3|air_d2d'); fp "$W/r18"
rb "REFUSED  an enum label the header does not declare" refused 10 1 'public.transport_mode|3|air_d2d' "u-label"
# a fingerprint that is not there is not "no difference"
eng_case "$W/e-over"; RB_R="$W/no-such-fingerprint.txt"
rb "REFUSED  a fingerprint that does not exist is refused, not read as no change" refused 0 -1 "" "t-missing" 2>/dev/null
RB_R=""
# an empty fingerprint is a dump that failed, and two of them are equal, which is not "nothing changed"
: > "$W/empty"; cp "$W/empty" "$W/b18"; cp "$W/empty" "$W/r18"
rb "REFUSED  two empty fingerprints are a failed dump, not no change" refused 0 -1 "" "t-empty" 2>/dev/null
# a path that is not a fingerprint at all: diff itself fails, and the comparison has to say so
eng_case "$W/e-over"; mkdir -p "$W/adir"; echo x > "$W/adir/x"; RB_R="$W/adir"
rb "REFUSED  a fingerprint that diff cannot read is refused" refused 0 -1 "" "t-dir" 2>/dev/null
RB_R=""
# a work prefix that cannot be written is refused, with the counters at -1 and not empty
eng_case "$W/e-over"
reverse_vs_baseline "$W/b18" "$W/r18" "$CY_HDR" "$W/no-such-dir/p" 2>/dev/null; rcx=$?
if [ "$rcx" -ne 0 ] && [ "$CMP_UNEXPLAINED" = -1 ] && [ "$CMP_LOST" = 0 ]; then
  printf '  ok    %-62s %s\n' "REFUSED  a work prefix that cannot be written, counters at -1" refused; pass=$((pass+1))
else
  printf '  FAIL  %-62s rc=%s unexplained=[%s] lost=[%s]\n' "an unwritable work prefix" "$rcx" "$CMP_UNEXPLAINED" "$CMP_LOST"; fail=$((fail+1))
fi
# the classes 2d really touches, and the ones nothing declares, come through reverse_vs_baseline as well
reset; TABLES=("${ENG_T[@]}"); COLUMNS=("${ENG_C[@]}"); ENUMS=('public.transport_mode|1|road')
CGRANTS=('authenticated|public.ai_provider_api_keys.account_id|SELECT' 'authenticated|public.ai_provider_api_keys.id|SELECT')
TGRANTS=("${ENG_G[@]}"); fp "$W/b18"
CGRANTS=('authenticated|public.ai_provider_api_keys.account_id|SELECT'); tg_without "$W/e-over"; fp "$W/r18"
rb "REFUSED  a column grant removed next to the ten (2d's revoke clears those too)" refused 10 1 'authenticated|public.ai_provider_api_keys.id|SELECT' "u-column"
reset; TABLES=("${ENG_T[@]}"); COLUMNS=("${ENG_C[@]}"); ENUMS=('public.transport_mode|1|road')
POLICIES=('public.ai_token_usage|ai_token_usage_read|PERMISSIVE|{authenticated}|SELECT|aa11|bb22'); TGRANTS=("${ENG_G[@]}"); fp "$W/b18"
POLICIES=('public.ai_token_usage|ai_token_usage_read|PERMISSIVE|{authenticated}|SELECT|zz99|bb22'); tg_without "$W/e-over"; fp "$W/r18"
rb "REFUSED  a policy redefined next to the ten" refused 10 2 'ai_token_usage_read' "u-policy"

# The cycle plt05 runs: baseline $W/b18, after the reverse $W/r18, first apply $W/a18, second apply $W/p18.
cycle_case() {   # $1 grants missing from baseline and first apply  $2 missing after the reverse  $3 missing after the second apply
  reset; TABLES=("${ENG_T[@]}"); COLUMNS=("${ENG_C[@]}"); ENUMS=('public.transport_mode|1|road')
  tg_without "$1"; fp "$W/b18"; fp "$W/a18"
  tg_without "$2"; fp "$W/r18"
  tg_without "$3"; fp "$W/p18"
}
# $1 name  $2 reverse comparison accepted|refused  $3 second-apply comparison accepted|refused
# $4 wanted CMP_LOST  $5 wanted CMP_REAPPLY_DIFF  $6 wanted CMP_REAPPLY_UNEXPECTED  $7 tag (ref-<x> / ok-<x>), as for rb
cy() {
  local name="$1" w6="$2" w8="$3" lost="$4" rdiff="$5" runexp="$6" tag="${7:-}" rc6 rc8 bad="" s p="${CY_P:-$W/p18}"
  reverse_vs_baseline "$W/b18" "$W/r18" "$CY_HDR" "$W/cy"; rc6=$?
  reapply_vs_first "$W/a18" "$p" "$W/cy-lost.txt" "$W/cy"; rc8=$?
  if [ "$w6" = accepted ]; then [ "$rc6" -eq 0 ] || bad="$bad reverse returned $rc6;"; else [ "$rc6" -ne 0 ] || bad="$bad reverse returned 0;"; fi
  if [ "$w8" = accepted ]; then [ "$rc8" -eq 0 ] || bad="$bad second apply returned $rc8;"; else [ "$rc8" -ne 0 ] || bad="$bad second apply returned 0;"; fi
  [ "$CMP_LOST" = "$lost" ] || bad="$bad CMP_LOST=$CMP_LOST, wanted $lost;"
  [ "$CMP_REAPPLY_DIFF" = "$rdiff" ] || bad="$bad CMP_REAPPLY_DIFF=$CMP_REAPPLY_DIFF, wanted $rdiff;"
  [ "$CMP_REAPPLY_UNEXPECTED" = "$runexp" ] || bad="$bad CMP_REAPPLY_UNEXPECTED=$CMP_REAPPLY_UNEXPECTED, wanted $runexp;"
  if [ -n "$bad" ]; then printf '  FAIL  %-62s%s\n' "$name" "$bad"; fail=$((fail+1)); return; fi
  printf '  ok    %-62s %s / %s\n' "$name" "$w6" "$w8"; pass=$((pass+1))
  if [ -n "$tag" ]; then
    case "$tag" in ok-*) s="$W/cy-acc-${tag#ok-}" ;; *) s="$W/cy-ref-$tag" ;; esac
    cp "$W/b18" "$s.b"; cp "$W/r18" "$s.r"; cp "$W/a18" "$s.a"; cp "$CY_HDR" "$s.hdr"
    if [ -f "$p" ]; then cp "$p" "$s.p"; elif [ -d "$p" ]; then cp -R "$p" "$s.p"; fi
  fi
}
: > "$W/nothing"
cycle_case "$W/nothing" "$W/e-over" "$W/e-over"
cy "Engine: the ten removed and still missing after the re-apply, accepted" accepted accepted 10 10 0 "ok-engine"
cycle_case "$W/e-over" "$W/e-over" "$W/e-over"
cy "no pgsodium: nothing lost and the two applies are identical, accepted" accepted accepted 0 0 0 "ok-bare"
{ cat "$W/e-over"; echo 'authenticated|public.accounts|SELECT'; } > "$W/rm2"
cycle_case "$W/nothing" "$W/rm2" "$W/rm2"
cy "REFUSED  an undeclared removal is no excuse in the second apply either" refused refused 10 11 1 "u-undeclared"
cycle_case "$W/nothing" "$W/e-over" "$W/rm2"
cy "REFUSED  the second apply lacks one more than the reverse removed" accepted refused 10 11 1 "u-lostmore"
cycle_case "$W/nothing" "$W/nothing" "$W/e-over"
cy "REFUSED  the second apply lacks ten the reverse never removed" accepted refused 0 10 10 "u-nevergone"
cycle_case "$W/nothing" "$W/e-over" "$W/e-over"; CY_P="$W/no-such-fingerprint.txt"
cy "REFUSED  a second-apply fingerprint that does not exist" accepted refused 10 -1 -1 "t-missing" 2>/dev/null
cycle_case "$W/nothing" "$W/e-over" "$W/e-over"; cp "$W/empty" "$W/a18"; CY_P="$W/empty"
cy "REFUSED  two empty apply fingerprints are a failed dump, not identical applies" accepted refused 10 -1 -1 "t-empty" 2>/dev/null
cycle_case "$W/nothing" "$W/e-over" "$W/e-over"; CY_P="$W/adir"
cy "REFUSED  a second-apply fingerprint that diff cannot read" accepted refused 10 -1 -1 "t-dir" 2>/dev/null
CY_P=""

# ── 18d · the refusals above can fail ──────────────────────────────────────────────────────────────────────────────
# Each mutation edits the text of the REAL function and is then tried on the cases saved above. If the edit does not
# change the text the mutation did not apply, and that is a failure of this test, so it cannot pass vacuously. A probe
# counts the saved cases the live function still treats the way the real one does, and a mutation has to leave none.
#   unexplained_lines     U1 report nothing at all    U2 look at the baseline-only side only    U3 forget the declaration
#   reapply_unexpected    R1 let the added side through    R2 match inside a line    R3 let every baseline-only line
#                         through    R4 report nothing
#   overrevoked_unrestored  O1 match inside a line
#   reverse_vs_baseline   V1 carry on after a diff that failed    V2 report nothing    V3 count every baseline-only line
#                         as lost    V4 return 0 whatever was found    V5 tolerate RLS whether asked or not
#                         V6 leave the AI tables out of the report    V7 leave column grants out    V8 leave policies out
#                         V9 accept empty fingerprints
#   reapply_vs_first      W1 carry on after a diff that failed    W2 return 0 whatever was found    W3 ignore what was
#                         lost    W4 count nothing    W5 accept empty fingerprints
mutfn() {   # $1 original function text   $2 sed expression -> MUT, or returns 1 when the edit changed nothing
  MUT=$(printf '%s\n' "$1" | sed "$2"); [ "$MUT" != "$1" ]
}
ul_probe() {   # $1 glob of saved diffs   $2 report|silent: what the real unexplained_lines does with them
  local d out; PROBE_TOTAL=0; PROBE_REAL=0
  for d in $1; do
    PROBE_TOTAL=$((PROBE_TOTAL+1)); out=$(unexplained_lines "$d" "$W/e-res" "$W/e-rls" "$W/e-over")
    if [ "$2" = report ]; then [ -n "$out" ] && PROBE_REAL=$((PROBE_REAL+1)); else [ -z "$out" ] && PROBE_REAL=$((PROBE_REAL+1)); fi
  done
}
ru_probe() {   # the same for reapply_unexpected, each saved diff with its own lost file
  local d out; PROBE_TOTAL=0; PROBE_REAL=0
  for d in $1; do
    PROBE_TOTAL=$((PROBE_TOTAL+1)); out=$(reapply_unexpected "$d" "${d%.diff}.lost")
    if [ "$2" = report ]; then [ -n "$out" ] && PROBE_REAL=$((PROBE_REAL+1)); else [ -z "$out" ] && PROBE_REAL=$((PROBE_REAL+1)); fi
  done
}
or_probe() {   # overrevoked_unrestored: of two baseline-only lines only the whole declared one is lost
  PROBE_TOTAL=1; PROBE_REAL=0
  if [ "$(overrevoked_unrestored "$W/dpart" "$W/e-over")" = 'authenticated|public.ai_provider_api_keys|SELECT' ]; then PROBE_REAL=1; fi
}
rb_probe() {   # $1 glob of saved .b files   $2 accepted|refused: what the real reverse_vs_baseline does with them
  local f s rc a; PROBE_TOTAL=0; PROBE_REAL=0
  for f in $1; do
    s="${f%.b}"; PROBE_TOTAL=$((PROBE_TOTAL+1)); a=$(cat "$s.arg")
    reverse_vs_baseline "$f" "$s.r" "$s.hdr" "$W/rbp" ${a:+"$a"} 2>/dev/null; rc=$?
    if [ "$2" = refused ]; then [ "$rc" -ne 0 ] && PROBE_REAL=$((PROBE_REAL+1)); else [ "$rc" -eq 0 ] && PROBE_REAL=$((PROBE_REAL+1)); fi
  done
}
cy_probe() {   # $1 glob of saved .b files   $2 which comparison, 6 (the reverse) or 8 (the second apply)   $3 accepted|refused
  local f s rc; PROBE_TOTAL=0; PROBE_REAL=0
  for f in $1; do
    s="${f%.b}"; PROBE_TOTAL=$((PROBE_TOTAL+1))
    reverse_vs_baseline "$f" "$s.r" "$s.hdr" "$W/cyp" 2>/dev/null; rc=$?
    if [ "$2" = 8 ]; then reapply_vs_first "$s.a" "$s.p" "$W/cyp-lost.txt" "$W/cyp" 2>/dev/null; rc=$?; fi
    if [ "$3" = refused ]; then [ "$rc" -ne 0 ] && PROBE_REAL=$((PROBE_REAL+1)); else [ "$rc" -eq 0 ] && PROBE_REAL=$((PROBE_REAL+1)); fi
  done
}
# the real functions first, so a case that already behaves the other way cannot pass as "flipped" ($1 name, $2 the least
# number of cases expected, then the probe and its arguments)
real_is_real() {
  local name="$1" least="$2"; shift 2; "$@"
  if [ "$PROBE_TOTAL" -ge "$least" ] && [ "$PROBE_REAL" -eq "$PROBE_TOTAL" ]; then
    printf '  ok    %-62s %s\n' "the real $name behaves as saved on all $PROBE_TOTAL cases" PASS; pass=$((pass+1))
  else
    printf '  FAIL  %-62s\n' "the real $name behaves as saved on $PROBE_REAL of $PROBE_TOTAL cases (wanted at least $least)"; fail=$((fail+1))
  fi
}
real_is_real unexplained_lines 7 ul_probe "$W/ref-*.diff" report
real_is_real "unexplained_lines (acceptance)" 1 ul_probe "$W/acc-*.diff" silent
real_is_real reapply_unexpected 6 ru_probe "$W/rref-*.diff" report
real_is_real overrevoked_unrestored 1 or_probe
real_is_real "reverse_vs_baseline (refusals)" 12 rb_probe "$W/rb-ref-*.b" refused
real_is_real "reverse_vs_baseline (acceptances)" 4 rb_probe "$W/rb-acc-*.b" accepted
real_is_real "reapply_vs_first (refusals)" 6 cy_probe "$W/cy-ref-*.b" 8 refused
real_is_real "reapply_vs_first (acceptances)" 2 cy_probe "$W/cy-acc-*.b" 8 accepted
# $1 name  $2 function  $3 sed expression  then the probe and its arguments. The mutated function has to flip EVERY case.
mutation() {
  local name="$1" fn="$2" expr="$3" orig; shift 3
  orig=$(declare -f "$fn")
  if ! mutfn "$orig" "$expr"; then
    printf '  FAIL  %-62s\n' "$name: the mutation did not apply (the text it edits was not found)"; fail=$((fail+1)); return
  fi
  eval "$MUT"; "$@"; eval "$orig"
  if [ "$PROBE_TOTAL" -gt 0 ] && [ "$PROBE_REAL" -eq 0 ]; then
    printf '  ok    %-62s %s\n' "$name" "flips $PROBE_TOTAL of $PROBE_TOTAL"; pass=$((pass+1))
  else
    printf '  FAIL  %-62s %s of %s still behave as the real rule\n' "$name" "$PROBE_REAL" "$PROBE_TOTAL"; fail=$((fail+1))
  fi
}
mutation "U1 reporting nothing flips every refusal" unexplained_lines 's/explained "\$_l" "\$2" "\$3" "\${4:-}" ||/true ||/' ul_probe "$W/ref-*.diff" report
mutation "U2 looking at the baseline-only side flips the added-side refusal" unexplained_lines "s/'<'\* | '>'\*)/'<'*)/" ul_probe "$W/ref-added-priv.diff" report
mutation "U3 forgetting the declaration turns the accepted ten red" unexplained_lines 's/"\${4:-}"/""/' ul_probe "$W/acc-ten.diff" silent
mutation "R1 letting the added side through flips the lost-came-back refusal" reapply_unexpected 's/\[ "\${_l:0:1}" = "<" \] && //' ru_probe "$W/rref-added-lost.diff" report
mutation "R2 matching inside a line flips the tail refusal" reapply_unexpected 's/grep -qxF -e/grep -qF -e/' ru_probe "$W/rref-partial.diff" report
mutation "R3 letting every baseline-only line through flips its refusals" reapply_unexpected \
  's/\[ "\${_l:0:1}" = "<" \] && grep -qxF -e "\${_l:2}" "\$2"/[ "${_l:0:1}" = "<" ]/' \
  ru_probe "$W/rref-not-lost.diff $W/rref-lost-more.diff $W/rref-nothing-lost.diff $W/rref-partial.diff" report
mutation "R4 reporting nothing flips every second-apply refusal" reapply_unexpected 's/printf .%s\\n. "\$_l";/:;/' ru_probe "$W/rref-*.diff" report
mutation "O1 matching inside a line makes the tail of a declared line lost" overrevoked_unrestored 's/grep -qxF -e/grep -qF -e/' or_probe
mutation "V1 carrying on after a diff that failed flips the unreadable-fingerprint refusal" reverse_vs_baseline \
  's/\[ "\$_rc" -le 1 \] || return 2;//' rb_probe "$W/rb-ref-t-dir.b" refused
mutation "V2 reporting nothing flips every undeclared-difference refusal" reverse_vs_baseline \
  's/unexplained_lines .* > "\$_w-unexplained.txt"/: > "$_w-unexplained.txt"/' rb_probe "$W/rb-ref-u-*.b" refused
mutation "V3 counting every baseline-only line as lost lets the second apply off" reverse_vs_baseline \
  's|overrevoked_unrestored "\$_w-diff.txt" "\$_w-over.txt"|sed -n "s/^< //p" "$_w-diff.txt"|' cy_probe "$W/cy-ref-u-undeclared.b" 8 refused
mutation "V4 returning 0 whatever was found flips every refusal" reverse_vs_baseline \
  's/\[ "\$CMP_UNEXPLAINED" -eq 0 \]$/true/' rb_probe "$W/rb-ref-u-*.b" refused
mutation "V5 tolerating RLS whether asked or not flips the RLS refusal" reverse_vs_baseline \
  's/\[ "\${5:-}" != "rls" \]/false/' rb_probe "$W/rb-ref-u-rls.b" refused
mutation "V6 filtering the report of the AI tables flips the refusals that name them" reverse_vs_baseline \
  's/> "\$_w-unexplained.txt"/| grep -v public.ai_ > "$_w-unexplained.txt"/' \
  rb_probe "$W/rb-ref-u-extra.b $W/rb-ref-u-hdr9.b $W/rb-ref-u-rls.b $W/rb-ref-u-rlslost.b $W/rb-ref-u-nohdr.b" refused
mutation "V7 leaving column grants out of the report flips the column refusal" reverse_vs_baseline \
  's/> "\$_w-unexplained.txt"/| grep -vE "^[<>] [a-z_]+[|]public[.][a-z_0-9]+[.][a-z_0-9]+[|]" > "$_w-unexplained.txt"/' \
  rb_probe "$W/rb-ref-u-column.b" refused
mutation "V8 leaving policies out of the report flips the policy refusal" reverse_vs_baseline \
  's/> "\$_w-unexplained.txt"/| grep -vE "^[<>] public[.][a-z_0-9]+[|][a-z_0-9]+[|](PERMISSIVE|RESTRICTIVE)[|]" > "$_w-unexplained.txt"/' \
  rb_probe "$W/rb-ref-u-policy.b" refused
mutation "V9 accepting empty fingerprints flips the empty-pair refusal" reverse_vs_baseline \
  's/\[ -s "\$1" \] && \[ -s "\$2" \] || return 2;//' rb_probe "$W/rb-ref-t-empty.b" refused
mutation "W1 carrying on after a diff that failed flips the unreadable-fingerprint refusal" reapply_vs_first \
  's/\[ "\$_rc" -le 1 \] || return 2;//' cy_probe "$W/cy-ref-t-dir.b" 8 refused
mutation "W5 accepting empty fingerprints flips the empty second-apply refusal" reapply_vs_first \
  's/\[ -s "\$1" \] && \[ -s "\$2" \] || return 2;//' cy_probe "$W/cy-ref-t-empty.b" 8 refused
mutation "W2 returning 0 whatever was found flips every second-apply refusal" reapply_vs_first \
  's/\[ "\$CMP_REAPPLY_UNEXPECTED" -eq 0 \]$/true/' cy_probe "$W/cy-ref-u-*.b" 8 refused
mutation "W3 ignoring what was lost turns the accepted Engine cycle red" reapply_vs_first \
  's/reapply_unexpected "\$_w-reapply-diff.txt" "\$3"/reapply_unexpected "$_w-reapply-diff.txt" "$_w-reapply-diff.txt"/' cy_probe "$W/cy-acc-engine.b" 8 accepted
mutation "W4 counting nothing flips every second-apply refusal" reapply_vs_first \
  's/CMP_REAPPLY_UNEXPECTED=\$(wc -l .*$/CMP_REAPPLY_UNEXPECTED=0;/' cy_probe "$W/cy-ref-u-*.b" 8 refused

# ── 19 · the real plt05-reference-rehearsal.sh, run on canned fingerprints with the database tools replaced ────────
# 18c and 18d test the functions the script calls. This runs the SCRIPT, from a scratch tree: createdb and dropdb are
# stand-ins, psql is a stand-in that answers the handful of calls the script makes, and dump_schema hands over four
# canned fingerprints in the order the script asks for them (the baseline, after the apply, after the reverse, after the
# second apply). No database is involved and a run takes a fraction of a second. What this buys is the glue: a line added
# after the ones a grep would look for, which turns a failure back into a pass, passes any grep for the call and cannot
# pass a run of the classes the scenarios carry (grants, a column grant, row level security, a leftover column; 18c adds
# enum labels and policies at function level). The stand-in psql also writes down every command line it receives, whole,
# and each scenario demands the exact sequence the script is meant to make, because a line that acts on the database
# (running the bridge on the real database before the fingerprint, for one) changes nothing a fingerprint canned in advance
# can show.
# Each scenario states what the script must print and return. The real script has to meet all of them, and every damaged
# copy of it below has to break at least one. Not reached: the --self-test path (it needs a REVERSE.sql that really drops
# tenant_config), the platform accounting of step 1 and the apply failures (those need a psql that fails). None of the
# three is changed by the comparison this section tests.
PLT="../plt05-reference-rehearsal.sh"
HS="$W/hs"; mkdir -p "$HS"
cat > "$HS/schema-dump.sh" <<'EOF'
dump_schema() {
  local n; n=$(cat "$FAKE_ROOT/.n" 2>/dev/null || echo 0); n=$((n + 1)); echo "$n" > "$FAKE_ROOT/.n"
  cp "$FAKE_ROOT/fp/$n.txt" "$2"
}
EOF
cat > "$HS/psql" <<'EOF'
#!/bin/bash
# The calls plt05 makes: -f <file> (the shim, a migration, the bridge or the reverse) and -c <sql> (alter database, or the
# count of seeded codes). Every command line it receives is written down whole, with the scratch root and the database name
# replaced so that two runs read the same. One it does not know is written down as "unknown" and refused out loud (exit 99),
# so a script that starts doing something new can neither get an answer by accident nor have the attempt go unseen.
norm=$(printf '%s' "$*" | sed -E "s#$FAKE_ROOT#ROOT#g; s#trizel_plt05_[0-9]+#DB#g; s#/tmp/trizmig/shim4.sql#ROOT/domestic/migrations/shim/supabase-shim.sql#g")
known=0; prev=""; out=""
for a in "$@"; do
  if [ "$prev" = "-f" ]; then
    known=1
    case "$(basename "$a")" in
      *_dom003_*) echo applied > "$FAKE_ROOT/state" ;;
      REVERSE*)   echo reversed > "$FAKE_ROOT/state" ;;
    esac
  fi
  prev="$a"
done
case "$*" in
  *"alter database"*) known=1 ;;
  *"-At"*) known=1; if [ "$(cat "$FAKE_ROOT/state" 2>/dev/null)" = applied ]; then out=10; else out=0; fi ;;
esac
if [ "$known" -eq 0 ]; then
  echo "unknown psql $norm" >> "$FAKE_ROOT/calls.log"
  echo "fake psql: a call it does not know: $*" >&2; exit 99
fi
echo "psql $norm" >> "$FAKE_ROOT/calls.log"
[ -n "$out" ] && echo "$out"
exit 0
EOF
printf '#!/bin/bash\necho createdb >> "$FAKE_ROOT/calls.log"\nexit 0\n' > "$HS/createdb"
printf '#!/bin/bash\necho dropdb >> "$FAKE_ROOT/calls.log"\nexit 0\n' > "$HS/dropdb"
chmod +x "$HS/psql" "$HS/createdb" "$HS/dropdb"
# The calls the script is meant to make, word for word: the database, the shim, the three platform files and the bridge
# (once, before the baseline is fingerprinted), the three migrations, the reverse, the three migrations again, and the
# database dropped on the way out. The count is the seeded-code query after each stage. A damaged copy that runs
# something else through psql, in another file, another command line or another statement, changes a line here. One that
# calls a client by absolute path, or a different client, is not seen by a stand-in found through PATH.
H_M="ROOT/apps/web/supabase/migrations"
H_TG="psql -q -v ON_ERROR_STOP=1 -d DB -f $H_M"
H_CNT="psql -At -d DB -c select count(*) from public.locations where location_code in ('AAA','BBB','CCC','DDD','EEE','FFF','GGG','HHH','III','JJJ')"
{ echo createdb
  echo 'psql -q -d DB -c alter database "DB" set search_path to public, extensions;'
  echo "psql -q -v ON_ERROR_STOP=1 -d DB -f ROOT/domestic/migrations/shim/supabase-shim.sql"
  for i in 1 2 3; do echo "$H_TG/2025010100000${i}_platform_${i}.sql"; done
  echo "psql -q -d DB -f migrations/grants/GRANT-BRIDGE.sql"; echo "$H_CNT"
  for m in 20260823140003_dom002_tenant_config 20260823140004_dom003_indian_reference_data 20260823140005_dom004_transport_modes_and_divisors; do echo "$H_TG/$m.sql"; done
  echo "$H_CNT"; echo "psql -q -v ON_ERROR_STOP=1 -d DB -f migrations/reverse/REVERSE.sql"; echo "$H_CNT"
  for m in 20260823140003_dom002_tenant_config 20260823140004_dom003_indian_reference_data 20260823140005_dom004_transport_modes_and_divisors; do echo "$H_TG/$m.sql"; done
  echo "$H_CNT"; echo dropdb; } > "$HS/calls.expected"

# $1 the script to run  $2 the library to give it  $3 the REVERSE.sql  -> prints the root of a new scratch tree
h_tree() {
  local r m i c; r=$(mktemp -d "$W/h.XXXXXX")
  mkdir -p "$r/domestic/scripts/lib" "$r/domestic/migrations/reverse" "$r/domestic/migrations/grants" \
           "$r/domestic/migrations/shim" "$r/apps/web/supabase/migrations" "$r/bin" "$r/fp"
  cp "$1" "$r/domestic/scripts/plt05-reference-rehearsal.sh"
  cp "$2" "$r/domestic/scripts/lib/declared-tolerance.sh"
  cp "$HS/schema-dump.sh" "$r/domestic/scripts/lib/schema-dump.sh"
  cp "$3" "$r/domestic/migrations/reverse/REVERSE.sql"
  : > "$r/domestic/migrations/grants/GRANT-BRIDGE.sql"; : > "$r/domestic/migrations/shim/supabase-shim.sql"
  cp "$HS/psql" "$HS/createdb" "$HS/dropdb" "$r/bin/"
  m="$r/apps/web/supabase/migrations"
  for i in 1 2 3; do echo "select $i;" > "$m/2025010100000${i}_platform_${i}.sql"; done
  echo "select 2;" > "$m/20260823140003_dom002_tenant_config.sql"
  echo "select 5;" > "$m/20260823140005_dom004_transport_modes_and_divisors.sql"
  for c in AAA BBB CCC DDD EEE FFF GGG HHH III JJJ; do echo "  ('$c', 1),"; done > "$m/20260823140004_dom003_indian_reference_data.sql"
  printf '%s' "$r"
}
# $1 the tree  $2 the directory holding the four fingerprints -> $HOUT (everything the script printed) and $HRC (its exit code)
h_run() {
  cp "$2"/[1-4].txt "$1/fp/"
  HOUT=$( cd "$1/domestic" && FAKE_ROOT="$1" PATH="$1/bin:$PATH" env -u TRIZEL_REPO bash scripts/plt05-reference-rehearsal.sh 2>&1 ); HRC=$?
  HROOT="$1"
}

# The four fingerprints of a scenario. $1 name  $2 grants missing from the baseline  $3 missing after the reverse
# $4 missing after the second apply. The apply adds a table the reverse takes away again, so the apply is never "nothing".
{ cat "$W/e-over"; echo 'authenticated|public.accounts|SELECT'; } > "$W/rm2"
h_std() {
  mkdir -p "$HS/$1"
  reset; TABLES=("${ENG_T[@]}"); COLUMNS=("${ENG_C[@]}"); ENUMS=('public.transport_mode|1|road')
  tg_without "$2"; fp "$HS/$1/1.txt"
  tg_without "$3"; fp "$HS/$1/3.txt"
  TABLES+=('public.tenant_config|r|true|false'); COLUMNS+=('public.tenant_config.id|1|uuid|NO|')
  tg_without "$2"; fp "$HS/$1/2.txt"
  tg_without "$4"; fp "$HS/$1/4.txt"
}
h_std engine        "$W/nothing" "$W/e-over" "$W/e-over"
h_std bare          "$W/e-over"  "$W/e-over" "$W/e-over"
h_std undeclared    "$W/nothing" "$W/rm2"    "$W/rm2"
h_std hdr9          "$W/nothing" "$W/e-over" "$W/e-over"
h_std reapply-more  "$W/nothing" "$W/e-over" "$W/rm2"
h_std never-gone    "$W/nothing" "$W/nothing" "$W/e-over"
# row level security gained on a table the header declares, with the ten removed as usual
mkdir -p "$HS/rls"
reset; COLUMNS=("${ENG_C[@]}"); ENUMS=('public.transport_mode|1|road')
TABLES=('public.accounts|r|true|false' 'public.ai_provider_api_keys|r|true|false' 'public.ai_token_usage|r|false|false')
tg_without "$W/nothing"; fp "$HS/rls/1.txt"
TABLES=('public.accounts|r|true|false' 'public.ai_provider_api_keys|r|true|false' 'public.ai_token_usage|r|true|false')
tg_without "$W/e-over"; fp "$HS/rls/3.txt"
TABLES+=('public.tenant_config|r|true|false'); COLUMNS+=('public.tenant_config.id|1|uuid|NO|')
fp "$HS/rls/4.txt"
TABLES=('public.accounts|r|true|false' 'public.ai_provider_api_keys|r|true|false' 'public.ai_token_usage|r|false|false' 'public.tenant_config|r|true|false')
tg_without "$W/nothing"; fp "$HS/rls/2.txt"
# the reverse leaves a column behind and the second apply comes back identical: only step 6 can fail this run
mkdir -p "$HS/leftover"
reset; TABLES=("${ENG_T[@]}"); COLUMNS=("${ENG_C[@]}"); ENUMS=('public.transport_mode|1|road')
tg_without "$W/nothing"; fp "$HS/leftover/1.txt"
COLUMNS+=('public.tenant_config.id|1|uuid|NO|'); tg_without "$W/e-over"; fp "$HS/leftover/3.txt"
TABLES+=('public.tenant_config|r|true|false'); tg_without "$W/nothing"; fp "$HS/leftover/2.txt"; fp "$HS/leftover/4.txt"
# a column grant removed next to the ten
mkdir -p "$HS/column"
reset; TABLES=("${ENG_T[@]}"); COLUMNS=("${ENG_C[@]}"); ENUMS=('public.transport_mode|1|road')
CGRANTS=('authenticated|public.ai_provider_api_keys.account_id|SELECT' 'authenticated|public.ai_provider_api_keys.id|SELECT')
tg_without "$W/nothing"; fp "$HS/column/1.txt"
CGRANTS=('authenticated|public.ai_provider_api_keys.account_id|SELECT'); tg_without "$W/e-over"; fp "$HS/column/3.txt"; fp "$HS/column/4.txt"
TABLES+=('public.tenant_config|r|true|false'); COLUMNS+=('public.tenant_config.id|1|uuid|NO|')
CGRANTS=('authenticated|public.ai_provider_api_keys.account_id|SELECT' 'authenticated|public.ai_provider_api_keys.id|SELECT')
tg_without "$W/nothing"; fp "$HS/column/2.txt"
TABLES=("${ENG_T[@]}" 'public.tenant_config|r|true|false'); CGRANTS=('authenticated|public.ai_provider_api_keys.account_id|SELECT')
tg_without "$W/e-over"; fp "$HS/column/4.txt"

H_SCENARIOS="undeclared leftover reapply-more engine hdr9 never-gone bare rls column"
h_hdr() { case "$1" in hdr9) printf '%s' "$W/hdr9" ;; *) printf '%s' "$W/eng-hdr" ;; esac; }
H_BAD=0; H_MSG=""
hx() {   # $1 must|not  $2 text, looked for in what the script printed
  case "$1" in
    must) printf '%s\n' "$HOUT" | grep -qF -e "$2" || { H_BAD=$((H_BAD+1)); H_MSG="$H_MSG [missing: $2]"; } ;;
    not)  if printf '%s\n' "$HOUT" | grep -qF -e "$2"; then H_BAD=$((H_BAD+1)); H_MSG="$H_MSG [unexpected: $2]"; fi ;;
  esac
}
# $1 scenario: what the script must have printed and returned for it ($HOUT and $HRC) -> H_BAD, H_MSG
h_judge() {
  local want=1
  H_BAD=0; H_MSG=""
  case "$1" in engine|bare) want=0 ;; esac
  [ "$HRC" -eq "$want" ] || { H_BAD=$((H_BAD+1)); H_MSG="$H_MSG [exit $HRC, wanted $want]"; }
  cmp -s "$HROOT/calls.log" "$HS/calls.expected" || { H_BAD=$((H_BAD+1)); H_MSG="$H_MSG [the psql calls are not the expected sequence]"; }
  case "$1" in
    engine)
      hx must "PLT-05 REHEARSAL VERDICT: PASS"
      hx must "✓ back to the baseline, except 10 differences the header declares (10 of them over-revoked privileges)"
      hx must "✓ identical to the first apply, except the 10 declared over-revoked privileges"
      hx must "the remedy is not run here" ;;
    bare)
      hx must "PLT-05 REHEARSAL VERDICT: PASS"
      hx must "✓ back to the baseline"
      hx not  "back to the baseline, except"
      hx must "✓ identical to the first apply"
      hx not  "the remedy is not run here" ;;
    undeclared)
      hx must "PLT-05 REHEARSAL VERDICT: FAIL"
      hx must "← FAIL: 1 schema differences the reverse did not explain"
      hx must "< authenticated|public.accounts|SELECT"
      hx must "← FAIL: the second apply produced a different schema from the first" ;;
    hdr9)
      hx must "PLT-05 REHEARSAL VERDICT: FAIL"
      hx must "← FAIL: 1 schema differences the reverse did not explain"
      hx must "< service_role|public.ai_token_usage|UPDATE"
      hx must "← FAIL: the second apply produced a different schema from the first" ;;
    reapply-more)
      hx must "PLT-05 REHEARSAL VERDICT: FAIL"
      hx must "✓ back to the baseline, except 10 differences"
      hx must "← FAIL: the second apply produced a different schema from the first"
      hx must "< authenticated|public.accounts|SELECT" ;;
    never-gone)
      hx must "PLT-05 REHEARSAL VERDICT: FAIL"
      hx must "✓ back to the baseline"
      hx must "← FAIL: the second apply produced a different schema from the first" ;;
    leftover)
      hx must "PLT-05 REHEARSAL VERDICT: FAIL"
      hx must "schema differences the reverse did not explain"
      hx must "✓ identical to the first apply"
      hx not  "← FAIL: the second apply" ;;
    rls)
      hx must "PLT-05 REHEARSAL VERDICT: FAIL"
      hx must "← FAIL: 2 schema differences the reverse did not explain"
      hx must "> public.ai_token_usage|r|true|false" ;;
    column)
      hx must "PLT-05 REHEARSAL VERDICT: FAIL"
      hx must "← FAIL: 1 schema differences the reverse did not explain"
      hx must "< authenticated|public.ai_provider_api_keys.id|SELECT"
      hx must "← FAIL: the second apply produced a different schema from the first" ;;
  esac
}
h_desc() {
  case "$1" in
    engine)       echo "the Engine: ten removed, still missing after the re-apply, PASS" ;;
    bare)         echo "no pgsodium: nothing held, nothing lost, identical applies, PASS" ;;
    undeclared)   echo "REFUSED  an undeclared removal, in the reverse and again in the re-apply" ;;
    hdr9)         echo "REFUSED  the header declares nine and the reverse removes ten" ;;
    reapply-more) echo "REFUSED  the second apply lacks one more than the reverse removed" ;;
    never-gone)   echo "REFUSED  the second apply lacks ten the reverse never removed" ;;
    leftover)     echo "REFUSED  the reverse leaves a column behind, the re-apply is identical" ;;
    rls)          echo "REFUSED  row level security gained on a declared table" ;;
    column)       echo "REFUSED  a column grant removed next to the ten" ;;
  esac
}
for sc in $H_SCENARIOS; do
  root=$(h_tree "$PLT" ./declared-tolerance.sh "$(h_hdr "$sc")"); h_run "$root" "$HS/$sc"; h_judge "$sc"
  if [ "$H_BAD" -eq 0 ]; then
    printf '  ok    %-62s %s\n' "plt05: $(h_desc "$sc")" "exit $HRC"; pass=$((pass+1))
  else
    printf '  FAIL  %-62s%s\n' "plt05: $(h_desc "$sc")" "$H_MSG"; fail=$((fail+1))
    printf '%s\n' "$HOUT" | tail -12 | sed 's/^/          /'
  fi
done

# every scenario against a damaged copy: it has to break at least one. $1 script|lib: which file the damage is in ($W/gm.sh)
h_matrix() {
  local sc root script="$PLT" lib=./declared-tolerance.sh; H_FIRST=""
  if [ "$1" = script ]; then script="$W/gm.sh"; else lib="$W/gm.sh"; fi
  for sc in $H_SCENARIOS; do
    root=$(h_tree "$script" "$lib" "$(h_hdr "$sc")"); h_run "$root" "$HS/$sc"; h_judge "$sc"
    if [ "$H_BAD" -gt 0 ]; then H_FIRST="$sc"; return 1; fi
  done
  return 0
}
h_mut() {   # $1 name  $2 script|lib
  local orig="$PLT"; [ "$2" = lib ] && orig=./declared-tolerance.sh
  if [ ! -s "$W/gm.sh" ] || cmp -s "$W/gm.sh" "$orig"; then
    printf '  FAIL  %-62s\n' "$1: the damage did not apply"; fail=$((fail+1)); return
  fi
  if h_matrix "$2"; then
    printf '  FAIL  %-62s\n' "$1: NOT caught, every scenario still behaves"; fail=$((fail+1))
  else
    printf '  ok    %-62s %s\n' "$1" "broke scenario $H_FIRST"; pass=$((pass+1))
  fi
}
# the ways to damage a copy, on a fixed string and not a pattern (awk index() and ENVIRON, so nothing needs escaping)
gm_before()   { M="$1" T="$2" awk '!d && index($0, ENVIRON["M"]) { print ENVIRON["T"]; d=1 } { print }' "$PLT" > "$W/gm.sh"; }
gm_after()    { M="$1" T="$2" awk '{ print } !d && index($0, ENVIRON["M"]) { print ENVIRON["T"]; d=1 }' "$PLT" > "$W/gm.sh"; }
gm_dropnext() { M="$1" awk 's { s=0; next } { print } !d && index($0, ENVIRON["M"]) { s=1; d=1 }' "$PLT" > "$W/gm.sh"; }
gm_after2()   { M="$1" N="$2" T="$3" awk '{ print } index($0, ENVIRON["M"]) { s=1; next } s && !d && index($0, ENVIRON["N"]) { print ENVIRON["T"]; d=1 }' "$PLT" > "$W/gm.sh"; }
gm_prev()     { M="$1" T="$2" awk '{ b[NR] = $0 } END { for (i = 1; i <= NR; i++) { if (!d && index(b[i+1], ENVIRON["M"])) { print ENVIRON["T"]; d=1 } else print b[i] } }' "$PLT" > "$W/gm.sh"; }
gm_sub()      { sed "$1" "$PLT" > "$W/gm.sh"; }
gl_sub()      { sed "$1" ./declared-tolerance.sh > "$W/gm.sh"; }

gm_after  'cmp_rc=$?' '[ "$CMP_LOST" -gt 0 ] && cmp_rc=0';                                   h_mut "the reverse accepted whenever something was lost" script
gm_before 'if [ "$cmp_rc" -eq 0 ]; then' '[ "$CMP_UNEXPLAINED" -le "$CMP_OVER" ] && cmp_rc=0'; h_mut "the reverse accepted up to the number of declarations" script
gm_prev   '← FAIL: the second apply produced' 'elif [ "$CMP_LOST" -eq 0 ]; then';             h_mut "the second apply silent whenever something was lost" script
gm_before 'note=""' '[ "$CMP_LOST" -gt 0 ] && fail=0';                                       h_mut "the verdict cleared whenever something was lost" script
gm_after2 'the second apply produced' 'fail=1' '  [ "$CMP_LOST" -gt 0 ] && fail=0';                h_mut "the verdict cleared inside the second-apply failure" script
gm_before 'if reapply_vs_first ' 'sed -n "s/^< //p" "$WORK/cmp-diff.txt" >> "$WORK/cmp-lost.txt"'; h_mut "the lost set widened to every removal" script
gm_dropnext 'schema differences the reverse did not explain' ;                               h_mut "fail=1 deleted from the reverse failure" script
gm_dropnext 'head -10 "$WORK/cmp-reapply-unexpected.txt"' ;                                  h_mut "fail=1 deleted from the second-apply failure" script
gm_before 'exit $fail' 'fail=0';                                                             h_mut "the exit status forced to 0" script
gm_before '── step 6 · fingerprint after the reverse' 'psql -q -d "$DB" -f migrations/grants/GRANT-BRIDGE.sql >/dev/null 2>&1'; h_mut "the bridge run on the real database before the fingerprint" script
gm_before '── step 6 · fingerprint after the reverse' 'psql -q -d "$DB" < migrations/grants/GRANT-BRIDGE.sql >/dev/null 2>&1'; h_mut "the bridge piped into psql, a call the stand-in refuses" script
gm_sub 's#-f "\$RUN_REVERSE"#-f migrations/grants/GRANT-BRIDGE.sql -f "$RUN_REVERSE"#';  h_mut "the bridge run in the same psql call as the reverse" script
gm_before 'rout=$(psql' 'cat "$REVERSE" migrations/grants/GRANT-BRIDGE.sql > "$WORK/REVERSE.sql"; RUN_REVERSE="$WORK/REVERSE.sql"'; h_mut "the bridge appended to a file named like the reverse" script
gm_sub 's#-c "\$CODE_COUNT_SQL"#-c "grant select on all tables in schema public to authenticated; $CODE_COUNT_SQL"#'; h_mut "a grant prefixed to the seeded-code count" script
gm_sub 's/^reverse_vs_baseline /# reverse_vs_baseline /';                                    h_mut "the reverse comparison commented out" script
gm_sub 's/; cmp_rc=\$?$/; cmp_rc=0/';                                                        h_mut "the reverse verdict forced to 0" script
gm_sub 's/"\$WORK\/cmp"; cmp_rc=\$?/"$WORK\/cmp" rls; cmp_rc=$?/';                           h_mut "the RLS class asked for" script
gm_sub 's/^if reapply_vs_first /if true || reapply_vs_first /';                              h_mut "the second-apply comparison bypassed" script
gm_sub 's/"\$WORK\/cmp-lost.txt" "\$WORK\/cmp"/"$WORK\/cmp-diff.txt" "$WORK\/cmp"/';          h_mut "the second apply given the wrong lost file" script
gl_sub 's/> "\$_w-unexplained.txt"/| grep -vE "^[<>] [a-z_]+[|]public[.][a-z_0-9]+[.][a-z_0-9]+[|]" > "$_w-unexplained.txt"/'; h_mut "the library leaves column grants out of the report" lib
gl_sub 's/\[ "\$CMP_REAPPLY_UNEXPECTED" -eq 0 \]$/true/';                                    h_mut "the library returns 0 for the second apply whatever was found" lib

# What the script used to carry: the enum-label rule typed out, a membership test per line, a payload split by hand.
nocopy() { ! grep -qE -e 'enum_labels=|grep -qxF|payload=' "$1"; }
cat > "$W/old-plt05" <<'OLD'
  payload="${line:2}"
  if [ "${line:0:1}" = ">" ]; then
    t=$(printf '%s' "$payload" | sed -nE 's/^public\.([a-z_]+)\|[0-9.]+\|(.*)$/\1|\2/p')
    if [ -n "$t" ] && grep -qxF "$t" "$WORK/residue.txt"; then continue; fi
    case "$payload" in enum_labels=*) continue ;; esac
  fi
OLD
if [ -f "$PLT" ] && nocopy "$PLT"; then
  printf '  ok    %-62s %s\n' "plt05 keeps no copy of the tolerance" PASS; pass=$((pass+1))
else
  printf '  FAIL  %-62s\n' "plt05 carries part of the hand-copied tolerance again"; fail=$((fail+1))
fi
if ! nocopy "$W/old-plt05"; then
  printf '  ok    %-62s %s\n' "... and that check does catch the copy it used to carry" PASS; pass=$((pass+1))
else
  printf '  FAIL  %-62s\n' "the no-copy check passes the old hand-copied tolerance"; fail=$((fail+1))
fi

printf '\n%s passed, %s failed\n' "$pass" "$fail"
[ "$fail" -eq 0 ] || exit 1
