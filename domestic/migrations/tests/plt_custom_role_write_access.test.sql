-- ============================================================================
-- TRZ-314 · who may write an account's custom roles and their permissions · pgTAP
-- ============================================================================
-- The settings screen's create, update and delete actions run as the signed-in user, so the row-level security
-- policies on public.account_custom_roles and public.account_role_permissions (20250109000003) are the rule the
-- database applies to them: every write needs public.has_permission(auth.uid(), account_id, 'roles.manage').
--
-- THE CLAIMS, for writes running as a signed-in caller.
--   FIX   The fixture is what the claims need: the manager holds roles.manage on CrwLsp, the viewer has a seat on
--         CrwLsp without it, and the outsider holds roles.manage on CrwOther and has no seat on CrwLsp.
--   MGR   A roles.manage holder inserts, updates and deletes a custom role and its permissions on its own account. These
--         are the positive controls: the refused probes below run the same statements, so a refusal is the rule and
--         not a broken statement.
--   NRM   A member of the account without roles.manage writes none of the account's custom roles or their permissions:
--         an insert is refused, an update or delete changes no row.
--   OTH   A member of another account, holding roles.manage there, writes none of this account's custom roles or their
--         permissions, and does not see them.
--   AFT   After every refused probe the fixture rows are as they were.
--
-- The manager attaches invoices.process, which lsp_account_manager holds, and the viewer attaches reports.view, which
-- lsp_viewer holds, so those two read the same with or without a rule limiting a custom role to permissions its author
-- holds (dom179): row-level security is what refuses the viewer. The outsider holds nothing on CrwLsp, so with dom179
-- applied its attach is refused by that rule before row-level security is asked; OTH-04 accepts either refusal.
--
-- EVIDENCE THAT THE SUITE CAN GO RED. Measured on clean-room databases, 15 Nov 2026: 30 of 30 green on this branch
-- alone and with dom179 applied. On this branch alone, with the four roles.manage write policies replaced, in a
-- rolled-back transaction:
--   by policies that ask only for a seat on the account        6 of 30 red: NRM-01 to NRM-06
--   by policies that allow every signed-in caller             11 of 30 red: NRM-01 to NRM-06, OTH-01, OTH-04 to OTH-06,
--                                                             OTH-08
--   the same, with the read policy on account_custom_roles
--   also allowing every signed-in caller                      14 of 30 red: NRM-01 to NRM-06, OTH-01 to OTH-08
-- OTH-02 and OTH-03 are held by two policies at once (the write policy, and the read policy an UPDATE or DELETE needs to
-- find the row), so they go red only when both are gone. With dom179 applied the same three replacements turn 6, 10
-- and 13 red: OTH-04 stays green, because dom179 refuses that attach on its own. The remaining assertions pin the
-- fixture and ordinary use.
--
-- try() returns 'rows:N' for a statement that ran (undone), 'rls' for a row-level security refusal, 'denied' for a
-- missing table privilege, 'refused' for any other 42501, or 'error:<SQLSTATE>'.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(30);

select tests.create_supabase_user('crw_owner', 'crw_owner@test.com');  -- primary owner of CrwLsp
select tests.create_supabase_user('crw_mgr',   'crw_mgr@test.com');    -- lsp_account_manager on CrwLsp: holds roles.manage
select tests.create_supabase_user('crw_view',  'crw_view@test.com');   -- lsp_viewer on CrwLsp: no roles.manage
select tests.create_supabase_user('crw_oown',  'crw_oown@test.com');   -- primary owner of CrwOther
select tests.create_supabase_user('crw_out',   'crw_out@test.com');    -- lsp_account_manager on CrwOther only
set local role postgres;

select public.create_team_account('CrwLsp'::text,   tests.get_supabase_uid('crw_owner'));
select public.create_team_account('CrwOther'::text, tests.get_supabase_uid('crw_oown'));
update public.accounts set account_type = 'lsp' where slug in ('crwlsp', 'crwother');

insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('crw_mgr'),  makerkit.get_account_id_by_slug('crwlsp'),   'lsp_account_manager'),
  (tests.get_supabase_uid('crw_view'), makerkit.get_account_id_by_slug('crwlsp'),   'lsp_viewer'),
  (tests.get_supabase_uid('crw_out'),  makerkit.get_account_id_by_slug('crwother'), 'lsp_account_manager')
