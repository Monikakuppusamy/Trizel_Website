-- ============================================================================
-- dom181 · an active custom role carries only permissions its writer holds, and has_custom_permission refuses a signed-in database role with no user id · pgTAP
-- ============================================================================
-- THE CLAIMS.
--   FIX   The fixture is what the claims need: the manager holds roles.manage and invoices.process on RrLsp but not
--         invoices.approve, the owner holds all three.
--   SWT   A signed-in update of public.account_custom_roles that changes is_active from false or NULL to true is refused
--         unless the caller holds every permission the role carries on that account. The manager (roles.manage, lacking
--         invoices.approve) cannot switch on a role carrying invoices.approve, from false or from NULL, directly or through
--         INSERT ... ON CONFLICT DO UPDATE, and the refusal names the permission. The same manager can switch on a role whose
--         permissions they all hold, and a role that carries none. The owner, who holds every permission, can.
--   RNM   The same holds when a name moves instead: a statement that leaves an active role under a name whose permission rows
--         it did not write is refused. Three shapes, each judged on the rows as the statement ends: an UPDATE that swaps the
--         names of an active empty role and an off role carrying invoices.approve, an INSERT of the old name together with a
--         rename of the old row, and an upsert whose update swaps the two names. The owner can make the swap, and the manager
--         can when every permission carried is held.
--   RPT   dom179 refuses to point a permission row at another role or to change its permission to one the caller lacks.
--   SYS   A custom role under a system role's name is not switched on by a signed-in caller, whether or not it carries
--         permissions (the manager is seated on lsp_account_manager, and a role of that name carrying invoices.approve would be
--         the role that gives the manager that permission). A role under another name whose permissions the caller holds is.
--   SEAT  The role row is read back by the caller when the statement ends: a statement that switches a role on and deletes
--         the caller's own seat, after which the caller can no longer see the row, is refused.
--   NSW   Updates that do not switch is_active on are not asked: switching off, editing other columns of an inactive role, of
--         an active one and of one whose is_active is NULL, and setting true on a role that is already true.
--   OWN   A write with no signed-in database role (the table owner) and a write as service_role switch a role on as before.
--   INS   An insert needs no new rule: a role row carries no permission rows when it is created (a permission row cannot name
--         a role that does not exist yet), and the manager cannot attach invoices.approve to a new active role in the same
--         statement, while a permission the manager holds attaches.
--   HCP   public.has_custom_permission answers false for the authenticated database role with no user id, with the claims
--         empty, naming only a role, or naming a different role (service_role) than the database role; and false for the anon
--         database role with no user id. With no database role and no JWT (the table owner), as service_role, and as the
--         signed-in user asking about themself it answers true, and a signed-in user asking about someone else gets false.
--
-- HOW THE ROLES ARE BUILT. A seat's account_role is a foreign key to public.roles(name), so the one role a seat holds
-- (rr_r_on) is also added to public.roles first, and its custom role row is written with an owner-level insert, which the
-- dom179 triggers (scoped to authenticated and anon) do not bind. The other custom roles carry no seat and need no catalogue
-- row. Nothing is committed: the suite rolls back. The anon database role cannot execute has_custom_permission, so the anon
-- cases reach it through a definer wrapper built in this transaction; the function sees the request's role through
-- current_setting('role').
--
-- WHAT EACH RULE IS HELD BY. With one rule removed at a time in a rolled-back transaction, these cases go red:
--   the system role name rule (an active role under a system role's name)              SYS-01 to SYS-03
--   the refusal of a row that cannot be read back by the caller                        SEAT-01, SEAT-02
--   the hold rule (every permission the active role carries is held by the caller)     SWT-01 to SWT-04, RNM-01 to RNM-03
--   the signed-in database role rule in has_custom_permission                          HCP-02 to HCP-05, HCP-09, HCP-11
--   the session_user fallback of that rule                                             HCP-11
--   the trigger itself                                                                 GRT-02 and every case of the first three rules
-- The lock on the role row (FOR UPDATE) cannot be seen from one transaction: it is proved by two sessions in
-- scripts/custom-role-attach-race.sh, which also runs the same trigger without the lock and expects the race to appear.
-- RNM-01 to RNM-03 are the three ways one statement leaves an active role under a name whose permission rows it did not write:
-- an UPDATE that swaps two role names, an INSERT of the name with a rename of the old row, and an upsert whose update swaps
-- names. With SET CONSTRAINTS ALL DEFERRED run first, RNM-01 is still refused. The remaining assertions pin what must not
-- change (switching off, editing other columns, true to true, the owner and service_role paths, inserts, a swap or a switch-on
-- whose permissions the caller holds, dom179's refusal to repoint a permission row, a signed-in user asking about themself,
-- the owner and service_role answers) and pass in every run.
--
-- try() returns 'rows:N' for a statement that ran (undone), 'rls' for a row-level security refusal, 'denied' for a missing
-- table privilege, 'refused' for any other 42501, or 'error:<SQLSTATE>'. why() returns the message of a refusal.
-- ask() returns the answer as text ('true', 'false', 'NULL'), 'denied' for a missing EXECUTE privilege, or 'error:<SQLSTATE>'.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(54);

select tests.create_supabase_user('rr_owner', 'rr_owner@test.com');   -- primary owner of RrLsp
select tests.create_supabase_user('rr_mgr',   'rr_mgr@test.com');     -- lsp_account_manager on RrLsp: roles.manage and invoices.process, not invoices.approve
select tests.create_supabase_user('rr_seat',  'rr_seat@test.com');    -- seat on RrLsp: rr_r_on, an active custom role carrying invoices.process and invoices.approve
set local role postgres;

select public.create_team_account('RrLsp'::text, tests.get_supabase_uid('rr_owner'));
update public.accounts set account_type = 'lsp' where slug = 'rrlsp';

-- The probe system role first, then the custom roles (owner-level inserts, see the header).
insert into public.roles (name, hierarchy_level) values ('rr_r_on', 981);

insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('rr_mgr'),  makerkit.get_account_id_by_slug('rrlsp'), 'lsp_account_manager'),
  (tests.get_supabase_uid('rr_seat'), makerkit.get_account_id_by_slug('rrlsp'), 'rr_r_on')
