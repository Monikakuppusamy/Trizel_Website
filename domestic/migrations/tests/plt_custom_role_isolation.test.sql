-- ============================================================================
-- dom181 · an active custom role is only written in a read committed transaction · pgTAP
-- ============================================================================
-- THE CLAIMS, for writes running as a signed-in caller in a REPEATABLE READ transaction (the whole suite runs in one).
--   ISO   The fixture is a manager (roles.manage and invoices.process) on IsoLsp, an off role iso_r_held carrying
--         invoices.process and an on role iso_r_on.
--   REF   The manager cannot switch on iso_r_held (whose one permission the manager holds), cannot insert an active role and
--         cannot rename an active role, and the refusal says the transaction must be read
--         committed.
--   OK    Writes that do not make a role active are not asked: inserting an off role, editing another column of an off
--         role, and switching an active role off. The table owner and service_role are not bound.
-- The same writes in a READ COMMITTED transaction are the cases of plt_custom_role_reactivation, which pass there. SERIALIZABLE
-- and the reason for the rule (the permission rows must be read with a fresh snapshot) are covered by
-- scripts/custom-role-attach-race.sh, which runs real concurrent sessions.
--
-- try() returns 'rows:N' for a statement that ran (undone), 'rls' for a row-level security refusal, 'denied' for a missing
-- table privilege, 'refused' for any other 42501, or 'error:<SQLSTATE>'. why() returns the message of a refusal.
-- ============================================================================
BEGIN ISOLATION LEVEL REPEATABLE READ;
create extension if not exists "basejump-supabase_test_helpers";

select plan(10);

select tests.create_supabase_user('iso_owner', 'iso_owner@test.com');
select tests.create_supabase_user('iso_mgr',   'iso_mgr@test.com');
set local role postgres;

select public.create_team_account('IsoLsp'::text, tests.get_supabase_uid('iso_owner'));
update public.accounts set account_type = 'lsp' where slug = 'isolsp';
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('iso_mgr'), makerkit.get_account_id_by_slug('isolsp'), 'lsp_account_manager')
on conflict (user_id, account_id) do nothing;
insert into public.account_custom_roles (account_id, role_name, display_name, description, is_active) values
  (makerkit.get_account_id_by_slug('isolsp'), 'iso_r_held', 'Held', 'fixture', false),
  (makerkit.get_account_id_by_slug('isolsp'), 'iso_r_on',   'On',   'fixture', true);
insert into public.account_role_permissions (account_id, role_name, permission) values
  (makerkit.get_account_id_by_slug('isolsp'), 'iso_r_held', 'invoices.process');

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

create function pg_temp.acct() returns uuid language sql as $$ select makerkit.get_account_id_by_slug('isolsp') $$;
create function pg_temp.switch_on(p_role text) returns text language sql as $$
  select format('update public.account_custom_roles set is_active = true where account_id = %L and role_name = %L', pg_temp.acct(), p_role)
$$;
create function pg_temp.set_col(p_role text, p_set text) returns text language sql as $$
  select format('update public.account_custom_roles set %s where account_id = %L and role_name = %L', p_set, pg_temp.acct(), p_role)
$$;

select is(current_setting('transaction_isolation'), 'repeatable read', 'ISO-01: this suite runs in a REPEATABLE READ transaction');

select is(pg_temp.try('iso_mgr', pg_temp.switch_on('iso_r_held')), 'refused',
  'REF-01: the manager cannot switch on a role whose only permission the manager holds');
select is(pg_temp.why('iso_mgr', pg_temp.switch_on('iso_r_held')), 'A custom role can only be made active in a read committed transaction.',
  'REF-02: the refusal says the transaction has to be read committed');
select is(pg_temp.try('iso_mgr', format('insert into public.account_custom_roles (account_id, role_name, display_name, description, is_active) values (%L, %L, %L, %L, true)',
                                        pg_temp.acct(), 'iso_r_new', 'New', 'probe')),
  'refused', 'REF-03: nor insert an active role');
select is(pg_temp.try('iso_mgr', pg_temp.set_col('iso_r_on', 'role_name = ''iso_r_renamed''')), 'refused',
  'REF-04: nor rename an active role');

select is(pg_temp.try('iso_mgr', format('insert into public.account_custom_roles (account_id, role_name, display_name, description, is_active) values (%L, %L, %L, %L, false)',
                                        pg_temp.acct(), 'iso_r_off', 'Off', 'probe')),
  'rows:1', 'OK-01: the manager inserts an off role');
select is(pg_temp.try('iso_mgr', pg_temp.set_col('iso_r_held', 'display_name = ''Held, edited''')), 'rows:1',
  'OK-02: and edits another column of an off role');
select is(pg_temp.try('iso_mgr', pg_temp.set_col('iso_r_on', 'is_active = false')), 'rows:1',
  'OK-03: and switches an active role off');
select is(pg_temp.try('owner_db', pg_temp.switch_on('iso_r_held')), 'rows:1',
  'OK-04: the table owner switches the role on in the same transaction level');
select is(pg_temp.try('service_role', pg_temp.switch_on('iso_r_held')), 'rows:1',
  'OK-05: and so does service_role');

select * from finish();
ROLLBACK;
