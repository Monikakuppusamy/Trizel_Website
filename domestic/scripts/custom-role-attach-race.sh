#!/bin/bash
# TWO-SESSION PROBE · switching a custom role on while another session is attaching a permission to it.
#
#   PGHOST=... PGPORT=... bash scripts/custom-role-attach-race.sh <clean-room database>
#
# cleanroom-verify.sh runs it as step 6c against the database it has just built. By hand it needs a built clean room
# (CLEANROOM_KEEP_DB=1 leaves one) and PGHOST and PGPORT set explicitly. It is refused, and changes nothing, unless:
#   - PGHOST and PGPORT are both set (libpq would otherwise use the default local server, which is not this script's to pick);
#   - the source database is named trizel_cleanroom_<digits> and carries the comment cleanroom-verify.sh stamps on a database
#     once step 5 has run;
#   - no database named <source>_race exists yet.
# The source is only a template. The probe copies it to <source>_race, writes its fixture there, and removes that copy when
# it finishes. The cleanup is armed only after the copy was created by this run, and drops only that name.
#
# WHY IT IS NOT A pgTAP SUITE. pgTAP runs in one transaction, and this question needs two sessions, one of them holding a
# write open while the other commits.
#
# THE CASES. Each has an owner-level session A that changes the permission rows of an off custom role rc_bare, in a
# transaction it holds open for 4 seconds, and a signed-in manager B, who holds roles.manage and invoices.process but not
# invoices.approve, who switches rc_bare on one second after A started, does not choose to wait, and commits.
#   insert  A inserts the permission row invoices.approve for rc_bare. The insert takes only a KEY SHARE lock on the role row
#           through the foreign key, and B's update is a non-key update of that row, so without a lock B would not wait.
#   update  rc_bare carries invoices.process and A changes that row's permission to invoices.approve in place. The update
#           changes no foreign key column, so it takes no lock on the role row at all.
#   move    A points the permission row invoices.approve of another role at rc_bare (a change of role_name).
# The trigger trz_custom_role_active_permission_guard locks the role row FOR UPDATE (which conflicts with the KEY SHARE of an
# insert or a move) and the role's permission rows FOR KEY SHARE (which conflict with an in-place change of one), so B waits
# for A, reads the permission rows in a fresh statement, sees invoices.approve, and is refused. Under REPEATABLE READ and
# SERIALIZABLE B's snapshot would predate A's commit, so the trigger refuses an active role there outright.
#
# WHAT IT ASSERTS.
#   runs 1 to 3  READ COMMITTED, the trigger as installed, once per case: B waits for A (at least 2 seconds), is refused
#                naming invoices.approve, and rc_bare ends inactive.
#   runs 4 and 5 REPEATABLE READ and SERIALIZABLE, as installed: B is refused for the isolation level, rc_bare ends inactive.
#   controls     The trigger function rebuilt from the migration text in the throw-away copy, each expected to show the race,
#                that is rc_bare ends ACTIVE carrying invoices.approve:
#                  A  without the role row lock, cases insert and move;
#                  B  with both locks and without the isolation refusal, REPEATABLE READ, case insert;
#                  C  without the permission row lock, case update.
#                A control that does not reproduce the race fails the script, because a probe that cannot see the race proves
#                nothing.
set -u
cd "$(dirname "$0")/.."

SRC="${1:-}"
[ -n "$SRC" ] || { echo "usage: PGHOST=... PGPORT=... custom-role-attach-race.sh <clean-room database>"; exit 1; }
[ -n "${PGHOST:-}" ] && [ -n "${PGPORT:-}" ] \
  || { echo "REFUSED: set PGHOST and PGPORT explicitly; this script will not pick a server for you"; exit 1; }
case "$PGHOST" in *,*) echo "REFUSED: PGHOST must name one server, not a list"; exit 1 ;; esac
case "$PGPORT" in *,*) echo "REFUSED: PGPORT must name one port, not a list"; exit 1 ;; esac
case "$SRC" in
  trizel_cleanroom_*[!0-9]*|trizel_cleanroom_) echo "REFUSED: '$SRC' is not a clean-room database name (trizel_cleanroom_<digits>)"; exit 1 ;;
  trizel_cleanroom_[0-9]*) ;;
  *) echo "REFUSED: '$SRC' is not a clean-room database name (trizel_cleanroom_<digits>)"; exit 1 ;;