on conflict (user_id, account_id) do nothing;

insert into public.account_custom_roles (account_id, role_name, display_name, description, is_active) values
  (makerkit.get_account_id_by_slug('rrlsp'), 'rr_r_on',   'On',            'fixture', true),   -- the seated role
  (makerkit.get_account_id_by_slug('rrlsp'), 'rr_r_off',  'Off, mixed',    'fixture', false),  -- invoices.process (held) + invoices.approve (not)
  (makerkit.get_account_id_by_slug('rrlsp'), 'rr_r_null', 'Null, unheld',  'fixture', null),   -- invoices.approve (not held)
  (makerkit.get_account_id_by_slug('rrlsp'), 'rr_r_held', 'Off, held',     'fixture', false),  -- invoices.process only (held)
  (makerkit.get_account_id_by_slug('rrlsp'), 'rr_r_bare', 'Off, bare',     'fixture', false),  -- no permission rows
  (makerkit.get_account_id_by_slug('rrlsp'), 'rr_r_live', 'On, unheld',    'fixture', true),   -- invoices.approve (not held), already on
  (makerkit.get_account_id_by_slug('rrlsp'), 'rr_r_free', 'Off, unheld',   'fixture', false),  -- invoices.approve (not held), for the upsert and the name moves
  (makerkit.get_account_id_by_slug('rrlsp'), 'rr_r_x',    'On, empty',     'fixture', true),   -- no permission rows, the name that moves onto rr_r_free
  (makerkit.get_account_id_by_slug('rrlsp'), 'rr_r_two',  'Off, two held', 'fixture', false),  -- roles.manage and invoices.process, both held by the manager
  -- Rows under system role names, as a row written before the name rule would be: off, one carrying invoices.approve.
  (makerkit.get_account_id_by_slug('rrlsp'), 'lsp_account_manager', 'Legacy manager', 'fixture', false),
  (makerkit.get_account_id_by_slug('rrlsp'), 'lsp_viewer',          'Legacy viewer',  'fixture', false);
