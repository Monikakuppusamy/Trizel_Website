#!/bin/bash
# TWO-SESSION PROBE · the lock order of the portal grant writers (dom182, TRZ-319 part 1).
#
#   PGHOST=... PGPORT=... bash scripts/portal-grant-lock-order.sh <clean-room database>
#
# cleanroom-verify.sh runs it as step 6d against the database it has just built. By hand it needs a built clean room
# (CLEANROOM_KEEP_DB=1 leaves one) and PGHOST and PGPORT set explicitly. It is refused, and changes nothing, unless:
#   - PGHOST and PGPORT are both set (libpq would otherwise use the default local server, which is not this script's to pick);
#   - the source database is named trizel_cleanroom_<digits> and carries the comment cleanroom-verify.sh stamps on a database
#     once step 5 has run;
#   - no database named <source>_grantlock exists yet.
# The source is only a template: the probe copies it to <source>_grantlock, writes its fixture there, and removes that copy
# when it finishes. The cleanup is armed only after the copy was created by this run, and drops only that name.
#
# WHY IT IS NOT A pgTAP SUITE. pgTAP runs in one transaction, and both questions need a second session holding a lock or a
# write open while the first one works.
#
# THE CASES (Sai's review of dom182, 16 Nov, points 3 and 4).
#   revoke    Session A (the service) locks a customer grant FOR UPDATE and keeps the transaction open for 4 seconds. One
#             second later session B, a signed-in user who may not revoke it, calls trz_revoke_portal_grant on it. B must
#             get the plain 'not permitted' AT ONCE (under 2 seconds): revoke decides who is asking before it locks, so a
#             caller who may not revoke neither waits on a busy grant nor learns from a wait that the id exists.
#   backfill  Session A (the service) runs trz_backfill_portal_grants, which writes a customer grant for a seat whose
#             relationship has none yet, and is held for 4 seconds INSIDE that statement, after it has read the
#             relationship (see THE WINDOW below). One second in, session B re-points that relationship at another customer
#             company and commits. B must WAIT for A (the backfill read the relationship FOR SHARE), and its re-point must
#             then revoke the grant A wrote: no active grant may end up naming companies its relationship no longer names.
# CONTROLS. Each function is rebuilt from the migration text in the throw-away copy without the change, and must show the
# defect: revoke locking first makes B wait; a backfill without FOR SHARE lets B commit first and leaves A's grant active
# on the old companies. A control that does not reproduce its defect fails the script, because a probe that cannot see the
# defect proves nothing about its absence.
set -u
cd "$(dirname "$0")/.."

SRC="${1:-}"
[ -n "$SRC" ] || { echo "usage: PGHOST=... PGPORT=... portal-grant-lock-order.sh <clean-room database>"; exit 1; }
[ -n "${PGHOST:-}" ] && [ -n "${PGPORT:-}" ] \
  || { echo "REFUSED: set PGHOST and PGPORT explicitly; this script will not pick a server for you"; exit 1; }
case "$PGHOST" in *,*) echo "REFUSED: PGHOST must name one server, not a list"; exit 1 ;; esac
case "$PGPORT" in *,*) echo "REFUSED: PGPORT must name one port, not a list"; exit 1 ;; esac
case "$SRC" in
  trizel_cleanroom_*[!0-9]*|trizel_cleanroom_) echo "REFUSED: '$SRC' is not a clean-room database name (trizel_cleanroom_<digits>)"; exit 1 ;;
  trizel_cleanroom_[0-9]*) ;;
  *) echo "REFUSED: '$SRC' is not a clean-room database name (trizel_cleanroom_<digits>)"; exit 1 ;;
esac
DB="${SRC}_grantlock"
MIG="$(cd .. && pwd)/apps/web/supabase/migrations/20260823200122_dom182_portal_grants.sql"
[ -f "$MIG" ] || { echo "migration not found: $MIG"; exit 1; }

stamp=$(psql -tA -d postgres -v src="$SRC" <<'SQL' 2>/dev/null
select coalesce(shobj_description(d.oid, 'pg_database'), '')
  from pg_database d where d.datname = :'src'
SQL
)
case "$stamp" in
  "trizel-cleanroom: step 5 has run;"*) ;;
  *) echo "REFUSED: '$SRC' is not a database that cleanroom-verify.sh has built through step 5 (its stamp is missing or the database does not exist)"; exit 1 ;;
esac
exists=$(psql -tA -d postgres -v db="$DB" <<'SQL' 2>/dev/null
select count(*) from pg_database where datname = :'db'
SQL
)
[ "$exists" = "0" ] || { echo "REFUSED: a database named '$DB' already exists (or could not be checked); this script drops only a database it created itself"; exit 1; }

WORK=$(mktemp -d "${TMPDIR:-/tmp}/grantlock.XXXXXX")
created=0
cleanup() {
  [ "$created" = "1" ] && dropdb --force "$DB" >/dev/null 2>&1
  rm -rf "$WORK"
}
trap cleanup EXIT

