-- ============================================================================
-- dom177, dom178 · TRZ-032 · partner invitations have a capped expiry, outside-party seats do not read them, and the
-- database issues every invitation token · pgTAP
-- ============================================================================
-- THE CLAIMS.
--   OUT   A seat holding any of the nine outside-party roles (public.trz_outside_party_role, dom080) on an LSP account
--         reads none of that account's partner invitations, and, even when its role is given partners.manage, cannot
--         insert, update or delete them. Inside seats (owner, lsp_account_manager, lsp_viewer) read them as before. The
--         question is asked per account: a person who is a customer of one LSP and staff at another reads the second
--         LSP's invitations. (dom177)
--   CAP   A signed-in seat that may manage partner invitations can create one expiring up to now + 7 days (the column
--         default and the invite route's lifetime, with ten minutes of clock allowance) and can renew one, including one
--         that has run out, to that bound, sending no token; it cannot create or renew one further out than that, nor into
--         the past. An UPDATE that leaves the expiry as it was (a cancellation) is not affected, whatever expiry the row
--         carries. (dom177, dom178)
--   TOK   A signed-in caller never sets or changes invitation_token: a token-only update, a renewal that brings its own
--         token and writing back the token a row held before are refused. A renewal gets a token the database issues, so
--         the link sent before it cannot be accepted and the new one can. An UPDATE that is not a renewal keeps the token.
--         (dom178)
--   INS   An insert that names its own token ends with a token the database issued. (dom178)
--   REV   Bringing a declined row back into 'pending' is a renewal: it is held to the cap and gets a new token. (dom178)
--   UPS   INSERT ... ON CONFLICT DO UPDATE: a conflict branch that sets the token is refused, and one that renews gets a new
--         database-issued token. (dom178)
--   SHP   The five policies are restrictive and for authenticated only, the four containment policies are dom150's
--         predicate on primary_lsp_account_id, the two permissive policies that decide who may read and write are
--         unchanged, both triggers run invoker functions with a pinned search_path that no signed-in role can call, and
--         the token trigger fires before the renewal trigger.
--
-- EVIDENCE THAT THE SUITE CAN GO RED. Measured on clean-room databases, 15 Nov 2026:
--   built without dom177 and dom178                              33 of 55 red: OUT-02, OUT-06, OUT-09, OUT-10, OUT-11,
--                                                                CAP-04, CAP-05, CAP-06, CAP-08, CAP-09, CAP-10, CAP-14,
--                                                                TOK-01 to TOK-05, TOK-08 to TOK-11, INS-02, REV-01,
--                                                                REV-04, UPS-01, UPS-03, SHP-01, SHP-02, SHP-04 to SHP-08
--   built with dom177 and without dom178                         21 of 55 red: CAP-07, CAP-12, CAP-13, TOK-01, TOK-03,
--                                                                TOK-04, TOK-05, TOK-08 to TOK-11, INS-02, REV-01,
--                                                                REV-03, REV-04, UPS-01, UPS-02, UPS-03, SHP-06, SHP-07,
--                                                                SHP-08
-- With both applied, each rule removed on its own:
--   dom177's insert expiry cap policy dropped                    CAP-04, CAP-05, CAP-06, CAP-14, SHP-01
--   dom177's select containment policy dropped                   OUT-02, OUT-06, SHP-01
--   dom177's insert, update and delete containment dropped       OUT-09, SHP-01
--   dom177's renewal trigger dropped                             SHP-04, SHP-08 (dom178 now holds both renewal rules)
--   dom178's trigger dropped                                     CAP-07, CAP-12, CAP-13, TOK-01, TOK-03, TOK-04, TOK-05,
--                                                                TOK-08 to TOK-11, INS-02, REV-01, REV-03, REV-04,
--                                                                UPS-01, UPS-02, UPS-03, SHP-06, SHP-08
--   dom178's insert branch removed                               INS-02
--   dom178's refusal of a changed token removed                  TOK-04, TOK-05, TOK-08 to TOK-11, UPS-01
--   dom178's new token on a renewal removed                      CAP-07, CAP-12, CAP-13, TOK-01, TOK-03, TOK-07 to
--                                                                TOK-11, REV-03, REV-04, UPS-02, UPS-03
--   dom178's revival counted as a renewal removed                REV-01, REV-04
-- OUT-10 and OUT-11 go red only with both containments gone: an UPDATE or DELETE reaches only rows its seat can read, so either
-- one alone holds them. The remaining assertions pin that ordinary use keeps working and pass in every run.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(55);

select tests.create_supabase_user('pl_owner', 'pl_owner@test.com');   -- primary owner of PlLsp (owner holds partners.manage)
select tests.create_supabase_user('pl_mgr',   'pl_mgr@test.com');     -- lsp_account_manager on PlLsp: inside, holds partners.manage
select tests.create_supabase_user('pl_view',  'pl_view@test.com');    -- lsp_viewer on PlLsp: inside, membership read only
select tests.create_supabase_user('pl_cust',  'pl_cust@test.com');    -- customer on PlLsp, lsp_account_manager on PlOther
select tests.create_supabase_user('pl_obown', 'pl_obown@test.com');   -- primary owner of PlOther
select tests.create_supabase_user('pl_renew', 'pl_renew@test.com');   -- the invitee whose invitation is renewed
select tests.create_supabase_user('pl_keep',  'pl_keep@test.com');    -- the invitee of PL-KEEP, which goes through the two-step update
-- one seat for every outside role the module names, found in the catalogue, not typed
select tests.create_supabase_user('plo_' || r.name, 'plo_' || r.name || '@test.com')
  from public.roles r where public.trz_outside_party_role(r.name) order by r.name;
set local role postgres;

select public.create_team_account('PlLsp'::text,   tests.get_supabase_uid('pl_owner'));
select public.create_team_account('PlOther'::text, tests.get_supabase_uid('pl_obown'));
update public.accounts set account_type = 'lsp' where slug in ('pllsp', 'plother');

insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('pl_mgr'),  makerkit.get_account_id_by_slug('pllsp'),   'lsp_account_manager'),
  (tests.get_supabase_uid('pl_view'), makerkit.get_account_id_by_slug('pllsp'),   'lsp_viewer'),
  (tests.get_supabase_uid('pl_cust'), makerkit.get_account_id_by_slug('pllsp'),   'customer'),
  (tests.get_supabase_uid('pl_cust'), makerkit.get_account_id_by_slug('plother'), 'lsp_account_manager')