insert into public.account_role_permissions (account_id, role_name, permission) values
  (makerkit.get_account_id_by_slug('rrlsp'), 'rr_r_on',   'invoices.process'),
  (makerkit.get_account_id_by_slug('rrlsp'), 'rr_r_on',   'invoices.approve'),
  (makerkit.get_account_id_by_slug('rrlsp'), 'rr_r_off',  'invoices.process'),
  (makerkit.get_account_id_by_slug('rrlsp'), 'rr_r_off',  'invoices.approve'),
  (makerkit.get_account_id_by_slug('rrlsp'), 'rr_r_null', 'invoices.approve'),
  (makerkit.get_account_id_by_slug('rrlsp'), 'rr_r_held', 'invoices.process'),
  (makerkit.get_account_id_by_slug('rrlsp'), 'rr_r_live', 'invoices.approve'),
  (makerkit.get_account_id_by_slug('rrlsp'), 'rr_r_free', 'invoices.approve'),
  (makerkit.get_account_id_by_slug('rrlsp'), 'rr_r_two',  'roles.manage'),
  (makerkit.get_account_id_by_slug('rrlsp'), 'rr_r_two',  'invoices.process'),
  (makerkit.get_account_id_by_slug('rrlsp'), 'lsp_account_manager', 'invoices.approve');

-- A definer wrapper owned by the table owner, in a schema the anon database role may use: the only way an anon request reaches
-- has_custom_permission, which anon cannot execute itself.
create schema rr_probe;
create function rr_probe.ask_def(p_user uuid, p_account uuid, p_permission text) returns boolean
language sql security definer set search_path = '' as $$
  select public.has_custom_permission(p_user, p_account, p_permission::public.app_permissions)
$$;
grant usage on schema rr_probe to anon;
grant execute on function rr_probe.ask_def(uuid, uuid, text) to anon;

/**
 * One statement as one caller, undone if it writes. p_as is a seat name (signed in as it), 'owner_db' (no database role switched,
 * no JWT) or 'service_role'.
 */
create function pg_temp.try(p_as text, p_sql text)
returns text language plpgsql as $$
declare v_n bigint; v_out text;
begin
  if p_as = 'service_role' then
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    perform set_config('request.jwt.claim.role', 'service_role', true);
    execute 'set local role service_role';
  elsif p_as <> 'owner_db' then
    perform makerkit.authenticate_as(p_as);
  end if;
  begin
    execute p_sql;
    get diagnostics v_n = row_count;
    raise exception using errcode = 'PL000', message = 'rows:' || v_n;
  exception when others then
    v_out := case
      when sqlstate = 'PL000' then sqlerrm
      when sqlstate = '42501' and sqlerrm like 'new row violates row-level security policy%' then 'rls'
      when sqlstate = '42501' and sqlerrm like 'permission denied%' then 'denied'
      when sqlstate = '42501' then 'refused'
      else 'error:' || sqlstate end;
  end;
  execute 'set local role postgres';
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.role', '', true);
  return v_out;
end $$;

/** The message of the refusal a statement meets as a seat, or 'ran' when it is not refused. */
create function pg_temp.why(p_as text, p_sql text)
returns text language plpgsql as $$
declare v_out text;
begin
  perform makerkit.authenticate_as(p_as);
  begin
    execute p_sql;
    raise exception using errcode = 'PL000', message = 'ran';
  exception when others then
    v_out := sqlerrm;
  end;
  execute 'set local role postgres';
  return v_out;
end $$;

/**
 * One call of public.has_custom_permission (or another function of the same three arguments), as one session.
 *   p_as  a seat name (signed in as it), 'owner_db' (no database role switched, no JWT), 'service_role',
 *         'authed_empty' (authenticated database role, no claims at all), 'authed_role_claim' (authenticated, the claims name
 *         only a role), 'authed_forged' (authenticated, the claims name service_role), 'login_authed' (logged in as
 *         authenticated, no role switched, no claims) or 'anon_wrapped' (anon database role, no claims, through the
 *         definer wrapper)
 */