esac
DB="${SRC}_race"
MIG="$(cd .. && pwd)/apps/web/supabase/migrations/20260823200121_dom181_custom_role_active_permissions_and_signed_in_without_user.sql"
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

WORK=$(mktemp -d "${TMPDIR:-/tmp}/crrace.XXXXXX")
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

psql -q -v ON_ERROR_STOP=1 -d "$DB" >/dev/null <<'SQL' || { echo "fixture failed"; exit 1; }
select tests.create_supabase_user('rc_owner', 'rc_owner@test.com');
select tests.create_supabase_user('rc_mgr',   'rc_mgr@test.com');
select public.create_team_account('RcLsp'::text, tests.get_supabase_uid('rc_owner'));
update public.accounts set account_type = 'lsp' where slug = 'rclsp';
insert into public.accounts_memberships (user_id, account_id, account_role)
  values (tests.get_supabase_uid('rc_mgr'), makerkit.get_account_id_by_slug('rclsp'), 'lsp_account_manager')
  on conflict (user_id, account_id) do nothing;
insert into public.account_custom_roles (account_id, role_name, display_name, description, is_active)
  values (makerkit.get_account_id_by_slug('rclsp'), 'rc_bare',  'Bare',  'race fixture', false),
         (makerkit.get_account_id_by_slug('rclsp'), 'rc_other', 'Other', 'race fixture', false);
SQL

# The fixture itself: the manager holds roles.manage and not invoices.approve.
held=$(psql -tA -d "$DB" -c "select public.has_permission(tests.get_supabase_uid('rc_mgr'), makerkit.get_account_id_by_slug('rclsp'), 'roles.manage')::text || ',' || public.has_permission(tests.get_supabase_uid('rc_mgr'), makerkit.get_account_id_by_slug('rclsp'), 'invoices.approve')::text")
[ "$held" = "true,false" ] || { echo "FAIL: fixture is wrong, manager holds roles.manage,invoices.approve = $held"; exit 1; }

# run_race <label> <isolation level> <case>: sets B_WAIT, END_ACTIVE, END_PERMS and leaves B's output in $WORK/B.out
run_race() {
  local label="$1" iso="$2" kase="$3" setup="" asql=""
  local acct="makerkit.get_account_id_by_slug('rclsp')"
  case "$kase" in
    insert) setup=""
            asql="insert into public.account_role_permissions (account_id, role_name, permission) values ($acct, 'rc_bare', 'invoices.approve')" ;;
    update) setup="insert into public.account_role_permissions (account_id, role_name, permission) values ($acct, 'rc_bare', 'invoices.process')"
            asql="update public.account_role_permissions set permission = 'invoices.approve' where role_name = 'rc_bare'" ;;
    move)   setup="insert into public.account_role_permissions (account_id, role_name, permission) values ($acct, 'rc_other', 'invoices.approve')"
            asql="update public.account_role_permissions set role_name = 'rc_bare' where role_name = 'rc_other'" ;;
    *) echo "unknown case $kase"; exit 1 ;;
  esac
  psql -q -v ON_ERROR_STOP=1 -d "$DB" >/dev/null <<SQL
update public.account_custom_roles set is_active = false where role_name in ('rc_bare', 'rc_other');
delete from public.account_role_permissions where role_name in ('rc_bare', 'rc_other');
$setup;
SQL
  # Session A: the owner changes the permission rows and keeps the transaction open for 4 seconds.
  psql -q -d "$DB" >"$WORK/A.out" 2>&1 <<SQL &
begin;
$asql;
select pg_sleep(4);
commit;
SQL
  local apid=$!
  sleep 1
  local t0 t1
  t0=$(date +%s)
  # Session B: the manager switches the role on, does not choose to wait, and commits.
  psql -q -d "$DB" >"$WORK/B.out" 2>&1 <<SQL