on conflict (user_id, account_id) do nothing;
insert into public.accounts_memberships (user_id, account_id, account_role)
select tests.get_supabase_uid('plo_' || r.name), makerkit.get_account_id_by_slug('pllsp'), r.name
  from public.roles r where public.trz_outside_party_role(r.name)
on conflict (user_id, account_id) do nothing;

create temp table pl_outside (seat text primary key, role text not null);
insert into pl_outside select 'plo_' || r.name, r.name from public.roles r where public.trz_outside_party_role(r.name);
grant select on pl_outside to authenticated;

-- PlLsp's four invitations and PlOther's one, written as the table owner. PL-LEGACY carries an expiry longer than the cap,
-- as a row written before it might.
insert into public.partner_invitations
  (primary_lsp_account_id, partner_email, partner_name, partner_code, invitation_token, created_by, status, expires_at)
values
  (makerkit.get_account_id_by_slug('pllsp'),   'pl_live@test.com',   'Live',   'PL-LIVE',   'b1770000-0000-4000-8000-000000000001', tests.get_supabase_uid('pl_owner'), 'pending', now() + interval '3 days'),
  (makerkit.get_account_id_by_slug('pllsp'),   'pl_renew@test.com',  'Renew',  'PL-OLD',    'b1770000-0000-4000-8000-000000000002', tests.get_supabase_uid('pl_owner'), 'pending', now() - interval '1 day'),
  (makerkit.get_account_id_by_slug('pllsp'),   'pl_legacy@test.com', 'Legacy', 'PL-LEGACY', 'b1770000-0000-4000-8000-000000000003', tests.get_supabase_uid('pl_owner'), 'pending', now() + interval '20 days'),
  (makerkit.get_account_id_by_slug('pllsp'),   'pl_keep@test.com',   'Keep',   'PL-KEEP',   'b1770000-0000-4000-8000-000000000004', tests.get_supabase_uid('pl_owner'), 'pending', now() + interval '3 days'),
  (makerkit.get_account_id_by_slug('plother'), 'pl_ob@test.com',     'Ob',     'PL-OB',     'b1770000-0000-4000-8000-000000000005', tests.get_supabase_uid('pl_obown'), 'pending', now() + interval '3 days');