create function pg_temp.ask(p_as text, p_user uuid, p_account uuid, p_permission text, p_fn text default 'has_custom_permission')
returns text language plpgsql as $$
declare v_out text; v_call text;
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.role', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  if p_as = 'service_role' then
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    perform set_config('request.jwt.claim.role', 'service_role', true);
    execute 'set local role service_role';
  elsif p_as = 'authed_empty' then
    execute 'set local role authenticated';
  elsif p_as = 'authed_role_claim' then
    perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
    perform set_config('request.jwt.claim.role', 'authenticated', true);
    execute 'set local role authenticated';
  elsif p_as = 'authed_forged' then
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    perform set_config('request.jwt.claim.role', 'service_role', true);
    execute 'set local role authenticated';
  elsif p_as = 'anon_wrapped' then
    execute 'set local role anon';
  elsif p_as = 'login_authed' then
    -- logged in as authenticated with no role switched: current_setting('role') reads 'none', session_user is authenticated
    execute 'set local session authorization authenticated';
  elsif p_as <> 'owner_db' then
    perform makerkit.authenticate_as(p_as);
  end if;
  v_call := case when p_as = 'anon_wrapped'
                 then format('rr_probe.ask_def(%L, %L, %L)', p_user, p_account, p_permission)
                 else format('public.%I(%L, %L, %L)', p_fn, p_user, p_account, p_permission) end;
  begin
    execute format('select coalesce(%s::text, ''NULL'')', v_call) into v_out;
  exception when others then
    v_out := case when sqlstate = '42501' then 'denied' else 'error:' || sqlstate end;
  end;
  execute 'reset session authorization';
  execute 'set local role postgres';
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.role', '', true);
  return v_out;
end $$;

create function pg_temp.uid(p_seat text) returns uuid language sql as $$ select tests.get_supabase_uid(p_seat) $$;
create function pg_temp.acct() returns uuid language sql as $$ select makerkit.get_account_id_by_slug('rrlsp') $$;
create function pg_temp.active(p_role text) returns text language sql as $$
  select coalesce(is_active::text, 'null') from public.account_custom_roles where account_id = pg_temp.acct() and role_name = p_role
$$;
create function pg_temp.switch_on(p_role text) returns text language sql as $$
  select format('update public.account_custom_roles set is_active = true where account_id = %L and role_name = %L', pg_temp.acct(), p_role)
$$;
create function pg_temp.set_col(p_role text, p_set text) returns text language sql as $$
  select format('update public.account_custom_roles set %s where account_id = %L and role_name = %L', p_set, pg_temp.acct(), p_role)
$$;

-- ── FIX · the fixture the claims rest on ─────────────────────────────────────────────────────────
select ok(public.has_permission(pg_temp.uid('rr_mgr'), pg_temp.acct(), 'roles.manage')
          and public.has_permission(pg_temp.uid('rr_mgr'), pg_temp.acct(), 'invoices.process'),
  'FIX-01: the manager holds roles.manage and invoices.process on RrLsp');
select ok(not public.has_permission(pg_temp.uid('rr_mgr'), pg_temp.acct(), 'invoices.approve'),
  'FIX-02: the manager does not hold invoices.approve');
select ok(public.has_permission(pg_temp.uid('rr_owner'), pg_temp.acct(), 'roles.manage')
          and public.has_permission(pg_temp.uid('rr_owner'), pg_temp.acct(), 'invoices.process')
          and public.has_permission(pg_temp.uid('rr_owner'), pg_temp.acct(), 'invoices.approve'),
  'FIX-03: the owner holds roles.manage, invoices.process and invoices.approve');