\\set VERBOSITY terse
begin isolation level $iso;
select makerkit.authenticate_as('rc_mgr');
update public.account_custom_roles set is_active = true
 where account_id = $acct and role_name = 'rc_bare';
commit;
SQL
  t1=$(date +%s)
  wait "$apid"
  B_WAIT=$((t1 - t0))
  END_ACTIVE=$(psql -tA -d "$DB" -c "select is_active::text from public.account_custom_roles where role_name = 'rc_bare'")
  END_PERMS=$(psql -tA -d "$DB" -c "select count(*) from public.account_role_permissions where role_name = 'rc_bare' and permission = 'invoices.approve'")
  echo "  [$label] B waited ${B_WAIT}s; end state: rc_bare is_active=$END_ACTIVE, invoices.approve rows=$END_PERMS"
  echo "  [$label] B said: $(grep -E 'ERROR|UPDATE' "$WORK/B.out" | head -1)"
}

for kase in insert update move; do
  echo "── run · READ COMMITTED, case $kase, the trigger as installed"
  run_race "read committed, $kase" "read committed" "$kase"
  if grep -q "you do not hold invoices.approve" "$WORK/B.out" && [ "$B_WAIT" -ge 2 ] && [ "$END_ACTIVE" = "false" ] && [ "$END_PERMS" = "1" ]; then
    echo "  ✓ B waited for A, was refused with the permission named, and the role stayed off"
  else
    echo "  ← FAIL: expected B to wait at least 2 s, be refused naming invoices.approve, and rc_bare to stay inactive"; fail=1
  fi
done

for iso in "repeatable read" "serializable"; do
  echo "── run · $(echo "$iso" | tr a-z A-Z), case insert, the trigger as installed"
  run_race "$iso" "$iso" insert
  if grep -q "read committed transaction" "$WORK/B.out" && [ "$END_ACTIVE" = "false" ] && [ "$END_PERMS" = "1" ]; then
    echo "  ✓ B was refused for the isolation level and the role stayed off"
  else
    echo "  ← FAIL: expected B to be refused for the isolation level and rc_bare to stay inactive"; fail=1
  fi
done

# The controls rebuild the trigger function from the migration text, in the throw-away copy only.
fn_text() { awk '/^create or replace function public.trz_custom_role_active_permission_guard/{f=1} f{print} f&&/^end \$\$;/{exit}' "$MIG"; }

# control <title> <sed/awk program name> <case>...: applies a rebuilt function and expects the race in each case
control() {
  local title="$1" build="$2" iso="$3"; shift 3
  echo "── control · $title"
  $build > "$WORK/control.sql"
  if [ ! -s "$WORK/control.sql" ] || ! psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$WORK/control.sql"; then
    echo "  ← FAIL: could not build or apply the control function"; fail=1; return
  fi
  local kase
  for kase in "$@"; do
    run_race "control, $kase" "$iso" "$kase"
    if [ "$END_ACTIVE" = "true" ] && [ "$END_PERMS" = "1" ]; then
      echo "  ✓ the race is reproduced (case $kase): rc_bare ends active carrying invoices.approve"
    else
      echo "  ← FAIL: the control did not reproduce the race in case $kase, so the runs above prove nothing for it"; fail=1
    fi
  done
}
build_nolock()  { fn_text | sed -e 's/^     for update;$/;/' ; }
build_noiso()   { fn_text | awk '/if current_setting\(.transaction_isolation.\) <> .read committed. then/{skip=1} !skip{print} skip&&/end if;/{skip=0}' ; }
build_nopermlock() { fn_text | awk '/^  perform 1$/{skip=1} !skip{print} skip&&/for key share;/{skip=0}' ; }

control "the role row lock removed" build_nolock "read committed" insert move
control "the isolation refusal removed, the locks kept" build_noiso "repeatable read" insert
control "the permission row lock removed" build_nopermlock "read committed" update

echo
if [ "$fail" -eq 0 ]; then echo "ATTACH RACE PROBE: PASS"; else echo "ATTACH RACE PROBE: FAIL"; fi
exit "$fail"