/** One statement as one seat, undone if it writes: 'rows:N' · 'refused' (42501) · 'error:<SQLSTATE>'. A select is counted. */
create function pg_temp.try(p_seat text, p_sql text)
returns text language plpgsql as $$
declare v_n bigint; v_out text;
begin
  perform makerkit.authenticate_as(p_seat);
  begin
    if p_sql ~* '^\s*select' then
      execute 'select count(*) from (' || p_sql || ') q' into v_n;
      v_out := 'rows:' || v_n;
    else
      execute p_sql;
      get diagnostics v_n = row_count;
      raise exception using errcode = 'PL000', message = 'rows:' || v_n;
    end if;
  exception when others then
    v_out := case when sqlstate = 'PL000' then sqlerrm when sqlstate = '42501' then 'refused' else 'error:' || sqlstate end;
  end;
  execute 'set local role postgres';
  return v_out;
end $$;

-- ── OUT · outside-party seats do not reach the account's partner invitations ──────────────────────
select is(
  (select string_agg(role, ', ' order by role) from pl_outside),
  'customer, partner, shipper_account_manager, shipper_auditor, shipper_finance_controller, shipper_operations_coordinator, shipper_procurement_manager, subcontractor, vendor',
  'OUT-01: one seat is checked for each of the nine outside roles trz_outside_party_role names');

select is(
  (select string_agg(o.role || '=' || pg_temp.try(o.seat, format('select 1 from public.partner_invitations where primary_lsp_account_id = %L',
                                                                  makerkit.get_account_id_by_slug('pllsp'))), ' ' order by o.role)
     from pl_outside o),
  (select string_agg(role || '=rows:0', ' ' order by role) from pl_outside),
  'OUT-02: a seat holding any outside role on the LSP account reads none of its partner invitations');

select is(pg_temp.try('pl_owner', format('select 1 from public.partner_invitations where primary_lsp_account_id = %L', makerkit.get_account_id_by_slug('pllsp'))),
  'rows:4', 'OUT-03: the primary owner still reads all four');
select is(pg_temp.try('pl_mgr', format('select 1 from public.partner_invitations where primary_lsp_account_id = %L', makerkit.get_account_id_by_slug('pllsp'))),
  'rows:4', 'OUT-04: an inside manager (lsp_account_manager) still reads all four');
select is(pg_temp.try('pl_view', format('select 1 from public.partner_invitations where primary_lsp_account_id = %L', makerkit.get_account_id_by_slug('pllsp'))),
  'rows:4', 'OUT-05: an inside read-only seat (lsp_viewer) still reads all four through its membership');

select is(pg_temp.try('pl_cust', 'select 1 from public.partner_invitations'),
  'rows:1', 'OUT-06: a customer seat on PlLsp reads none of PlLsp''s rows and still reads the one row of PlOther, where it is staff');
select is(pg_temp.try('pl_cust', format('select 1 from public.partner_invitations where primary_lsp_account_id = %L', makerkit.get_account_id_by_slug('plother'))),
  'rows:1', 'OUT-07: the question is asked per account: on PlOther that person is lsp_account_manager and reads as before');

-- Give the customer role partners.manage for the rest of this block, so a refusal below is the containment and not a
-- missing permission. Rolled back with the suite.
insert into public.role_permissions (role, permission) values ('customer', 'partners.manage');
select is(public.has_permission(tests.get_supabase_uid('pl_cust'), makerkit.get_account_id_by_slug('pllsp'), 'partners.manage'::public.app_permissions),
  true, 'OUT-08: with the lift, the customer seat holds partners.manage on PlLsp');
select is(pg_temp.try('pl_cust', format(
    'insert into public.partner_invitations (primary_lsp_account_id, partner_email, partner_name, created_by) values (%L, %L, %L, %L)',
    makerkit.get_account_id_by_slug('pllsp'), 'pl_cust_new@test.com', 'Cust New', tests.get_supabase_uid('pl_cust'))),
  'refused', 'OUT-09: and still cannot insert a partner invitation on PlLsp');