select is((select string_agg(role_name || '=' || coalesce(is_active::text, 'null'), ',' order by role_name)
             from public.account_custom_roles where account_id = pg_temp.acct()),
  'lsp_account_manager=false,lsp_viewer=false,rr_r_bare=false,rr_r_free=false,rr_r_held=false,rr_r_live=true,rr_r_null=null,rr_r_off=false,rr_r_on=true,rr_r_two=false,rr_r_x=true',
  'FIX-04: the eleven custom roles start as built: seven off, one NULL, three on');

-- ── SWT · a switch-on is held to the hold rule ───────────────────────────────────────────────────
select is(pg_temp.try('rr_mgr', pg_temp.switch_on('rr_r_off')), 'refused',
  'SWT-01: the manager cannot switch on an off role that carries a permission they lack (invoices.approve)');
select is(pg_temp.try('rr_mgr', pg_temp.switch_on('rr_r_null')), 'refused',
  'SWT-02: nor a role whose is_active is NULL');
select is(pg_temp.why('rr_mgr', pg_temp.switch_on('rr_r_off')),
  'A custom role can only be active while you hold every permission it carries, and you do not hold invoices.approve.',
  'SWT-03: the refusal says so in plain words and names the permission the caller lacks');
select is(pg_temp.try('rr_mgr', format('insert into public.account_custom_roles (account_id, role_name, display_name, description) values (%L, %L, %L, %L) on conflict (account_id, role_name) do update set is_active = true',
                                       pg_temp.acct(), 'rr_r_free', 'Free', 'upsert')),
  'refused', 'SWT-04: nor through INSERT ... ON CONFLICT DO UPDATE, which runs the update path');
select is(pg_temp.active('rr_r_off') || ',' || pg_temp.active('rr_r_null') || ',' || pg_temp.active('rr_r_free'), 'false,null,false',
  'SWT-05: after the refusals those roles are as they were');
select is(pg_temp.try('rr_mgr', pg_temp.switch_on('rr_r_held')), 'rows:1',
  'SWT-06: the same manager switches on an off role whose permissions they all hold');
select is(pg_temp.try('rr_mgr', pg_temp.switch_on('rr_r_bare')), 'rows:1',
  'SWT-07: and an off role that carries no permission');
select is(pg_temp.try('rr_owner', pg_temp.switch_on('rr_r_off')), 'rows:1',
  'SWT-08: the owner, who holds every permission the role carries, switches on the role the manager could not');
select is(pg_temp.try('rr_owner', pg_temp.switch_on('rr_r_null')), 'rows:1',
  'SWT-09: and the NULL one');

-- ── NSW · what is not a switch-on is not asked ───────────────────────────────────────────────────
select is(pg_temp.try('rr_mgr', pg_temp.set_col('rr_r_live', 'is_active = false')), 'rows:1',
  'NSW-01: the manager switches off an on role that carries a permission they lack');
select is(pg_temp.try('rr_mgr', pg_temp.set_col('rr_r_off', 'display_name = ''Off, renamed''')), 'rows:1',
  'NSW-02: the manager edits another column of an off role that carries a permission they lack');
select is(pg_temp.try('rr_mgr', pg_temp.set_col('rr_r_live', 'display_name = ''On, renamed''')), 'rows:1',
  'NSW-03: and of an on role that carries one');
select is(pg_temp.try('rr_mgr', pg_temp.set_col('rr_r_null', 'description = ''edited''')), 'rows:1',
  'NSW-04: and of a role whose is_active is NULL');
select is(pg_temp.try('rr_mgr', pg_temp.set_col('rr_r_live', 'is_active = true')), 'rows:1',
  'NSW-05: setting true on a role that is already true is not a switch-on');
select is(pg_temp.try('rr_mgr', pg_temp.set_col('rr_r_off', 'is_active = false')), 'rows:1',
  'NSW-06: nor is setting false on a role that is already false');

-- ── RNM · a role name cannot be moved onto permissions the caller lacks ───────────────────────────
-- A permission row's key on (account_id, role_name) is checked at the end of a statement, so one statement can leave another row
-- holding the name a role used to have. rr_r_free is off and carries invoices.approve, which the manager does not hold.
create function pg_temp.swap_names() returns text language sql as $$
  select format('update public.account_custom_roles set role_name = case role_name when %L then %L else %L end where account_id = %L and role_name in (%L, %L)',
                'rr_r_free', 'rr_r_gone', 'rr_r_free', pg_temp.acct(), 'rr_r_free', 'rr_r_x')