on conflict (user_id, account_id) do nothing;

-- Fixture rows on CrwLsp, written as the table owner: crw_desk carrying invoices.view.
insert into public.account_custom_roles (account_id, role_name, display_name, description, hierarchy_level) values
  (makerkit.get_account_id_by_slug('crwlsp'), 'crw_desk', 'Desk', 'fixture', 300);
insert into public.account_role_permissions (account_id, role_name, permission) values
  (makerkit.get_account_id_by_slug('crwlsp'), 'crw_desk', 'invoices.view');

/** One statement as one seat, undone if it writes. See the header for the return values. */
create function pg_temp.try(p_seat text, p_sql text)
returns text language plpgsql as $$
declare v_n bigint; v_out text;
begin
  perform makerkit.authenticate_as(p_seat);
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
  return v_out;
end $$;

/** How many rows a seat can read, as that seat. */
create function pg_temp.visible(p_seat text, p_sql text)
returns bigint language plpgsql as $$
declare v_n bigint;
begin
  perform makerkit.authenticate_as(p_seat);
  execute p_sql into v_n;
  execute 'set local role postgres';
  return v_n;
end $$;

create function pg_temp.acct() returns uuid language sql as $$ select makerkit.get_account_id_by_slug('crwlsp') $$;

create function pg_temp.new_role() returns text language sql as $$
  select format('insert into public.account_custom_roles (account_id, role_name, display_name, description, hierarchy_level) values (%L, %L, %L, %L, 300)',
                pg_temp.acct(), 'crw_night_shift', 'Night shift', 'probe')
$$;
create function pg_temp.edit_role() returns text language sql as $$
  select format('update public.account_custom_roles set display_name = %L, hierarchy_level = 400 where account_id = %L and role_name = %L',
                'Desk, edited', pg_temp.acct(), 'crw_desk')
$$;
create function pg_temp.drop_role() returns text language sql as $$
  select format('delete from public.account_custom_roles where account_id = %L and role_name = %L', pg_temp.acct(), 'crw_desk')
$$;
create function pg_temp.attach(p_permission text) returns text language sql as $$
  select format('insert into public.account_role_permissions (account_id, role_name, permission) values (%L, %L, %L)',
                pg_temp.acct(), 'crw_desk', p_permission)
$$;
create function pg_temp.repoint() returns text language sql as $$
  select format('update public.account_role_permissions set permission = %L where account_id = %L and role_name = %L and permission = %L',
                'invoices.process', pg_temp.acct(), 'crw_desk', 'invoices.view')
$$;
create function pg_temp.detach() returns text language sql as $$
  select format('delete from public.account_role_permissions where account_id = %L and role_name = %L and permission = %L',
                pg_temp.acct(), 'crw_desk', 'invoices.view')
$$;

-- ── FIX · the fixture the claims rest on ─────────────────────────────────────────────────────────
select ok(public.has_permission(tests.get_supabase_uid('crw_mgr'), pg_temp.acct(), 'roles.manage'),
  'FIX-01: the manager holds roles.manage on CrwLsp');
select ok(not public.has_permission(tests.get_supabase_uid('crw_view'), pg_temp.acct(), 'roles.manage'),
  'FIX-02: the viewer, seated on CrwLsp, does not hold roles.manage there');
select ok(public.has_permission(tests.get_supabase_uid('crw_out'), makerkit.get_account_id_by_slug('crwother'), 'roles.manage'),
  'FIX-03: the outsider holds roles.manage on CrwOther');
select ok(not exists (select 1 from public.accounts_memberships
                       where user_id = tests.get_supabase_uid('crw_out') and account_id = pg_temp.acct()),
  'FIX-04: the outsider has no seat on CrwLsp');

-- ── MGR · the positive controls ──────────────────────────────────────────────────────────────────
select is(pg_temp.try('crw_mgr', pg_temp.new_role()),  'rows:1', 'MGR-01: the manager creates a custom role');
select is(pg_temp.try('crw_mgr', pg_temp.edit_role()), 'rows:1', 'MGR-02: the manager updates a custom role');
select is(pg_temp.try('crw_mgr', pg_temp.drop_role()), 'rows:1', 'MGR-03: the manager deletes a custom role');
select is(pg_temp.try('crw_mgr', pg_temp.attach('invoices.process')), 'rows:1', 'MGR-04: the manager attaches a permission it holds');
select is(pg_temp.try('crw_mgr', pg_temp.repoint()),   'rows:1', 'MGR-05: the manager changes a permission row');
select is(pg_temp.try('crw_mgr', pg_temp.detach()),    'rows:1', 'MGR-06: the manager removes a permission');