select is(pg_temp.try('pl_cust', format('update public.partner_invitations set invitation_message = %L where primary_lsp_account_id = %L',
    'changed', makerkit.get_account_id_by_slug('pllsp'))),
  'rows:0', 'OUT-10: nor update one (no row is reached)');
select is(pg_temp.try('pl_cust', format('delete from public.partner_invitations where primary_lsp_account_id = %L',
    makerkit.get_account_id_by_slug('pllsp'))),
  'rows:0', 'OUT-11: nor delete one (no row is reached)');
select is(pg_temp.try('pl_cust', format(
    'insert into public.partner_invitations (primary_lsp_account_id, partner_email, partner_name, created_by) values (%L, %L, %L, %L)',
    makerkit.get_account_id_by_slug('plother'), 'pl_ob_new@test.com', 'Ob New', tests.get_supabase_uid('pl_cust'))),
  'rows:1', 'OUT-12: while on PlOther, where it is staff holding partners.manage, the same person inserts as before');
delete from public.role_permissions where role = 'customer' and permission = 'partners.manage';
select is(
  (select count(*)::text || '/' || count(*) filter (where invitation_message = 'changed')::text
     from public.partner_invitations where primary_lsp_account_id = makerkit.get_account_id_by_slug('pllsp')),
  '4/0', 'OUT-13: PlLsp still holds its four invitations, none of them changed');

-- ── CAP · the expiry a signed-in session may write ────────────────────────────────────────────────
select makerkit.authenticate_as('pl_owner');
select lives_ok(format($$ insert into public.partner_invitations (primary_lsp_account_id, partner_email, partner_name, created_by, expires_at)
                          values (%L, 'pl_cap7@test.com', 'Cap 7', %L, now() + interval '7 days') $$,
                       makerkit.get_account_id_by_slug('pllsp'), tests.get_supabase_uid('pl_owner')),
  'CAP-01: a new invitation expiring now + 7 days, what the invite route writes, is admitted');
select lives_ok(format($$ insert into public.partner_invitations (primary_lsp_account_id, partner_email, partner_name, created_by)
                          values (%L, 'pl_capdef@test.com', 'Cap default', %L) $$,
                       makerkit.get_account_id_by_slug('pllsp'), tests.get_supabase_uid('pl_owner')),
  'CAP-02: so is one that takes the column default');
select lives_ok(format($$ insert into public.partner_invitations (primary_lsp_account_id, partner_email, partner_name, created_by, expires_at)
                          values (%L, 'pl_capclk@test.com', 'Cap clock', %L, now() + interval '7 days' + interval '5 minutes') $$,
                       makerkit.get_account_id_by_slug('pllsp'), tests.get_supabase_uid('pl_owner')),
  'CAP-03: and one within the ten minutes allowed for the application server''s clock');
select throws_ok(format($$ insert into public.partner_invitations (primary_lsp_account_id, partner_email, partner_name, created_by, expires_at)
                           values (%L, 'pl_cap30@test.com', 'Cap 30', %L, now() + interval '30 days') $$,
                        makerkit.get_account_id_by_slug('pllsp'), tests.get_supabase_uid('pl_owner')),
  '42501', null,
  'CAP-04: a new invitation expiring 30 days out is refused');
select throws_ok(format($$ insert into public.partner_invitations (primary_lsp_account_id, partner_email, partner_name, created_by, expires_at)
                           values (%L, 'pl_cap8@test.com', 'Cap 8', %L, now() + interval '8 days') $$,
                        makerkit.get_account_id_by_slug('pllsp'), tests.get_supabase_uid('pl_owner')),
  '42501', null,
  'CAP-05: and so is one expiring 8 days out, one day past the lifetime');
select throws_ok(format($$ insert into public.partner_invitations (primary_lsp_account_id, partner_email, partner_name, created_by, expires_at)
                           values (%L, 'pl_cappast@test.com', 'Cap past', %L, now() - interval '1 hour') $$,
                        makerkit.get_account_id_by_slug('pllsp'), tests.get_supabase_uid('pl_owner')),
  '42501', null,
  'CAP-06: and so is one that has already expired');

select lives_ok($$ update public.partner_invitations set expires_at = now() + interval '7 days' where partner_code = 'PL-OLD' $$,
  'CAP-07: renewing an invitation that has run out to now + 7 days, sending no token, is admitted');