createdb -T "$SRC" "$DB" || { echo "createdb -T $SRC failed (is a session still attached to it?)"; exit 1; }
created=1
psql -q -v ON_ERROR_STOP=1 -d postgres -v db="$DB" >/dev/null <<'SQL' || exit 1
alter database :"db" set search_path to public, extensions
SQL
fail=0

# The fixture: an LSP; PlCustCo with a customer seat (pl_cust) and a grant, for the revoke case; PlCust2 with a customer
# seat (pl_cust2) and NO grant yet, for the backfill case; PlCust3, the company the backfill case re-points at; pl_other,
# signed in, who may revoke nothing.
psql -q -v ON_ERROR_STOP=1 -d "$DB" >/dev/null <<'SQL' || { echo "fixture failed"; exit 1; }
select tests.create_supabase_user('pl_owner', 'pl_owner@test.com');
select tests.create_supabase_user('pl_cust',  'pl_cust@test.com');
select tests.create_supabase_user('pl_cust2', 'pl_cust2@test.com');
select tests.create_supabase_user('pl_cust3', 'pl_cust3@test.com');
select tests.create_supabase_user('pl_other', 'pl_other@test.com');
select public.create_team_account('PlLsp'::text,   tests.get_supabase_uid('pl_owner'));
select public.create_team_account('PlCustCo'::text, tests.get_supabase_uid('pl_cust'));
select public.create_team_account('PlCust2'::text,  tests.get_supabase_uid('pl_cust2'));
select public.create_team_account('PlCust3'::text,  tests.get_supabase_uid('pl_cust3'));
update public.accounts set account_type = 'lsp' where slug = 'pllsp';
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('pl_cust'),  makerkit.get_account_id_by_slug('pllsp'), 'customer'),
  (tests.get_supabase_uid('pl_cust2'), makerkit.get_account_id_by_slug('pllsp'), 'customer')
on conflict (user_id, account_id) do nothing;
insert into public.customer_relationships (id, lsp_account_id, customer_account_id, customer_name, customer_code) values
  ('b3190000-0000-4000-8000-00000000d1c1', makerkit.get_account_id_by_slug('pllsp'), makerkit.get_account_id_by_slug('plcustco'), 'PlCustCo', 'PL-C1'),
  ('b3190000-0000-4000-8000-00000000d1c2', makerkit.get_account_id_by_slug('pllsp'), makerkit.get_account_id_by_slug('plcust2'),  'PlCust2',  'PL-C2')
on conflict (lsp_account_id, customer_account_id) do update set id = excluded.id;
-- the backfill as the migration ran it may already have granted these seats; the backfill case starts from none for pl_cust2
delete from public.trz_portal_grants where user_id = tests.get_supabase_uid('pl_cust2');
select public.trz_issue_portal_grant('customer', 'b3190000-0000-4000-8000-00000000d1c1', tests.get_supabase_uid('pl_cust'));
update public.trz_portal_grants set id = 'b3190000-0000-4000-8000-00000000d101' where user_id = tests.get_supabase_uid('pl_cust');
SQL

G1="b3190000-0000-4000-8000-00000000d101"
REL2="b3190000-0000-4000-8000-00000000d1c2"

# THE WINDOW. The grant's foreign key already takes a KEY SHARE lock on the relationship row, and a re-point of a company
# column (part of the relationship's unique key) needs FOR UPDATE, so a re-point waits for the backfill ONCE its INSERT
# statement has finished: the foreign key check runs at the end of the statement. The window FOR SHARE closes is the one
# before that: between the backfill reading the relationship and the end of its statement, which on a real database is
# the whole of a statement over every guest seat. To hold that window open for a measurable time, the throw-away copy's
# derive trigger is given a pause AFTER it has read the relationship, for one named person only (trz.probe_sleep_user),
# in both runs alike; the installed run and the control differ only by FOR SHARE.
psql -q -v ON_ERROR_STOP=1 -d "$DB" >/dev/null <<'SQL' || { echo "probe pause failed"; exit 1; }
do $$
declare d text;
begin
  d := pg_get_functiondef('public.trz_portal_grant_derive_accounts()'::regprocedure);
  d := regexp_replace(d, '(using errcode = ''42501'';\s+end if;\s+)return new;',
                      E'\\1if new.user_id::text = current_setting(''trz.probe_sleep_user'', true) then perform pg_sleep(4); end if;\n  return new;');
  if position('trz.probe_sleep_user' in d) = 0 then
    raise exception 'could not place the probe pause in trz_portal_grant_derive_accounts';
  end if;
  execute d;
end $$;
SQL
SLEEPER=$(psql -tA -d "$DB" -c "select tests.get_supabase_uid('pl_cust2')")