-- ── NRM · a member without roles.manage ──────────────────────────────────────────────────────────
select is(pg_temp.try('crw_view', pg_temp.new_role()),  'rls',    'NRM-01: the viewer cannot create a custom role');
select is(pg_temp.try('crw_view', pg_temp.edit_role()), 'rows:0', 'NRM-02: the viewer''s update of a custom role changes no row');
select is(pg_temp.try('crw_view', pg_temp.drop_role()), 'rows:0', 'NRM-03: the viewer''s delete of a custom role removes no row');
select is(pg_temp.try('crw_view', pg_temp.attach('reports.view')), 'rls',
  'NRM-04: the viewer cannot attach a permission, even reports.view, which lsp_viewer holds');
select is(pg_temp.try('crw_view', pg_temp.repoint()),   'rows:0', 'NRM-05: the viewer''s update of a permission row changes no row');
select is(pg_temp.try('crw_view', pg_temp.detach()),    'rows:0', 'NRM-06: the viewer''s delete of a permission row removes no row');
select is(pg_temp.visible('crw_view', format('select count(*) from public.account_custom_roles where account_id = %L', pg_temp.acct())), 1::bigint,
  'NRM-07: the viewer still reads the account''s custom roles, so the zero-row writes above are the write rule, not a read rule');

-- ── OTH · a member of another account ────────────────────────────────────────────────────────────
select is(pg_temp.try('crw_out', pg_temp.new_role()),  'rls',    'OTH-01: the outsider cannot create a custom role on CrwLsp');
select is(pg_temp.try('crw_out', pg_temp.edit_role()), 'rows:0', 'OTH-02: the outsider''s update of a CrwLsp custom role changes no row');
select is(pg_temp.try('crw_out', pg_temp.drop_role()), 'rows:0', 'OTH-03: the outsider''s delete of a CrwLsp custom role removes no row');
select ok(pg_temp.try('crw_out', pg_temp.attach('invoices.process')) in ('rls', 'refused'),
  'OTH-04: the outsider cannot attach a permission on CrwLsp');
select is(pg_temp.try('crw_out', pg_temp.repoint()),   'rows:0', 'OTH-05: the outsider''s update of a CrwLsp permission row changes no row');
select is(pg_temp.try('crw_out', pg_temp.detach()),    'rows:0', 'OTH-06: the outsider''s delete of a CrwLsp permission row removes no row');
select is(pg_temp.visible('crw_out', format('select count(*) from public.account_custom_roles where account_id = %L', pg_temp.acct())), 0::bigint,
  'OTH-07: the outsider does not see CrwLsp''s custom roles');
select is(pg_temp.visible('crw_out', format('select count(*) from public.account_role_permissions where account_id = %L', pg_temp.acct())), 0::bigint,
  'OTH-08: nor their permissions');
select is(pg_temp.try('crw_out', format('insert into public.account_custom_roles (account_id, role_name, display_name, description, hierarchy_level) values (%L, %L, %L, %L, 300)',
                                         makerkit.get_account_id_by_slug('crwother'), 'crw_night_shift', 'Night shift', 'probe')), 'rows:1',
  'OTH-09: the same insert on its own account, CrwOther, is accepted');

-- ── AFT · the fixture is as it was ───────────────────────────────────────────────────────────────
select is((select count(*)::int from public.account_custom_roles where account_id = pg_temp.acct()), 1,
  'AFT-01: CrwLsp still holds exactly one custom role');
select is((select display_name || '/' || hierarchy_level from public.account_custom_roles where account_id = pg_temp.acct() and role_name = 'crw_desk'),
  'Desk/300', 'AFT-02: its details are unchanged');
select is((select string_agg(permission::text, ',' order by permission) from public.account_role_permissions where account_id = pg_temp.acct()),
  'invoices.view', 'AFT-03: its permissions are unchanged');
select is((select count(*)::int from public.account_custom_roles where account_id = makerkit.get_account_id_by_slug('crwother')), 0,
  'AFT-04: the accepted OTH-09 insert was undone by the probe, so CrwOther holds none');

select * from finish();
ROLLBACK;