select throws_ok($$ update public.partner_invitations set expires_at = now() + interval '30 days' where partner_code = 'PL-LIVE' $$,
  '42501', 'A partner invitation can be renewed to expire at most 7 days from now, and not in the past.',
  'CAP-08: renewing to 30 days out is refused');
select throws_ok($$ update public.partner_invitations set expires_at = now() + interval '8 days' where partner_code = 'PL-LIVE' $$,
  '42501', 'A partner invitation can be renewed to expire at most 7 days from now, and not in the past.',
  'CAP-09: and so is renewing to 8 days out');
select throws_ok($$ update public.partner_invitations set expires_at = now() - interval '1 hour' where partner_code = 'PL-LIVE' $$,
  '42501', 'A partner invitation can be renewed to expire at most 7 days from now, and not in the past.',
  'CAP-10: and so is moving the expiry into the past');
select lives_ok($$ update public.partner_invitations
                      set status = 'declined', declined_at = now(), updated_at = now()
                    where partner_code = 'PL-LEGACY' $$,
  'CAP-11: cancelling an invitation, which leaves its expiry alone, is not affected even when that expiry is past the cap');
select makerkit.authenticate_as('pl_mgr');
select lives_ok($$ update public.partner_invitations set expires_at = now() + interval '7 days' where partner_code = 'PL-LIVE' $$,
  'CAP-12: an inside manager holding partners.manage renews within the cap as well');
set local role postgres;
select is(
  (select string_agg(partner_code || ':' || status || ':' ||
            case when expires_at > now() + interval '6 days' and expires_at <= now() + interval '7 days' then '7d'
                 when expires_at = now() + interval '3 days' then '3d'
                 when expires_at = now() + interval '20 days' then '20d'
                 else expires_at::text end, ' ' order by partner_code)
     from public.partner_invitations where partner_code in ('PL-OLD', 'PL-LEGACY', 'PL-LIVE')),
  'PL-LEGACY:declined:20d PL-LIVE:pending:7d PL-OLD:pending:7d',
  'CAP-13: the admitted writes landed and the refused ones did not');
select is(
  (select string_agg(partner_email, ', ' order by partner_email) from public.partner_invitations
    where primary_lsp_account_id = makerkit.get_account_id_by_slug('pllsp') and partner_email like 'pl\_cap%'),
  'pl_cap7@test.com, pl_capclk@test.com, pl_capdef@test.com',
  'CAP-14: exactly the three admitted new invitations exist');

-- ── TOK · the database issues the token; a signed-in caller never sets or changes it ──────────────
-- The tokens the database issues are read here as the table owner and handed to the signed-in steps through pl_tok.
create temp table pl_tok (k text primary key, v uuid not null);
grant select on pl_tok to authenticated;
insert into pl_tok select 'old_renewed', invitation_token from public.partner_invitations where partner_code = 'PL-OLD';

select is(
  (select count(*)::text from public.partner_invitations where invitation_token = 'b1770000-0000-4000-8000-000000000002')
    || '/' || ((select v from pl_tok where k = 'old_renewed') is not null)::text,
  '0/true',
  'TOK-01: after a renewal that sent no token, the token sent before it matches no row: the database issued a new one');

select makerkit.authenticate_as('pl_renew');
select throws_ok($$ select public.accept_partner_invitation('b1770000-0000-4000-8000-000000000002'::uuid) $$,
  'P0001', 'Invalid or expired invitation',
  'TOK-02: the link sent before the renewal cannot be accepted');
select lives_ok(format('select public.accept_partner_invitation(%L::uuid)', (select v from pl_tok where k = 'old_renewed')),
  'TOK-03: the link with the token the database issued can');
set local role postgres;

select makerkit.authenticate_as('pl_owner');
select throws_ok($$ update public.partner_invitations set invitation_token = 'b1770000-0000-4000-8000-0000000000a4' where partner_code = 'PL-KEEP' $$,
  '42501', 'A partner invitation''s token is issued by the database and cannot be set or changed directly.',
  'TOK-04: a token-only update by a signed-in caller is refused');
select throws_ok($$ update public.partner_invitations
                       set expires_at = now() + interval '7 days', invitation_token = 'b1770000-0000-4000-8000-0000000000a7'
                     where partner_code = 'PL-KEEP' $$,
  '42501', 'A partner invitation''s token is issued by the database and cannot be set or changed directly.',
  'TOK-05: and so is a renewal that brings its own token');