$$;
select is(pg_temp.try('rr_mgr', pg_temp.swap_names()), 'refused',
  'RNM-01: the manager cannot swap the names of an active empty role and an off role that carries invoices.approve, which would leave an active rr_r_free carrying it');
select is(pg_temp.try('rr_mgr', format('with i as (insert into public.account_custom_roles (account_id, role_name, display_name, description, is_active) values (%L, %L, %L, %L, true) returning id) update public.account_custom_roles set role_name = %L where account_id = %L and role_name = %L',
                                       pg_temp.acct(), 'rr_r_free', 'Free', 'probe', 'rr_r_gone', pg_temp.acct(), 'rr_r_free')),
  'refused', 'RNM-02: nor insert an active role with that name while the role that held it is renamed away in the same statement');
select is(pg_temp.try('rr_mgr', format('insert into public.account_custom_roles (account_id, role_name, display_name, description, is_active) values (%L, %L, %L, %L, true), (%L, %L, %L, %L, true) on conflict (account_id, role_name) do update set role_name = case excluded.role_name when %L then %L else %L end',
                                       pg_temp.acct(), 'rr_r_free', 'Free', 'probe', pg_temp.acct(), 'rr_r_x', 'X', 'probe', 'rr_r_free', 'rr_r_gone', 'rr_r_free')),
  'refused', 'RNM-03: nor do it with an upsert whose update swaps the two names');
select is((select string_agg(role_name || '=' || coalesce(is_active::text, 'null'), ',' order by role_name)
             from public.account_custom_roles where account_id = pg_temp.acct() and role_name in ('rr_r_free', 'rr_r_gone', 'rr_r_x')),
  'rr_r_free=false,rr_r_x=true', 'RNM-04: after the refusals the names are as they were');
select is(pg_temp.try('rr_mgr', format('update public.account_custom_roles set role_name = case role_name when %L then %L else %L end where account_id = %L and role_name in (%L, %L)',
                                       'rr_r_held', 'rr_r_gone', 'rr_r_held', pg_temp.acct(), 'rr_r_held', 'rr_r_x')),
  'rows:2', 'RNM-05: the same swap is accepted when the permission the name carries (invoices.process) is one the manager holds');
select is(pg_temp.try('rr_owner', pg_temp.swap_names()), 'rows:2',
  'RNM-06: and the owner, who holds invoices.approve, may make the swap the manager could not');

-- ── RPT · moving a permission row onto another role is held to the hold rule by dom179 ───────────
select is(pg_temp.try('rr_mgr', format('update public.account_role_permissions set role_name = %L where account_id = %L and role_name = %L and permission = %L',
                                       'rr_r_x', pg_temp.acct(), 'rr_r_live', 'invoices.approve')),
  'refused', 'RPT-01: the manager cannot point a permission row carrying invoices.approve at another role');
select is(pg_temp.try('rr_mgr', format('update public.account_role_permissions set permission = %L where account_id = %L and role_name = %L and permission = %L',
                                       'invoices.approve', pg_temp.acct(), 'rr_r_held', 'invoices.process')),
  'refused', 'RPT-02: nor change a permission row of a role to invoices.approve');

-- ── SYS · a role under a system role's name is not switched on ───────────────────────────────────
-- The manager is seated as lsp_account_manager, so an active custom role of that name that carries invoices.approve would be the
-- role that gives the manager that permission.
select is(pg_temp.try('rr_mgr', pg_temp.switch_on('lsp_account_manager')), 'refused',
  'SYS-01: the manager cannot switch on the role named lsp_account_manager that carries invoices.approve');
select is(pg_temp.why('rr_mgr', pg_temp.switch_on('lsp_account_manager')),
  'A custom role cannot be active under the name ''lsp_account_manager'': that name belongs to a system role.',
  'SYS-02: the refusal says the name belongs to a system role');
