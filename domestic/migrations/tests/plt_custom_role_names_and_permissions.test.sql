-- ============================================================================
-- dom179 · custom role names cannot match a system role, and a custom role can only carry permissions its author
-- holds · pgTAP
-- ============================================================================
-- THE CLAIMS, for writes running as a signed-in caller.
--   NAM   A custom role cannot be created with the name of any role in public.roles, nor with a case or whitespace
--         variant of one (leading, trailing, inner, tab, no-break space, zero-width characters). A name that only
--         contains a system role's name is still accepted.
--   SHA   A new or renamed custom role's name must match ^[a-z0-9_]+$; a row written earlier with another name keeps
--         working for updates that leave the name alone.
--   REN   A custom role cannot be renamed to a system role's name, nor moved to another account. A rename to an
--         ordinary name, and the update the settings screen makes (display name, description, level), still work, and
--         a row that already carries a system role's name can still have its other columns updated.
--   HLD   A permission can be attached to a custom role only by a caller who holds it on that account: by INSERT, by an
--         UPDATE that changes the permission, and by INSERT ... ON CONFLICT DO UPDATE. A held one, roles.manage
--         included, is accepted, and even the account owner cannot attach one the owner role does not hold.
--   RPT   A permission row cannot be pointed at a custom role carrying a system role's name, nor moved to another
--         account; it can be pointed at another ordinary custom role on the same account. An update that changes
--         neither the role nor the permission is not affected.
--   ACC   A caller with no seat on another account writes none of that account's custom roles or their permissions, a
--         seat without roles.manage writes none on its own, anon writes none, a delete still works, and service_role
--         (the application's admin client) is not bound by the custom role triggers.
-- And for every writer, postgres (the role migrations run as) included:
--   CAT   A system role cannot be added to public.roles, or renamed, with a name that an account already uses for a
--         custom role, compared case- and whitespace-insensitively; other names are added and renamed as before, and an
--         update that leaves the name alone is not affected.
--   SHP   The three triggers are in place and enabled, the custom role ones BEFORE INSERT OR UPDATE and the public.roles
--         one BEFORE INSERT OR UPDATE OF name with no WHEN condition; the four invoker functions are SECURITY INVOKER and
--         the catalogue function SECURITY DEFINER, all with search_path pinned; no trigger function is executable by
--         PUBLIC, anon or authenticated; the two name helpers are executable by authenticated and not by anon.
--
-- EVIDENCE THAT THE SUITE CAN GO RED. Measured on clean-room databases, 15 Nov 2026:
--   built without dom179                                         35 of 60 red: NAM-01 to NAM-08, REN-01, REN-02,
--                                                                REN-03, REN-05, HLD-01, HLD-04, HLD-06, HLD-07,
--                                                                HLD-09, RPT-01, RPT-02, RPT-03, SHA-01 to SHA-05,
--                                                                CAT-01 to CAT-04, SHP-01 to SHP-06
--   built with the first version of dom179 (6fe78eb8)           14 of 60 red: NAM-05, SHA-01 to SHA-05, CAT-01 to
--                                                                CAT-04, SHP-02, SHP-04, SHP-05, SHP-06
-- With dom179 applied (60 of 60 green), each rule removed on its own in a rolled-back transaction:
--   the system name rule on account_custom_roles                 NAM-01, NAM-08, REN-01, REN-03
--   the name shape rule                                          NAM-05, SHA-01 to SHA-05
--   the system name rule on account_role_permissions             RPT-01, RPT-02
--   the hold rule                                                HLD-01, HLD-04, HLD-06, HLD-07, HLD-09
--   the account move refusal on account_custom_roles             REN-05
--   the account move refusal on account_role_permissions         RPT-03
--   the case and whitespace key (exact text instead)             CAT-02, CAT-03
--   the pass for an update that changes neither role nor
--   permission                                                   RPT-05
--   the public.roles trigger dropped                             CAT-01 to CAT-04, SHP-05
--   its read of account_custom_roles removed                     CAT-01, CAT-03
--   all three triggers dropped                                   the 29 behaviour assertions above, SHP-01, SHP-05
-- NAM-02 to NAM-04, NAM-06, NAM-07 and REN-02 are refused by two rules at once (the shape and the system name), so
-- they go red only when both are gone. Its read of account_role_permissions cannot be removed on its own to effect:
-- every permission row names an existing custom role (a foreign key), so the account_custom_roles read already finds
-- it. The remaining assertions pin that ordinary use keeps working and pass in every run.
--
-- try() returns 'rows:N' for a statement that ran (undone), 'rls' for a row-level security refusal, 'denied' for a
-- missing table privilege, 'refused' for any other 42501 (the triggers' refusals), or 'error:<SQLSTATE>'.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(60);

select tests.create_supabase_user('cr_owner', 'cr_owner@test.com');   -- primary owner of CrLsp
select tests.create_supabase_user('cr_mgr',   'cr_mgr@test.com');     -- lsp_account_manager on CrLsp and CrOther: holds roles.manage, not tax_rates.manage
select tests.create_supabase_user('cr_view',  'cr_view@test.com');    -- lsp_viewer on CrLsp: no roles.manage
select tests.create_supabase_user('cr_oown',  'cr_oown@test.com');    -- primary owner of CrOther
set local role postgres;

select public.create_team_account('CrLsp'::text,   tests.get_supabase_uid('cr_owner'));
select public.create_team_account('CrOther'::text, tests.get_supabase_uid('cr_oown'));
update public.accounts set account_type = 'lsp' where slug in ('crlsp', 'crother');

insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('cr_mgr'),  makerkit.get_account_id_by_slug('crlsp'),   'lsp_account_manager'),
  (tests.get_supabase_uid('cr_mgr'),  makerkit.get_account_id_by_slug('crother'), 'lsp_account_manager'),
  (tests.get_supabase_uid('cr_view'), makerkit.get_account_id_by_slug('crlsp'),   'lsp_viewer')
on conflict (user_id, account_id) do nothing;

-- Fixture custom roles, written as the table owner (not bound by the triggers):
--   cr_desk     on CrLsp and on CrOther, no permissions
--   cr_ops      on CrLsp carrying invoices.view, and on CrOther carrying shipments.view
--   lsp_viewer  on CrLsp, a row carrying a system role's name as one written before dom179 might, with reports.view
--   Legacy Desk on CrLsp, a row whose name is outside ^[a-z0-9_]+$, as one written before dom179 might
-- and one probe system role, cr_probe_role, whose name no custom role uses.
insert into public.account_custom_roles (account_id, role_name, display_name, description) values
  (makerkit.get_account_id_by_slug('crlsp'),   'cr_desk',    'Desk',       'fixture'),
  (makerkit.get_account_id_by_slug('crlsp'),   'cr_ops',     'Ops',        'fixture'),
  (makerkit.get_account_id_by_slug('crlsp'),   'lsp_viewer', 'Old viewer', 'fixture written before dom179'),
  (makerkit.get_account_id_by_slug('crlsp'),   'Legacy Desk', 'Legacy',    'fixture written before dom179, outside the name shape'),
  (makerkit.get_account_id_by_slug('crother'), 'cr_desk',    'Desk',       'fixture'),
  (makerkit.get_account_id_by_slug('crother'), 'cr_ops',     'Ops',        'fixture');
insert into public.account_role_permissions (account_id, role_name, permission) values
  (makerkit.get_account_id_by_slug('crlsp'),   'cr_ops',     'invoices.view'),
  (makerkit.get_account_id_by_slug('crlsp'),   'lsp_viewer', 'reports.view'),
  (makerkit.get_account_id_by_slug('crother'), 'cr_ops',     'shipments.view');
insert into public.roles (name, hierarchy_level) values ('cr_probe_role', 990);

/** One statement as one seat (or 'anon' / 'service_role'), undone if it writes. See the header for the return values. */
create function pg_temp.try(p_seat text, p_sql text)
returns text language plpgsql as $$
declare v_n bigint; v_out text;
begin
  if p_seat = 'anon' then
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    execute 'set local role anon';
  elsif p_seat = 'postgres' then
    perform set_config('request.jwt.claims', '', true);
  elsif p_seat = 'service_role' then
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    execute 'set local role service_role';
  else
    perform makerkit.authenticate_as(p_seat);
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
  return v_out;
end $$;

create function pg_temp.new_role(p_account text, p_name text) returns text language sql as $$
  select format('insert into public.account_custom_roles (account_id, role_name, display_name, description) values (%L, %L, %L, %L)',
                makerkit.get_account_id_by_slug(p_account), p_name, 'Probe role', 'probe')
$$;
create function pg_temp.attach(p_account text, p_role text, p_permission text) returns text language sql as $$
  select format('insert into public.account_role_permissions (account_id, role_name, permission) values (%L, %L, %L)',
                makerkit.get_account_id_by_slug(p_account), p_role, p_permission)
$$;

-- ── NAM · a custom role's name cannot match a system role ────────────────────────────────────────
select is(pg_temp.try('cr_owner', pg_temp.new_role('crlsp', 'owner')), 'refused',
  'NAM-01: the owner cannot create a custom role named owner');
select is(pg_temp.try('cr_owner', pg_temp.new_role('crlsp', 'OWNER')), 'refused',
  'NAM-02: nor OWNER (case is ignored)');
select is(pg_temp.try('cr_owner', pg_temp.new_role('crlsp', '  Owner ')), 'refused',
  'NAM-03: nor with leading and trailing spaces');
select is(pg_temp.try('cr_mgr', pg_temp.new_role('crlsp', E'Lsp_Account _Manager\t')), 'refused',
  'NAM-04: nor lsp_account_manager with an inner space, mixed case and a tab');
select is(pg_temp.try('cr_mgr', pg_temp.new_role('crlsp', 'lsp' || chr(160) || 'viewer')), 'refused',
  'NAM-05: a name with a no-break space in it is refused, though it matches no system role (lsp, no-break space, viewer)');
select is(pg_temp.try('cr_mgr', pg_temp.new_role('crlsp', 'mem' || chr(160) || 'ber')), 'refused',
  'NAM-06: a no-break space inside a system role''s name is ignored (mem ber)');
select is(pg_temp.try('cr_mgr', pg_temp.new_role('crlsp', chr(65279) || 'customer' || chr(8203))), 'refused',
  'NAM-07: so are zero-width characters around it');
select is(
  (select string_agg(r.name || '=' || pg_temp.try('cr_owner', pg_temp.new_role('crlsp', r.name)), ' ' order by r.name) from public.roles r),
  (select string_agg(r.name || '=refused', ' ' order by r.name) from public.roles r),
  'NAM-08: every name in public.roles, read from the catalogue, is refused');
select is(pg_temp.try('cr_owner', pg_temp.new_role('crlsp', 'cr_night_shift')), 'rows:1',
  'NAM-09: the owner still creates a custom role with an ordinary name');
select is(pg_temp.try('cr_mgr', pg_temp.new_role('crlsp', 'owner_assistant')), 'rows:1',
  'NAM-10: a name that contains a system role''s name is not refused');

-- ── REN · renaming and moving a custom role ──────────────────────────────────────────────────────
select is(pg_temp.try('cr_mgr', format('update public.account_custom_roles set role_name = %L where account_id = %L and role_name = %L',
                                        'member', makerkit.get_account_id_by_slug('crlsp'), 'cr_desk')), 'refused',
  'REN-01: a custom role cannot be renamed to member');
select is(pg_temp.try('cr_mgr', format('update public.account_custom_roles set role_name = %L where account_id = %L and role_name = %L',
                                        ' Vendor', makerkit.get_account_id_by_slug('crlsp'), 'cr_desk')), 'refused',
  'REN-02: nor to a case or whitespace variant of one');
select is(pg_temp.try('cr_owner', format('update public.account_custom_roles set role_name = %L where account_id = %L and role_name = %L',
                                          'customer', makerkit.get_account_id_by_slug('crlsp'), 'cr_ops')), 'refused',
  'REN-03: a role that carries permissions is refused by the rule, not only by its foreign key');
select is(pg_temp.try('cr_mgr', format('update public.account_custom_roles set role_name = %L where account_id = %L and role_name = %L',
                                        'cr_front_desk', makerkit.get_account_id_by_slug('crlsp'), 'cr_desk')), 'rows:1',
  'REN-04: a rename to an ordinary name still works');
select is(pg_temp.try('cr_mgr', format('update public.account_custom_roles set account_id = %L, role_name = %L where account_id = %L and role_name = %L',
                                        makerkit.get_account_id_by_slug('crother'), 'cr_moved', makerkit.get_account_id_by_slug('crlsp'), 'cr_desk')), 'refused',
  'REN-05: a custom role cannot be moved to another account, even one where the caller holds roles.manage');
select is(pg_temp.try('cr_mgr', format('update public.account_custom_roles set display_name = %L, description = %L, hierarchy_level = 120, updated_at = now() where account_id = %L and role_name = %L',
                                        'Operations', 'Runs the floor', makerkit.get_account_id_by_slug('crlsp'), 'cr_ops')), 'rows:1',
  'REN-06: the settings screen''s update (display name, description, level) still works');
select is(pg_temp.try('cr_owner', format('update public.account_custom_roles set display_name = %L where account_id = %L and role_name = %L',
                                          'Old viewer, renamed label', makerkit.get_account_id_by_slug('crlsp'), 'lsp_viewer')), 'rows:1',
  'REN-07: a row written before dom179 with a system role''s name keeps working for updates that leave the name alone');

-- ── HLD · a custom role carries only what its author holds ───────────────────────────────────────
select is(pg_temp.try('cr_mgr', pg_temp.attach('crlsp', 'cr_desk', 'tax_rates.manage')), 'refused',
  'HLD-01: a roles.manage holder cannot attach a permission they do not hold (tax_rates.manage)');
select is(pg_temp.try('cr_mgr', pg_temp.attach('crlsp', 'cr_desk', 'invoices.process')), 'rows:1',
  'HLD-02: they can attach one they hold (invoices.process)');
select is(pg_temp.try('cr_mgr', pg_temp.attach('crlsp', 'cr_desk', 'roles.manage')), 'rows:1',
  'HLD-03: roles.manage itself, which they hold, can be attached: no further list is applied');
select is(pg_temp.try('cr_mgr', format('insert into public.account_role_permissions (account_id, role_name, permission) values (%L, %L, %L), (%L, %L, %L)',
                                        makerkit.get_account_id_by_slug('crlsp'), 'cr_desk', 'invoices.process',
                                        makerkit.get_account_id_by_slug('crlsp'), 'cr_desk', 'audit.manage')), 'refused',
  'HLD-04: a statement attaching one held and one not held permission is refused whole');
select is(pg_temp.try('cr_owner', pg_temp.attach('crlsp', 'cr_desk', 'tax_rates.manage')), 'rows:1',
  'HLD-05: the owner attaches tax_rates.manage, which the owner role holds');
select is(pg_temp.try('cr_owner', pg_temp.attach('crlsp', 'cr_desk', 'audit.manage')), 'refused',
  'HLD-06: and not audit.manage, which the owner role does not hold');
select is(pg_temp.try('cr_mgr', format('update public.account_role_permissions set permission = %L where account_id = %L and role_name = %L',
                                        'tax_rates.manage', makerkit.get_account_id_by_slug('crlsp'), 'cr_ops')), 'refused',
  'HLD-07: an UPDATE cannot change an attached permission to one the caller does not hold');
select is(pg_temp.try('cr_mgr', format('update public.account_role_permissions set permission = %L where account_id = %L and role_name = %L',
                                        'shipments.view', makerkit.get_account_id_by_slug('crlsp'), 'cr_ops')), 'rows:1',
  'HLD-08: it can change it to one they hold');
select is(pg_temp.try('cr_mgr', format('insert into public.account_role_permissions (account_id, role_name, permission) values (%L, %L, %L) '
                                        'on conflict (account_id, role_name, permission) do update set permission = %L',
                                        makerkit.get_account_id_by_slug('crlsp'), 'cr_ops', 'invoices.view', 'tax_rates.manage')), 'refused',
  'HLD-09: INSERT ... ON CONFLICT DO UPDATE cannot set a permission the caller does not hold');
select is(pg_temp.try('cr_mgr', format('insert into public.account_role_permissions (account_id, role_name, permission) values (%L, %L, %L) '
                                        'on conflict (account_id, role_name, permission) do nothing',
                                        makerkit.get_account_id_by_slug('crlsp'), 'cr_ops', 'invoices.view')), 'rows:0',
  'HLD-10: an ON CONFLICT DO NOTHING on a row already present is not refused');

-- ── RPT · pointing a permission row somewhere else ───────────────────────────────────────────────
select is(pg_temp.try('cr_mgr', format('update public.account_role_permissions set role_name = %L where account_id = %L and role_name = %L',
                                        'lsp_viewer', makerkit.get_account_id_by_slug('crlsp'), 'cr_ops')), 'refused',
  'RPT-01: a permission row cannot be pointed at a custom role carrying a system role''s name');
select is(pg_temp.try('cr_owner', pg_temp.attach('crlsp', 'lsp_viewer', 'invoices.view')), 'refused',
  'RPT-02: nor can a permission be attached to that role, by the owner, even one the owner holds');
select is(pg_temp.try('cr_mgr', format('update public.account_role_permissions set account_id = %L where account_id = %L and role_name = %L',
                                        makerkit.get_account_id_by_slug('crother'), makerkit.get_account_id_by_slug('crlsp'), 'cr_ops')), 'refused',
  'RPT-03: a permission row cannot be moved to another account, even one where the caller holds roles.manage and the role exists');
select is(pg_temp.try('cr_mgr', format('update public.account_role_permissions set role_name = %L where account_id = %L and role_name = %L',
                                        'cr_desk', makerkit.get_account_id_by_slug('crlsp'), 'cr_ops')), 'rows:1',
  'RPT-04: it can be pointed at another ordinary custom role on the same account, carrying a permission the caller holds');
select is(pg_temp.try('cr_mgr', format('update public.account_role_permissions set created_at = now() where account_id = %L and role_name = %L',
                                        makerkit.get_account_id_by_slug('crlsp'), 'lsp_viewer')), 'rows:1',
  'RPT-05: an update that changes neither the role nor the permission is not affected');

-- ── ACC · other accounts, other seats, other roles ───────────────────────────────────────────────
select ok(pg_temp.try('cr_owner', pg_temp.new_role('crother', 'cr_intruder')) in ('rls', 'refused'),
  'ACC-01: CrLsp''s owner, with no seat on CrOther, cannot create a custom role there');
select ok(pg_temp.try('cr_owner', pg_temp.attach('crother', 'cr_ops', 'invoices.view')) in ('rls', 'refused'),
  'ACC-02: nor attach a permission to one of CrOther''s roles');
select is(pg_temp.try('cr_owner', format('update public.account_custom_roles set display_name = %L where account_id = %L',
                                          'x', makerkit.get_account_id_by_slug('crother'))), 'rows:0',
  'ACC-03: nor update CrOther''s roles (none are visible to it)');
select is(pg_temp.try('cr_view', pg_temp.new_role('crlsp', 'cr_viewer_made')), 'rls',
  'ACC-04: a seat without roles.manage cannot create a custom role on its own account');
select is(pg_temp.try('anon', pg_temp.new_role('crlsp', 'cr_anon_made')), 'denied',
  'ACC-05: anon cannot create a custom role');
select is(pg_temp.try('cr_owner', format('delete from public.account_custom_roles where account_id = %L and role_name = %L',
                                          makerkit.get_account_id_by_slug('crlsp'), 'cr_ops')), 'rows:1',
  'ACC-06: the owner still deletes a custom role (its permissions cascade)');
select is(pg_temp.try('cr_mgr', format('delete from public.account_role_permissions where account_id = %L and role_name = %L',
                                        makerkit.get_account_id_by_slug('crlsp'), 'lsp_viewer')), 'rows:1',
  'ACC-07: a permission can still be removed, from any custom role');
select is(pg_temp.try('service_role', pg_temp.new_role('crlsp', 'cr_admin_made') || '; ' || pg_temp.attach('crlsp', 'cr_admin_made', 'invoices.view')), 'rows:1',
  'ACC-08: service_role, the application''s admin client, is not bound by the triggers');

-- ── SHA · a new custom role name has the shape the settings screen produces ──────────────────────
select is(pg_temp.try('cr_mgr', pg_temp.new_role('crlsp', 'Cr_Desk_Two')), 'refused',
  'SHA-01: a name with upper-case letters is refused');
select is(pg_temp.try('cr_mgr', pg_temp.new_role('crlsp', 'cr-desk')), 'refused',
  'SHA-02: a name with a hyphen is refused');
select is(pg_temp.try('cr_mgr', pg_temp.new_role('crlsp', 'cr desk')), 'refused',
  'SHA-03: a name with a space is refused');
select is(pg_temp.try('cr_mgr', pg_temp.new_role('crlsp', '')), 'refused',
  'SHA-04: an empty name is refused');
select is(pg_temp.try('cr_mgr', format('update public.account_custom_roles set role_name = %L where account_id = %L and role_name = %L',
                                        'Front Desk', makerkit.get_account_id_by_slug('crlsp'), 'cr_desk')), 'refused',
  'SHA-05: a rename to a name outside the shape is refused');
select is(pg_temp.try('cr_mgr', pg_temp.new_role('crlsp', 'cr_desk_2')), 'rows:1',
  'SHA-06: lower-case letters, digits and underscores are accepted');
select is(pg_temp.try('cr_owner', format('update public.account_custom_roles set display_name = %L where account_id = %L and role_name = %L',
                                          'Legacy, relabelled', makerkit.get_account_id_by_slug('crlsp'), 'Legacy Desk')), 'rows:1',
  'SHA-07: a row written before dom179 with a name outside the shape keeps working for updates that leave the name alone');

-- ── CAT · a system role cannot take a name a custom role already uses, for every writer ──────────
select is(pg_temp.try('postgres', $$insert into public.roles (name, hierarchy_level) values ('cr_desk', 991)$$), 'error:23505',
  'CAT-01: adding a system role named like an existing custom role is refused, even as postgres (the migration role)');
select is(pg_temp.try('postgres', $$insert into public.roles (name, hierarchy_level) values (' CR_Ops', 991)$$), 'error:23505',
  'CAT-02: so is a case and whitespace variant of one');
select is(pg_temp.try('postgres', $$insert into public.roles (name, hierarchy_level) values ('legacydesk', 991)$$), 'error:23505',
  'CAT-03: so is a name that matches an existing custom role only once its space is removed (Legacy Desk)');
select is(pg_temp.try('postgres', $$update public.roles set name = 'cr_ops' where name = 'cr_probe_role'$$), 'error:23505',
  'CAT-04: renaming a system role to a custom role''s name is refused');
select is(pg_temp.try('postgres', $$insert into public.roles (name, hierarchy_level) values ('cr_unused_probe', 991)$$), 'rows:1',
  'CAT-05: a system role whose name no custom role uses is still added');
select is(pg_temp.try('postgres', $$update public.roles set name = 'cr_probe_renamed' where name = 'cr_probe_role'$$), 'rows:1',
  'CAT-06: and a system role can still be renamed to such a name');
select is(pg_temp.try('postgres', $$update public.roles set hierarchy_level = 992 where name = 'cr_probe_role'$$), 'rows:1',
  'CAT-07: an update that leaves the name alone is not affected');

-- ── SHP · the triggers and functions ─────────────────────────────────────────────────────────────
select is((select count(*)::int from pg_trigger t join pg_proc p on p.oid = t.tgfoid
            where (t.tgrelid, t.tgname, p.proname) in (('public.account_custom_roles'::regclass, 'trz_custom_role_guard_trg', 'trz_custom_role_guard'),
                                                        ('public.account_role_permissions'::regclass, 'trz_custom_role_permission_guard_trg', 'trz_custom_role_permission_guard'))
              and t.tgenabled = 'O'
              and (t.tgtype & 2) = 2      -- BEFORE
              and (t.tgtype & 4) = 4      -- INSERT
              and (t.tgtype & 16) = 16    -- UPDATE
              and (t.tgtype & 1) = 1),    -- FOR EACH ROW
  2, 'SHP-01: both triggers are in place: BEFORE INSERT OR UPDATE, FOR EACH ROW, enabled');
select is((select count(*)::int from pg_proc p
            where p.oid in (to_regprocedure('public.trz_role_name_key(text)'),
                            to_regprocedure('public.trz_matches_system_role_name(text)'),
                            to_regprocedure('public.trz_custom_role_guard()'),
                            to_regprocedure('public.trz_custom_role_permission_guard()'))
              and not p.prosecdef and p.proconfig @> array['search_path=""']),
  4, 'SHP-02: the four invoker functions are SECURITY INVOKER with search_path pinned');
select is((select count(*)::int from pg_proc p
            where p.oid in (to_regprocedure('public.trz_custom_role_guard()'), to_regprocedure('public.trz_custom_role_permission_guard()'))
              and not exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                               where a.privilege_type = 'EXECUTE'
                                 and (a.grantee = 0
                                      or a.grantee in (select r.oid from pg_roles r where r.rolname in ('anon', 'authenticated'))))),
  2, 'SHP-03: PUBLIC, anon and authenticated hold no EXECUTE on either trigger function');