select lives_ok($$ update public.partner_invitations set invitation_message = 'a note' where partner_code = 'PL-KEEP' $$,
  'TOK-06: an update that is not a renewal and leaves the token alone is admitted');
select lives_ok($$ update public.partner_invitations
                      set expires_at = now() + interval '7 days', invitation_token = 'b1770000-0000-4000-8000-000000000004'
                    where partner_code = 'PL-KEEP' $$,
  'TOK-07: a renewal that writes the row''s own token back is admitted, as a renewal that sends no token');
set local role postgres;
insert into pl_tok select 'keep_renewed', invitation_token from public.partner_invitations where partner_code = 'PL-KEEP';
select is(
  (select (invitation_token <> 'b1770000-0000-4000-8000-000000000004')::text || '/'
            || (invitation_token not in ('b1770000-0000-4000-8000-0000000000a4', 'b1770000-0000-4000-8000-0000000000a7'))::text || '/'
            || (expires_at > now() + interval '6 days' and expires_at <= now() + interval '7 days')::text || '/' || invitation_message
     from public.partner_invitations where partner_code = 'PL-KEEP'),
  'true/true/true/a note',
  'TOK-08: so the token PL-KEEP held before is gone, neither chosen token landed, and the renewal and the note did');
select makerkit.authenticate_as('pl_owner');
select throws_ok($$ update public.partner_invitations set invitation_token = 'b1770000-0000-4000-8000-000000000004' where partner_code = 'PL-KEEP' $$,
  '42501', 'A partner invitation''s token is issued by the database and cannot be set or changed directly.',
  'TOK-09: and the token it held before the renewal cannot be written back');
set local role postgres;
select makerkit.authenticate_as('pl_keep');
select throws_ok($$ select public.accept_partner_invitation('b1770000-0000-4000-8000-000000000004'::uuid) $$,
  'P0001', 'Invalid or expired invitation',
  'TOK-10: after the refused token-only update and the renewal, PL-KEEP''s original link cannot be accepted');
select lives_ok(format('select public.accept_partner_invitation(%L::uuid)', (select v from pl_tok where k = 'keep_renewed')),
  'TOK-11: and the link with the token the database issued can');
set local role postgres;

-- ── INS · a new invitation's token is the database's ──────────────────────────────────────────────
select makerkit.authenticate_as('pl_owner');
select lives_ok(format($$ insert into public.partner_invitations (primary_lsp_account_id, partner_email, partner_name, created_by, invitation_token)
                          values (%L, 'pl_ins@test.com', 'Ins', %L, 'b1770000-0000-4000-8000-0000000000c1') $$,
                       makerkit.get_account_id_by_slug('pllsp'), tests.get_supabase_uid('pl_owner')),
  'INS-01: an insert that names its own token is admitted');
set local role postgres;
select is(
  (select count(*)::text from public.partner_invitations where invitation_token = 'b1770000-0000-4000-8000-0000000000c1')
    || '/' || (select count(*)::text from public.partner_invitations where partner_email = 'pl_ins@test.com'),
  '0/1',
  'INS-02: and the row it wrote carries a token the database issued, not the one it named');

-- ── REV · bringing a row back into 'pending' is a renewal ─────────────────────────────────────────
insert into public.partner_invitations
  (primary_lsp_account_id, partner_email, partner_name, partner_code, invitation_token, created_by, status, declined_at, expires_at)
values
  (makerkit.get_account_id_by_slug('pllsp'), 'pl_decl@test.com', 'Decl', 'PL-DECL', 'b1770000-0000-4000-8000-000000000006',
   tests.get_supabase_uid('pl_owner'), 'declined', now() - interval '1 hour', now() + interval '3 days');
select makerkit.authenticate_as('pl_owner');
select throws_ok($$ update public.partner_invitations set status = 'pending', declined_at = null where partner_code = 'PL-LEGACY' $$,
  '42501', 'A partner invitation can be renewed to expire at most 7 days from now, and not in the past.',
  'REV-01: reviving a declined invitation whose expiry is past the cap is refused');
select lives_ok($$ update public.partner_invitations set status = 'pending', declined_at = null where partner_code = 'PL-DECL' $$,
  'REV-02: reviving a declined invitation whose expiry is within the cap is admitted');