select is(pg_temp.try('rr_mgr', pg_temp.switch_on('lsp_viewer')), 'refused',
  'SYS-03: nor the role named lsp_viewer, which carries no permission: the name is what is refused');
select is(pg_temp.try('rr_mgr', pg_temp.switch_on('rr_r_two')), 'rows:1',
  'SYS-04: while a role under another name that carries only permissions the manager holds is switched on');

-- ── SEAT · a statement that removes the caller's own seat as it ends ───────────────────────────────
-- The caller can no longer see the role row when the statement ends, so it cannot be read back and the write is refused.
create function pg_temp.switch_on_leaving(p_role text) returns text language sql as $$
  select format('with d as (delete from public.accounts_memberships where user_id = %L and account_id = %L) update public.account_custom_roles set is_active = true where account_id = %L and role_name = %L',
                pg_temp.uid('rr_mgr'), pg_temp.acct(), pg_temp.acct(), p_role)
$$;
select is(pg_temp.try('rr_mgr', pg_temp.switch_on_leaving('rr_r_off')), 'refused',
  'SEAT-01: the manager cannot switch on rr_r_off, which carries invoices.approve, in a statement that also deletes the manager''s own seat');
select is(pg_temp.try('rr_mgr', pg_temp.switch_on_leaving('rr_r_held')), 'refused',
  'SEAT-02: nor rr_r_held, whose permission the manager held until that statement removed the seat');

-- ── OWN · no database role, and service_role ─────────────────────────────────────────────────────
select is(pg_temp.try('owner_db', pg_temp.switch_on('rr_r_off')), 'rows:1',
  'OWN-01: the table owner (no signed-in database role) switches on an off role carrying permissions as before');
select is(pg_temp.try('service_role', pg_temp.switch_on('rr_r_null')), 'rows:1',
  'OWN-02: service_role switches on a role whose is_active is NULL as before');

-- ── INS · an insert needs no new rule ────────────────────────────────────────────────────────────
select throws_ok(format('insert into public.account_role_permissions (account_id, role_name, permission) values (%L, %L, %L)',
                        pg_temp.acct(), 'rr_r_nobody', 'invoices.process'),
  '23503', NULL, 'INS-01: a permission row cannot name a custom role that does not exist, so a new role row carries none');
select is(pg_temp.try('rr_mgr', format('insert into public.account_custom_roles (account_id, role_name, display_name, description, is_active) values (%L, %L, %L, %L, true)',
                                       pg_temp.acct(), 'rr_r_new', 'New', 'probe')),
  'rows:1', 'INS-02: the manager creates an active role, which starts with no permission');
select is(pg_temp.try('rr_mgr', format('with r as (insert into public.account_custom_roles (account_id, role_name, display_name, description, is_active) values (%L, %L, %L, %L, true) returning account_id, role_name) insert into public.account_role_permissions (account_id, role_name, permission) select account_id, role_name, %L from r',
                                       pg_temp.acct(), 'rr_r_new', 'New', 'probe', 'invoices.approve')),
  'refused', 'INS-03: and cannot attach invoices.approve to it in the same statement (the attach rule of dom179)');
select is(pg_temp.try('rr_mgr', format('with r as (insert into public.account_custom_roles (account_id, role_name, display_name, description, is_active) values (%L, %L, %L, %L, true) returning account_id, role_name) insert into public.account_role_permissions (account_id, role_name, permission) select account_id, role_name, %L from r',
                                       pg_temp.acct(), 'rr_r_new', 'New', 'probe', 'invoices.process')),
  'rows:1', 'INS-04: while a permission the manager holds attaches');

-- ── HCP · has_custom_permission for a signed-in database role with no user id ────────────────────
select is(pg_temp.ask('rr_seat', pg_temp.uid('rr_seat'), pg_temp.acct(), 'invoices.approve'), 'true',
  'HCP-01: a signed-in user on an active custom role asking about themself still gets true');