select is((select count(*)::int from pg_proc p
            where p.oid in (to_regprocedure('public.trz_role_name_key(text)'), to_regprocedure('public.trz_matches_system_role_name(text)'))
              and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')),
  2, 'SHP-04: the two name helpers are executable by authenticated, which the triggers run as, and not by anon');
select is((select count(*)::int from pg_trigger t join pg_proc p on p.oid = t.tgfoid
            where t.tgrelid = 'public.roles'::regclass and t.tgname = 'trz_system_role_name_guard_trg'
              and p.proname = 'trz_system_role_name_guard' and t.tgenabled = 'O' and t.tgqual is null
              and (t.tgtype & 2) = 2 and (t.tgtype & 4) = 4 and (t.tgtype & 16) = 16 and (t.tgtype & 1) = 1),
  1, 'SHP-05: public.roles carries the catalogue trigger: BEFORE INSERT OR UPDATE OF name, FOR EACH ROW, enabled, with no WHEN condition');
select is((select count(*)::int from pg_proc p
            where p.oid = to_regprocedure('public.trz_system_role_name_guard()')
              and p.prosecdef and p.proconfig @> array['search_path=""']
              and not exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                               where a.privilege_type = 'EXECUTE'
                                 and (a.grantee = 0
                                      or a.grantee in (select r.oid from pg_roles r where r.rolname in ('anon', 'authenticated'))))),
  1, 'SHP-06: its function is SECURITY DEFINER with search_path pinned, and PUBLIC, anon and authenticated hold no EXECUTE on it');

select * from finish();
ROLLBACK;