select lives_ok($$ update public.partner_invitations set status = 'pending', declined_at = null, expires_at = now() + interval '7 days'
                    where partner_code = 'PL-LEGACY' $$,
  'REV-03: and so is reviving one with a new expiry inside the cap');
set local role postgres;
select is(
  (select string_agg(partner_code || ':' || status || ':' || (invitation_token not in ('b1770000-0000-4000-8000-000000000003', 'b1770000-0000-4000-8000-000000000006'))::text, ' ' order by partner_code)
     from public.partner_invitations where partner_code in ('PL-DECL', 'PL-LEGACY')),
  'PL-DECL:pending:true PL-LEGACY:pending:true',
  'REV-04: both revived rows are pending again with a token the database issued, so their earlier links are dead');

-- ── UPS · INSERT ... ON CONFLICT DO UPDATE ────────────────────────────────────────────────────────
insert into pl_tok select 'live_before', invitation_token from public.partner_invitations where partner_code = 'PL-LIVE';
select makerkit.authenticate_as('pl_owner');
select throws_ok(format($$ insert into public.partner_invitations (id, primary_lsp_account_id, partner_email, partner_name, created_by, invitation_token)
                           values (%L, %L, 'pl_live@test.com', 'Live', %L, 'b1770000-0000-4000-8000-0000000000d1')
                           on conflict (id) do update set invitation_token = excluded.invitation_token $$,
                        (select id from public.partner_invitations where partner_code = 'PL-LIVE'),
                        makerkit.get_account_id_by_slug('pllsp'), tests.get_supabase_uid('pl_owner')),
  '42501', 'A partner invitation''s token is issued by the database and cannot be set or changed directly.',
  'UPS-01: an upsert whose conflict branch sets the token is refused');
select lives_ok(format($$ insert into public.partner_invitations (id, primary_lsp_account_id, partner_email, partner_name, created_by, invitation_token)
                          values (%L, %L, 'pl_live@test.com', 'Live', %L, 'b1770000-0000-4000-8000-0000000000d2')
                          on conflict (id) do update set expires_at = now() + interval '6 days' $$,
                       (select id from public.partner_invitations where partner_code = 'PL-LIVE'),
                       makerkit.get_account_id_by_slug('pllsp'), tests.get_supabase_uid('pl_owner')),
  'UPS-02: an upsert whose conflict branch renews within the cap is admitted');
set local role postgres;
select is(
  (select (invitation_token <> (select v from pl_tok where k = 'live_before'))::text || '/'
            || (invitation_token not in ('b1770000-0000-4000-8000-0000000000d1', 'b1770000-0000-4000-8000-0000000000d2'))::text || '/'
            || (expires_at = now() + interval '6 days')::text
     from public.partner_invitations where partner_code = 'PL-LIVE'),
  'true/true/true',
  'UPS-03: and the renewed row carries a new database-issued token, neither the one it held nor the one the upsert named');

-- ── SHP · the policies' shape ─────────────────────────────────────────────────────────────────────
select is(
  (select string_agg(p.polname || ':' || p.polcmd::text || ':' || case when p.polpermissive then 'permissive' else 'restrictive' end
            || ':' || (select string_agg(r.rolname::text, ',' order by r.rolname) from pg_roles r where r.oid = any (p.polroles)),
            ' ' order by p.polname)
     from pg_policy p
    where p.polrelid = 'public.partner_invitations'::regclass and not p.polpermissive),
  'partner_invitations_insert_expiry_cap:a:restrictive:authenticated '
  'partner_invitations_outside_seat_delete:d:restrictive:authenticated '
  'partner_invitations_outside_seat_insert:a:restrictive:authenticated '
  'partner_invitations_outside_seat_select:r:restrictive:authenticated '
  'partner_invitations_outside_seat_update:w:restrictive:authenticated',
  'SHP-01: the five restrictive policies, the expiry cap on insert and the containment on each command, each for authenticated only');