run_revoke() {
  local label="$1"
  psql -q -d "$DB" >"$WORK/A.out" 2>&1 <<SQL &
begin;
select 1 from public.trz_portal_grants where id = '$G1' for update;
select pg_sleep(4);
commit;
SQL
  local apid=$!
  sleep 1
  local t0 t1
  t0=$(date +%s)
  psql -q -d "$DB" >"$WORK/B.out" 2>&1 <<SQL
\\set VERBOSITY terse
begin;
select makerkit.authenticate_as('pl_other');
select public.trz_revoke_portal_grant('$G1');
rollback;
SQL
  t1=$(date +%s)
  wait "$apid"
  B_WAIT=$((t1 - t0))
  echo "  [$label] B waited ${B_WAIT}s; B said: $(grep -E 'ERROR|t$|f$' "$WORK/B.out" | head -1)"
}

run_backfill() {
  local label="$1"
  psql -q -v ON_ERROR_STOP=1 -d "$DB" >/dev/null <<SQL
delete from public.trz_portal_grants where user_id = tests.get_supabase_uid('pl_cust2');
update public.customer_relationships set customer_account_id = makerkit.get_account_id_by_slug('plcust2') where id = '$REL2';
SQL
  psql -q -d "$DB" >"$WORK/A.out" 2>&1 <<SQL &
begin;
select set_config('trz.probe_sleep_user', '$SLEEPER', true);
set local role service_role;
select public.trz_backfill_portal_grants();
commit;
SQL
  local apid=$!
  sleep 1
  local t0 t1
  t0=$(date +%s)
  psql -q -d "$DB" >"$WORK/B.out" 2>&1 <<SQL
\\set VERBOSITY terse
update public.customer_relationships set customer_account_id = makerkit.get_account_id_by_slug('plcust3') where id = '$REL2';
SQL
  t1=$(date +%s)
  wait "$apid"
  B_WAIT=$((t1 - t0))
  END_ACTIVE_OLD=$(psql -tA -d "$DB" -c "select count(*) from public.trz_portal_grants where customer_relationship_id = '$REL2' and status = 'active' and guest_account_id = makerkit.get_account_id_by_slug('plcust2')")
  echo "  [$label] B waited ${B_WAIT}s; active grants still naming PlCust2 on a relationship that now names PlCust3: $END_ACTIVE_OLD"
}

echo "── run · revoke by a caller who may not, while another session holds the grant, as installed"
run_revoke "revoke, as installed"
if grep -q "not permitted" "$WORK/B.out" && [ "$B_WAIT" -lt 2 ]; then
  echo "  ✓ B was told 'not permitted' at once and did not wait on the busy grant"
else
  echo "  ← FAIL: expected B to be refused with 'not permitted' in under 2 s"; fail=1
fi

echo "── run · the backfill against a concurrent re-point of the relationship it reads, as installed"
run_backfill "backfill, as installed"
if [ "$B_WAIT" -ge 2 ] && [ "$END_ACTIVE_OLD" = "0" ]; then
  echo "  ✓ the re-point waited for the backfill and then revoked the grant it wrote"
else
  echo "  ← FAIL: expected the re-point to wait at least 2 s and no active grant to name the old company"; fail=1
fi

fn_text() { awk -v name="$1" '$0 ~ "^create or replace function public\\." name "\\(" {f=1} f{print} f&&/^\$\$;$/{exit}' "$MIG"; }

echo "── control · revoke rebuilt to lock the row before it checks the caller"
fn_text trz_revoke_portal_grant \
  | sed -e 's/^  select \* into v_grant from public\.trz_portal_grants g where g\.id = p_grant_id;$/  select * into v_grant from public.trz_portal_grants g where g.id = p_grant_id for update;/' > "$WORK/control.sql"
if grep -q "where g.id = p_grant_id for update;" "$WORK/control.sql" && [ "$(grep -c 'for update;' "$WORK/control.sql")" -ge 2 ] \
   && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$WORK/control.sql" >/dev/null; then
  run_revoke "revoke, control"
  if [ "$B_WAIT" -ge 2 ]; then
    echo "  ✓ the defect is reproduced: locking first, B waits on the busy grant before it is refused"
  else
    echo "  ← FAIL: the control did not make B wait, so the run above proves nothing"; fail=1
  fi
else
  echo "  ← FAIL: could not build or apply the revoke control"; fail=1
fi

echo "── control · the backfill rebuilt without FOR SHARE"
fn_text trz_backfill_portal_grants | grep -vE '^   for share of r(, m)?$' > "$WORK/control.sql"
if [ -s "$WORK/control.sql" ] && ! grep -q "for share of r" "$WORK/control.sql" \
   && psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$WORK/control.sql" >/dev/null; then
  run_backfill "backfill, control"
  if [ "$B_WAIT" -lt 2 ] && [ "$END_ACTIVE_OLD" = "1" ]; then
    echo "  ✓ the defect is reproduced: the re-point does not wait, and the backfill's grant stays active on the old company"
  else
    echo "  ← FAIL: the control did not reproduce the stale grant, so the run above proves nothing"; fail=1
  fi
else
  echo "  ← FAIL: could not build or apply the backfill control"; fail=1
fi

echo
if [ "$fail" -eq 0 ]; then echo "GRANT LOCK ORDER PROBE: PASS"; else echo "GRANT LOCK ORDER PROBE: FAIL"; fi
exit "$fail"