select is(pg_temp.ask('authed_empty', pg_temp.uid('rr_seat'), pg_temp.acct(), 'invoices.approve'), 'false',
  'HCP-02: the authenticated database role with no claims at all gets false about a user who holds the permission');
select is(pg_temp.ask('authed_role_claim', pg_temp.uid('rr_seat'), pg_temp.acct(), 'invoices.approve'), 'false',
  'HCP-03: so does the authenticated database role with claims that name a role and no user');
select is(pg_temp.ask('authed_forged', pg_temp.uid('rr_seat'), pg_temp.acct(), 'invoices.approve'), 'false',
  'HCP-04: and the authenticated database role whose claims name service_role: the database role is what counts');
select is(pg_temp.ask('anon_wrapped', pg_temp.uid('rr_seat'), pg_temp.acct(), 'invoices.approve'), 'false',
  'HCP-05: the anon database role with no user id gets false');
select is(pg_temp.ask('login_authed', pg_temp.uid('rr_seat'), pg_temp.acct(), 'invoices.approve'), 'false',
  'HCP-11: a session logged in as authenticated with no role switched and no user id gets false');
select is(pg_temp.ask('owner_db', pg_temp.uid('rr_seat'), pg_temp.acct(), 'invoices.approve'), 'true',
  'HCP-06: with no database role switched and no JWT (the table owner) the answer about another user is true, as before');
select is(pg_temp.ask('service_role', pg_temp.uid('rr_seat'), pg_temp.acct(), 'invoices.approve'), 'true',
  'HCP-07: service_role is answered as before');
select is(pg_temp.ask('rr_mgr', pg_temp.uid('rr_seat'), pg_temp.acct(), 'invoices.approve'), 'false',
  'HCP-08: a signed-in user asking about someone else still gets false');
select is(pg_temp.ask('authed_empty', pg_temp.uid('rr_seat'), pg_temp.acct(), 'invoices.approve', 'has_permission'), 'false',
  'HCP-09: has_permission, which calls it last, is false for the authenticated database role with no user id');
select is(pg_temp.ask('rr_seat', pg_temp.uid('rr_seat'), pg_temp.acct(), 'invoices.approve', 'has_permission'), 'true',
  'HCP-10: and true for the signed-in seat itself');

-- ── GRT · the function is as dom180 left it ─────────────────────────────────────────────────────
select is((select count(*)::int from pg_proc p
            where p.oid = to_regprocedure('public.has_custom_permission(uuid, uuid, public.app_permissions)')
              and p.prosecdef and p.provolatile = 's' and p.prorettype = 'boolean'::regtype
              and p.proconfig @> array['search_path=""']
              and has_function_privilege('authenticated', p.oid, 'execute')
              and has_function_privilege('service_role', p.oid, 'execute')
              and not has_function_privilege('anon', p.oid, 'execute')
              and not exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                               where a.privilege_type = 'EXECUTE' and a.grantee = 0)),
  1, 'GRT-01: has_custom_permission is SECURITY DEFINER, STABLE, search_path pinned, boolean; authenticated and service_role execute it, anon and PUBLIC do not');
select is((select count(*)::int from pg_trigger t
            where t.tgrelid = 'public.account_custom_roles'::regclass and not t.tgisinternal
              and t.tgname in ('trz_custom_role_guard_trg', 'trz_custom_role_active_permission_guard_trg')),
  2, 'GRT-02: public.account_custom_roles carries dom179''s trigger and the active-role trigger');

select is((select count(*)::int from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname like 'trz_custom_role_active%'
              and p.proname = 'trz_custom_role_active_permission_guard' and not p.prosecdef
              and not has_function_privilege('authenticated', p.oid, 'execute')
              and not has_function_privilege('anon', p.oid, 'execute')),
  1, 'GRT-03: the trigger function is the only function this migration adds; it is SECURITY INVOKER and neither authenticated nor anon can execute it');
select is((select count(*)::int from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'trz_custom_role_active%'),
  1, 'GRT-04: and no other function of that name exists, so no signed-in caller can ask about a role directly');

select * from finish();
ROLLBACK;