select is(
  (select string_agg(distinct regexp_replace(e, 'public\.', '', 'g'), ' | ')
     from (select pg_get_expr(p.polqual, p.polrelid) e from pg_policy p
            where p.polrelid = 'public.partner_invitations'::regclass and p.polname like 'partner\_invitations\_outside\_seat\_%' and p.polqual is not null
           union all
           select pg_get_expr(p.polwithcheck, p.polrelid) from pg_policy p
            where p.polrelid = 'public.partner_invitations'::regclass and p.polname like 'partner\_invitations\_outside\_seat\_%' and p.polwithcheck is not null) x),
  '(NOT (primary_lsp_account_id = ANY (( SELECT trz_outside_party_accounts() AS trz_outside_party_accounts)::uuid[])))',
  'SHP-02: every containment clause is dom150''s predicate, asked once per statement, on primary_lsp_account_id');
select is(
  (select string_agg(p.polname || ':' || p.polcmd::text || ':' || coalesce(pg_get_expr(p.polqual, p.polrelid), '') || ':' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), ''),
            ' | ' order by p.polname)
     from pg_policy p where p.polrelid = 'public.partner_invitations'::regclass and p.polpermissive),
  'Partner invitations manageable by LSP with permission:*:has_permission(auth.uid(), primary_lsp_account_id, ''partners.manage''::app_permissions):has_permission(auth.uid(), primary_lsp_account_id, ''partners.manage''::app_permissions)'
  ' | Partner invitations viewable by LSP members:r:has_role_on_account(primary_lsp_account_id):',
  'SHP-03: the two permissive policies that decide who may read and write are unchanged');

select is(
  (select t.tgenabled::text || ' | ' || pg_get_triggerdef(t.oid)
     from pg_trigger t where t.tgrelid = 'public.partner_invitations'::regclass and t.tgname = 'trz_partner_invitation_renewal_trg'),
  'O | CREATE TRIGGER trz_partner_invitation_renewal_trg BEFORE UPDATE ON public.partner_invitations FOR EACH ROW WHEN ((new.expires_at IS DISTINCT FROM old.expires_at)) EXECUTE FUNCTION trz_partner_invitation_renewal()',
  'SHP-04: the renewal trigger is enabled, BEFORE UPDATE, FOR EACH ROW, and fires when expires_at changes');
select is(
  (select (not p.prosecdef)::text || ':' || coalesce(array_to_string(p.proconfig, ','), '') || ':'
            || has_function_privilege('authenticated', p.oid, 'EXECUTE')::text || ':' || has_function_privilege('anon', p.oid, 'EXECUTE')::text
     from pg_proc p where p.oid = to_regprocedure('public.trz_partner_invitation_renewal()')),
  'true:search_path="":false:false',
  'SHP-05: its function is SECURITY INVOKER, pins search_path to the empty string, and neither authenticated nor anon may execute it');

select is(
  (select t.tgenabled::text || ' | ' || pg_get_triggerdef(t.oid)
     from pg_trigger t where t.tgrelid = 'public.partner_invitations'::regclass and t.tgname = 'trz_partner_invitation_issue_token_trg'),
  'O | CREATE TRIGGER trz_partner_invitation_issue_token_trg BEFORE INSERT OR UPDATE ON public.partner_invitations FOR EACH ROW EXECUTE FUNCTION trz_partner_invitation_issue_token()',
  'SHP-06: the token trigger is enabled, BEFORE INSERT OR UPDATE, FOR EACH ROW, with no condition');
select is(
  (select (not p.prosecdef)::text || ':' || coalesce(array_to_string(p.proconfig, ','), '') || ':'
            || has_function_privilege('authenticated', p.oid, 'EXECUTE')::text || ':' || has_function_privilege('anon', p.oid, 'EXECUTE')::text
     from pg_proc p where p.oid = to_regprocedure('public.trz_partner_invitation_issue_token()')),
  'true:search_path="":false:false',
  'SHP-07: its function is SECURITY INVOKER, pins search_path to the empty string, and neither authenticated nor anon may execute it');
select is(
  (select string_agg(t.tgname::text, ' ' order by t.tgname::text collate "C")
     from pg_trigger t where t.tgrelid = 'public.partner_invitations'::regclass and not t.tgisinternal and (t.tgtype & 2) = 2 and (t.tgtype & 16) = 16),
  'trz_partner_invitation_issue_token_trg trz_partner_invitation_renewal_trg',
  'SHP-08: of the BEFORE UPDATE triggers, which fire in name order, the token trigger fires before the renewal trigger');

select * from finish();
ROLLBACK;
