BEGIN;
create extension "basejump-supabase_test_helpers" version '0.0.6';

select plan(208);

-- ============================================================
-- TS-027: approval_status, is_active and the other approval columns of
-- public.rate_cards cannot be changed from a signed-in session outside
-- the approval flow.
--
-- 20251126060849_fix_vendor_rate_card_update_policy.sql left the UPDATE
-- policy "rate_cards_update" admitting any member of an LSP vendor account
-- (every role, no permission test, any status), the holder of
-- rate_cards.manage on the card's account or on its vendor account, and
-- the partner of a partner card, with no limit on WHICH columns change.
--
-- 20261127150000_guard_rate_card_approval_columns.sql adds a BEFORE INSERT
-- trigger (a signed-in INSERT must be a draft with no approval fields, active
-- only in the creator's own account, with account and relationship columns the
-- creator is entitled to; PART 6) and a BEFORE UPDATE trigger that, for the authenticated and anon roles only, refuses a
-- change of the account and relationship columns, of the approval columns,
-- and of approval_status and is_active except the submit (draft to
-- submitted or pending_approval) and the archive and reactivate of an
-- approved card, both by the party that owns the card. parent_rate_card_id is
-- among the columns a signed-in update cannot change, and the insert guard also
-- runs last (RG-S1, RG-P1 to RG-P5), because validate_rate_card_ownership
-- copies vendor_account_id from the parent card after the first guard has run.
--
-- 20261127150099_revoke_toggle_rate_card_archive.sql revokes EXECUTE on
-- toggle_rate_card_archive from signed-in roles (RG-D15, RG-E1 to RG-E8): that
-- SECURITY DEFINER function set approved and active on any card for a holder of
-- rate_cards.manage alone, which the guard cannot see inside a definer function.
--
-- This has to be a database test: the guarantee is a trigger acting on the
-- session role, and a mocked client returns whatever it is told to.
--
-- Fixture notes
--   * Every case has its OWN rate card, so on the old policy one successful
--     attack cannot make a later assertion fail for the wrong reason.
--   * Signed-in statements run through pg_temp.as_user, which authenticates
--     as a seat inside the function, runs ONE statement and returns
--     'ok:<rows>' or 'err:<sqlstate>:<message>'. The main session stays the
--     table owner, so state is read without any role switch.
--   * The service role and cron paths run through pg_temp.as_service.
--   * Seats: rg_view (lsp_viewer), rg_drv (lsp_driver), rg_mem (member),
--     rg_mgr (lsp_account_manager) and rg_lsp_owner (owner) of the LSP;
--     rg_cust owns the customer account and rg_inv is its invoice_admin
--     (holds rate_cards.manage, not rate_cards.approve); rg_pv is a personal vendor;
--     rg_pt a partner; rg_x owns a second LSP and rg_other a second
--     customer (the other tenants).
--   * The whole file is one transaction and rolls back.
-- ============================================================

-- ============================================================
-- FIXTURES
-- ============================================================

select tests.create_supabase_user('rg_cust', 'rg_cust@test.com');
select tests.create_supabase_user('rg_lsp_owner', 'rg_lsp_owner@test.com');
select tests.create_supabase_user('rg_view', 'rg_view@test.com');
select tests.create_supabase_user('rg_drv', 'rg_drv@test.com');
select tests.create_supabase_user('rg_mem', 'rg_mem@test.com');
select tests.create_supabase_user('rg_mgr', 'rg_mgr@test.com');
select tests.create_supabase_user('rg_pv', 'rg_pv@test.com');
select tests.create_supabase_user('rg_pt', 'rg_pt@test.com');
select tests.create_supabase_user('rg_x', 'rg_x@test.com');
select tests.create_supabase_user('rg_other', 'rg_other@test.com');
select tests.create_supabase_user('rg_inv', 'rg_inv@test.com');

-- `as created`, not `as ok`: the clean room counts lines that start with "ok" against the plan, and a column header
-- of that name was four of them (TRZ-562).
select public.create_team_account('RgCust'::text, tests.get_supabase_uid('rg_cust')) is not null as created;
select public.create_team_account('RgLsp'::text, tests.get_supabase_uid('rg_lsp_owner')) is not null as created;
select public.create_team_account('RgLspX'::text, tests.get_supabase_uid('rg_x')) is not null as created;
select public.create_team_account('RgOther'::text, tests.get_supabase_uid('rg_other')) is not null as created;

update public.accounts set account_type = 'lsp' where slug in ('rglsp', 'rglspx');
update public.accounts set account_type = 'shipper' where slug in ('rgcust', 'rgother');

insert into public.accounts_memberships (account_id, user_id, account_role) values
  (makerkit.get_account_id_by_slug('rglsp'), tests.get_supabase_uid('rg_view'), 'lsp_viewer'),
  (makerkit.get_account_id_by_slug('rglsp'), tests.get_supabase_uid('rg_drv'),  'lsp_driver'),
  (makerkit.get_account_id_by_slug('rglsp'), tests.get_supabase_uid('rg_mem'),  'member'),
  (makerkit.get_account_id_by_slug('rglsp'), tests.get_supabase_uid('rg_mgr'),  'lsp_account_manager'),
  (makerkit.get_account_id_by_slug('rgcust'), tests.get_supabase_uid('rg_inv'), 'invoice_admin');

select set_config('rg.cust',  makerkit.get_account_id_by_slug('rgcust')::text, true);
select set_config('rg.lsp',   makerkit.get_account_id_by_slug('rglsp')::text, true);
select set_config('rg.lspx',  makerkit.get_account_id_by_slug('rglspx')::text, true);
select set_config('rg.other', makerkit.get_account_id_by_slug('rgother')::text, true);
select set_config('rg.pv',    tests.get_supabase_uid('rg_pv')::text, true);

-- an active vendor relationship from the LSP to the customer, and one from the personal vendor
insert into public.vendor_relationships (id, shipper_account_id, vendor_account_id, vendor_name, vendor_status) values
  ('b0000000-0000-0000-0000-000000000001', current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid, 'RgLsp', 'active'),
  ('b0000000-0000-0000-0000-000000000002', current_setting('rg.cust')::uuid, current_setting('rg.pv')::uuid,  'RgPv',  'active');

-- a partner relationship on the LSP
insert into public.partner_relationships (id, primary_lsp_account_id, partner_user_id, partner_code, status, markup_percentage) values
  ('a0000000-0000-0000-0000-000000000001', current_setting('rg.lsp')::uuid, tests.get_supabase_uid('rg_pt'), 'RGPT', 'active', 0);

-- one rate card; the status and is_active are set exactly as asked (the owner is not limited by the guard)
create function pg_temp.mk(
  p_name text, p_status text, p_acct uuid,
  p_vendor uuid default null, p_vr uuid default null, p_pr uuid default null, p_active boolean default false
) returns void language plpgsql as $$
begin
  insert into public.rate_cards (account_id, vendor_account_id, vendor_relationship_id, partner_relationship_id,
                                 rate_card_id, rate_card_name, approval_status, is_active)
  values (p_acct, p_vendor, p_vr, p_pr, p_name, p_name, p_status, p_active);
  update public.rate_cards set is_active = p_active
   where rate_card_id = p_name and account_id = p_acct and is_active is distinct from p_active;
end $$;

-- state and ids, read as the table owner
create function pg_temp.st(p_name text) returns text language sql as $$
  select approval_status || '|' || is_active::text from public.rate_cards where rate_card_id = p_name $$;
create function pg_temp.cid(p_name text) returns uuid language sql as $$
  select id from public.rate_cards where rate_card_id = p_name $$;

-- run ONE statement as a signed-in seat (or the service role); never raises
create function pg_temp.as_user(p_user text, p_sql text) returns text language plpgsql as $$
declare n int; res text;
begin
  perform makerkit.authenticate_as(p_user);
  begin
    execute p_sql;
    get diagnostics n = row_count;
    res := 'ok:' || n;
  exception when others then
    res := 'err:' || sqlstate || ':' || sqlerrm;
  end;
  reset role;
  return res;
end $$;

create function pg_temp.as_service(p_sql text) returns text language plpgsql as $$
declare n int; res text;
begin
  set local role service_role;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  begin
    execute p_sql;
    get diagnostics n = row_count;
    res := 'ok:' || n;
  exception when others then
    res := 'err:' || sqlstate || ':' || sqlerrm;
  end;
  reset role;
  return res;
end $$;

-- A. the customer's card as an LSP vendor sees it: account = customer, vendor_account_id = the LSP,
--    one card per seat per shape (1..7), plus the account-move card (8)
select pg_temp.mk('A-' || u || '-' || n,
                  case when n = 6 then 'pending_approval' when n = 7 then 'approved' else 'draft' end,
                  current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid, null, null, n = 7)
  from (values ('rg_view'), ('rg_drv'), ('rg_mem'), ('rg_mgr'), ('rg_lsp_owner')) s(u)
 cross join generate_series(1, 9) n;

-- B. the same attacks by other parties, one card each
select pg_temp.mk('B-vendor-card',  'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid, 'b0000000-0000-0000-0000-000000000001');
select pg_temp.mk('B-vendor-pend',  'pending_approval', current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid, 'b0000000-0000-0000-0000-000000000001');
select pg_temp.mk('B-cust-appr',    'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('B-cust-arch',    'approved',         current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid, null, null, true);
select pg_temp.mk('B-pv-appr',      'draft',            current_setting('rg.cust')::uuid, current_setting('rg.pv')::uuid, 'b0000000-0000-0000-0000-000000000002');
select pg_temp.mk('B-pv-active',    'draft',            current_setting('rg.cust')::uuid, current_setting('rg.pv')::uuid, 'b0000000-0000-0000-0000-000000000002');
select pg_temp.mk('B-pt-appr',      'draft',            current_setting('rg.lsp')::uuid, null, null, 'a0000000-0000-0000-0000-000000000001');
select pg_temp.mk('B-pt-active',    'draft',            current_setting('rg.lsp')::uuid, null, null, 'a0000000-0000-0000-0000-000000000001');
select pg_temp.mk('B-x-appr',       'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('B-other-appr',   'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);

-- C. other transitions and columns, on the LSP-assigned shape, one card each
select pg_temp.mk('C-demote-appr',  'approved',         current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid, null, null, true);
select pg_temp.mk('C-demote-appr2', 'approved',         current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid, null, null, true);
select pg_temp.mk('C-demote-pend',  'pending_approval', current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('C-rej-resub',    'rejected',         current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('C-appr-sub',     'approved',         current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid, null, null, true);
select pg_temp.mk('C-sub-pend',     'submitted',        current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('C-review',       'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('C-col-1',        'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('C-col-2',        'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('C-col-3',        'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('C-col-4',        'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('C-col-5',        'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('C-vend-move',    'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('C-vr-move',      'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid, 'b0000000-0000-0000-0000-000000000001');
select pg_temp.mk('C-sub-at',       'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('C-sub-active',   'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('C-sub-appat',    'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('C-arch-subat',   'approved',         current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid, null, null, true);
select pg_temp.mk('C-rej-active',   'rejected',         current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('C-same',         'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);

-- L. legitimate flows, one card each
select pg_temp.mk('L-lsp-sub-view', 'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('L-lsp-sub-mgr',  'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('L-vr-sub',       'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid, 'b0000000-0000-0000-0000-000000000001');
select pg_temp.mk('L-vr-pend',      'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid, 'b0000000-0000-0000-0000-000000000001');
select pg_temp.mk('L-pv-sub',       'draft',            current_setting('rg.cust')::uuid, current_setting('rg.pv')::uuid, 'b0000000-0000-0000-0000-000000000002');
select pg_temp.mk('L-pt-sub',       'draft',            current_setting('rg.lsp')::uuid, null, null, 'a0000000-0000-0000-0000-000000000001');
select pg_temp.mk('L-own-sub',      'draft',            current_setting('rg.cust')::uuid);
select pg_temp.mk('L-own-arch',     'approved',         current_setting('rg.cust')::uuid, null, null, null, true);
select pg_temp.mk('L-content',      'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('L-content-appr', 'approved',         current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid, null, null, true);
select pg_temp.mk('L-rename-appr',  'approved',         current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid, null, null, true);
select pg_temp.mk('L-arch',         'approved',         current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid, null, null, true);
select pg_temp.mk('L-other-own',    'draft',            current_setting('rg.other')::uuid);

-- D. definer, service-role and cron paths, one card each
select pg_temp.mk('D-svc-appr',     'submitted',        current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('D-svc-rej',      'approved',         current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid, null, null, true);
select pg_temp.mk('D-svc-warn',     'approved',         current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid, null, null, true);
select pg_temp.mk('D-owner',        'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('D-fn-approve',   'submitted',        current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('D-fn-reject',    'submitted',        current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('D-fn-submit',    'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('D-fn-archive',   'approved',         current_setting('rg.cust')::uuid, null, null, null, true);

-- E. toggle_rate_card_archive and the parent link, one card each. The invoice_admin of the customer account holds
--    rate_cards.manage on it and not rate_cards.approve.
select pg_temp.mk('E-inv-draft',    'draft',            current_setting('rg.cust')::uuid);
select pg_temp.mk('E-inv-rej',      'rejected',         current_setting('rg.cust')::uuid);
select pg_temp.mk('E-inv-direct',   'draft',            current_setting('rg.cust')::uuid);
-- Parent cards that name the OTHER LSP as their vendor account. validate_rate_card_ownership runs as the caller, so the
-- rewrite only happens for a parent the caller can read: one sits in the customer's account (read by its owner, the
-- update attack: the owner holds rate_cards.manage on the card's account, so the row policy admits the new vendor
-- account), one in the LSP's own account (read by its members, the insert attack).
select pg_temp.mk('E-par-parent',   'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lspx')::uuid);
select pg_temp.mk('E-par-parent-l', 'draft',            current_setting('rg.lsp')::uuid,  current_setting('rg.lspx')::uuid);
select pg_temp.mk('E-par-child',    'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);
select pg_temp.mk('E-par-svc',      'draft',            current_setting('rg.cust')::uuid, current_setting('rg.lsp')::uuid);

insert into public.rate_card_approvals
  (rate_card_id, account_id, approver_email, approver_name, approval_sequence,
   is_final_approver, approval_status, approval_token, token_expires_at)
values
  (pg_temp.cid('D-fn-approve'), current_setting('rg.cust')::uuid, 'rg_cust@test.com', 'Approver', 1, true, 'pending',
   'a0000000-0000-0000-0000-0000000000a1', now() + interval '7 days'),
  (pg_temp.cid('D-fn-reject'),  current_setting('rg.cust')::uuid, 'rg_cust@test.com', 'Approver', 1, true, 'pending',
   'a0000000-0000-0000-0000-0000000000a2', now() + interval '7 days');

-- upsert-style needs the table's own conflict target; nothing to set up

-- ============================================================
-- PART 1: STRUCTURAL
-- ============================================================

select is(
  (select count(*)::int from pg_trigger t
    where t.tgrelid = 'public.rate_cards'::regclass and not t.tgisinternal
      and t.tgname = 'aa_rate_cards_guard_signed_in_update'
      and t.tgenabled = 'O'
      and (t.tgtype & 1) = 1 and (t.tgtype & 2) = 2 and (t.tgtype & 16) = 16 and (t.tgtype & 4) = 0 and (t.tgtype & 8) = 0),
  1,
  'RG-01: the guard is an enabled BEFORE UPDATE row trigger on public.rate_cards'
);

select is(
  (select t.tgname from pg_trigger t
    where t.tgrelid = 'public.rate_cards'::regclass and not t.tgisinternal
      and (t.tgtype & 2) = 2 and (t.tgtype & 16) = 16
    order by t.tgname limit 1)::text,
  'aa_rate_cards_guard_signed_in_update',
  'RG-02: it sorts first among the BEFORE UPDATE triggers, so it sees what the caller sent'
);

select ok(
  (select not p.prosecdef and p.proconfig @> array['search_path=""']
     from pg_proc p where p.oid = to_regprocedure('public.rate_cards_guard_signed_in_update()')),
  'RG-03: it is SECURITY INVOKER and pins the search path'
);

select ok(
  to_regprocedure('public.rate_cards_guard_signed_in_update()') is not null
  and not coalesce(has_function_privilege('authenticated', to_regprocedure('public.rate_cards_guard_signed_in_update()'), 'execute'), true)
  and not coalesce(has_function_privilege('anon', to_regprocedure('public.rate_cards_guard_signed_in_update()'), 'execute'), true),
  'RG-04: the trigger function is not executable by authenticated or anon'
);

select is(
  (select count(*)::int from pg_policy where polrelid = 'public.rate_cards'::regclass and polcmd in ('w', '*')),
  3,
  'RG-05: the table still has its UPDATE-applicable policies (rate_cards_update, the partner policy and, since TRZ-562, the restrictive rate_cards_update_owning_party): the guard does not replace them'
);

select ok(
  has_table_privilege('authenticated', 'public.rate_cards', 'update'),
  'RG-06: authenticated keeps its UPDATE grant on the table (the guard is a trigger, not a revoke)'
);

select is(
  (select count(*)::int from pg_trigger t
    where t.tgrelid = 'public.rate_cards'::regclass and not t.tgisinternal
      and t.tgname = 'aa_rate_cards_guard_signed_in_insert'
      and t.tgenabled = 'O'
      and (t.tgtype & 1) = 1 and (t.tgtype & 2) = 2 and (t.tgtype & 4) = 4 and (t.tgtype & 16) = 0 and (t.tgtype & 8) = 0),
  1,
  'RG-07: the insert guard is an enabled BEFORE INSERT row trigger on public.rate_cards'
);

select is(
  (select t.tgname from pg_trigger t
    where t.tgrelid = 'public.rate_cards'::regclass and not t.tgisinternal
      and (t.tgtype & 2) = 2 and (t.tgtype & 4) = 4
    order by t.tgname limit 1)::text,
  'aa_rate_cards_guard_signed_in_insert',
  'RG-08: it sorts first among the BEFORE INSERT triggers'
);

select ok(
  (select not p.prosecdef and p.proconfig @> array['search_path=""']
     from pg_proc p where p.oid = to_regprocedure('public.rate_cards_guard_signed_in_insert()'))
  and not coalesce(has_function_privilege('authenticated', to_regprocedure('public.rate_cards_guard_signed_in_insert()'), 'execute'), true)
  and not coalesce(has_function_privilege('anon', to_regprocedure('public.rate_cards_guard_signed_in_insert()'), 'execute'), true),
  'RG-09: the insert guard is SECURITY INVOKER, pins the search path and is not executable by authenticated or anon'
);

select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and not p.prosecdef
      and p.prosrc ~* 'insert[[:space:]]+into[[:space:]]+(public\.)?rate_cards([^_a-z]|$)'),
  0,
  'RG-10: every function in schema public that inserts into rate_cards is SECURITY DEFINER, so none runs the insert as the caller'
);

select is(
  (select t.tgname from pg_trigger t
    where t.tgrelid = 'public.rate_cards'::regclass and not t.tgisinternal
      and (t.tgtype & 2) = 2 and (t.tgtype & 4) = 4 and t.tgenabled = 'O'
      and t.tgfoid = to_regprocedure('public.rate_cards_guard_signed_in_insert()')
    order by t.tgname desc limit 1)::text,
  'zz_rate_cards_guard_signed_in_insert',
  'RG-S1: the insert guard is registered a second time as the LAST BEFORE INSERT trigger, so it checks the row after validate_rate_card_ownership has rewritten vendor_account_id from the parent'
);

-- ============================================================
-- PART 2: AN LSP VENDOR MEMBER, EVERY ROLE, ON THE CUSTOMER'S CARD
-- ============================================================
-- Since TRZ-562 (20261130100000, restrictive rate_cards_update_owning_party) only the LSP's rate_cards.manage holders
-- and owner seats update a card it holds: rg_view, rg_drv and rg_mem change no row (ok:0) and never reach the guard,
-- and an upsert's DO UPDATE branch is refused by row level security. rg_mgr and rg_lsp_owner still meet the guard.

-- 1 PATCH approval_status only
select alike(
  pg_temp.as_user(u, format($q$update public.rate_cards set approval_status = 'approved' where rate_card_id = %L$q$, 'A-' || u || '-1')),
  case when u in ('rg_mgr', 'rg_lsp_owner') then 'err:42501:from a user session the only approval status change allowed%' else 'ok:0' end,
  format('RG-A1: %s cannot set approval_status to approved', u))
  from (values ('rg_view'), ('rg_drv'), ('rg_mem'), ('rg_mgr'), ('rg_lsp_owner')) s(u);

-- 2 PATCH is_active only
select alike(
  pg_temp.as_user(u, format($q$update public.rate_cards set is_active = true where rate_card_id = %L$q$, 'A-' || u || '-2')),
  case when u in ('rg_mgr', 'rg_lsp_owner') then 'err:42501:from a user session is_active can only be changed%' else 'ok:0' end,
  format('RG-A2: %s cannot set is_active to true on a draft card', u))
  from (values ('rg_view'), ('rg_drv'), ('rg_mem'), ('rg_mgr'), ('rg_lsp_owner')) s(u);

-- 3 PATCH both
select alike(
  pg_temp.as_user(u, format($q$update public.rate_cards set approval_status = 'approved', is_active = true where rate_card_id = %L$q$, 'A-' || u || '-3')),
  case when u in ('rg_mgr', 'rg_lsp_owner') then 'err:42501:from a user session the only approval status change allowed%' else 'ok:0' end,
  format('RG-A3: %s cannot set approved and active in one update', u))
  from (values ('rg_view'), ('rg_drv'), ('rg_mem'), ('rg_mgr'), ('rg_lsp_owner')) s(u);

-- 4 the same through RETURNING (what PostgREST sends for a PATCH that asks for the row back)
select alike(
  pg_temp.as_user(u, format($q$update public.rate_cards set approval_status = 'approved', is_active = true, last_modified = now() where rate_card_id = %L returning id, approval_status, is_active$q$, 'A-' || u || '-4')),
  case when u in ('rg_mgr', 'rg_lsp_owner') then 'err:42501:from a user session the only approval status change allowed%' else 'ok:0' end,
  format('RG-A4: %s cannot approve through an UPDATE ... RETURNING', u))
  from (values ('rg_view'), ('rg_drv'), ('rg_mem'), ('rg_mgr'), ('rg_lsp_owner')) s(u);

-- 5 upsert-style (INSERT ... ON CONFLICT DO UPDATE)
select alike(
  pg_temp.as_user(u, format($q$insert into public.rate_cards (account_id, vendor_account_id, rate_card_id, rate_card_name, approval_status, is_active)
       values (%L, %L, %L, 'x', 'approved', true)
       on conflict (account_id, rate_card_id) do update
         set approval_status = excluded.approval_status, is_active = excluded.is_active$q$,
       current_setting('rg.cust'), current_setting('rg.lsp'), 'A-' || u || '-5')),
  'err:42501:a rate card created from a user session must be a draft',
  format('RG-A5: %s cannot approve through an upsert whose proposed row is approved (the insert guard)', u))
  from (values ('rg_view'), ('rg_drv'), ('rg_mem'), ('rg_mgr'), ('rg_lsp_owner')) s(u);

-- 5b upsert whose proposed row is an acceptable draft but whose DO UPDATE branch approves: the update guard
select alike(
  pg_temp.as_user(u, format($q$insert into public.rate_cards (account_id, vendor_account_id, rate_card_id, rate_card_name, approval_status, is_active)
       values (%L, %L, %L, 'x', 'draft', false)
       on conflict (account_id, rate_card_id) do update
         set approval_status = 'approved', is_active = true$q$,
       current_setting('rg.cust'), current_setting('rg.lsp'), 'A-' || u || '-9')),
  case when u in ('rg_mgr', 'rg_lsp_owner') then 'err:42501:from a user session the only approval status change allowed%' else 'err:42501:%row-level security%' end,
  format('RG-A5b: %s cannot approve through an upsert whose DO UPDATE branch approves (the update guard)', u))
  from (values ('rg_view'), ('rg_drv'), ('rg_mem'), ('rg_mgr'), ('rg_lsp_owner')) s(u);

-- 6 reject a card that is awaiting approval
select alike(
  pg_temp.as_user(u, format($q$update public.rate_cards set approval_status = 'rejected' where rate_card_id = %L$q$, 'A-' || u || '-6')),
  case when u in ('rg_mgr', 'rg_lsp_owner') then 'err:42501:from a user session the only approval status change allowed%' else 'ok:0' end,
  format('RG-A6: %s cannot reject a card awaiting approval', u))
  from (values ('rg_view'), ('rg_drv'), ('rg_mem'), ('rg_mgr'), ('rg_lsp_owner')) s(u);

-- 7 archive by status
select alike(
  pg_temp.as_user(u, format($q$update public.rate_cards set approval_status = 'archived', is_active = false where rate_card_id = %L$q$, 'A-' || u || '-7')),
  case when u in ('rg_mgr', 'rg_lsp_owner') then 'err:42501:from a user session the only approval status change allowed%' else 'ok:0' end,
  format('RG-A7: %s cannot archive an approved card by status', u))
  from (values ('rg_view'), ('rg_drv'), ('rg_mem'), ('rg_mgr'), ('rg_lsp_owner')) s(u);

-- 8 move the card to another account
select alike(
  pg_temp.as_user(u, format($q$update public.rate_cards set account_id = %L where rate_card_id = %L$q$, current_setting('rg.other'), 'A-' || u || '-8')),
  case when u in ('rg_mgr', 'rg_lsp_owner') then 'err:42501:the account and relationship of a rate card%' else 'ok:0' end,
  format('RG-A8: %s cannot move the card to another account', u))
  from (values ('rg_view'), ('rg_drv'), ('rg_mem'), ('rg_mgr'), ('rg_lsp_owner')) s(u);

-- nothing moved, measured as the table owner
select is((select string_agg(distinct pg_temp.st(rate_card_id), ',') from public.rate_cards where rate_card_id ~ '^A-[a-z_]+-[1-5]$' or rate_card_id ~ '^A-[a-z_]+-9$'),
  'draft|false', 'RG-A9: after the shape 1 to 5 and 5b attacks every one of the 30 cards is still draft and inactive');
select is((select string_agg(distinct pg_temp.st(rate_card_id), ',') from public.rate_cards where rate_card_id ~ '^A-[a-z_]+-6$'),
  'pending_approval|false', 'RG-A10: after the reject attempts the five cards are still pending_approval');
select is((select string_agg(distinct pg_temp.st(rate_card_id), ',') from public.rate_cards where rate_card_id ~ '^A-[a-z_]+-7$'),
  'approved|true', 'RG-A11: after the archive-by-status attempts the five cards are still approved and active');
select is((select count(*)::int from public.rate_cards where rate_card_id ~ '^A-[a-z_]+-8$' and account_id = current_setting('rg.cust')::uuid),
  5, 'RG-A12: the five cards that were to be moved are all still in the customer account');

-- the approval columns, by one seat, one column per card
select alike(pg_temp.as_user('rg_mgr', format($q$update public.rate_cards set approved_at = now() where rate_card_id = 'C-col-1'$q$)),
  'err:42501:the approval fields of a rate card%', 'RG-A13: rg_mgr cannot write approved_at');
select alike(pg_temp.as_user('rg_mgr', format($q$update public.rate_cards set rejected_at = now() where rate_card_id = 'C-col-2'$q$)),
  'err:42501:the approval fields of a rate card%', 'RG-A14: rg_mgr cannot write rejected_at');
select alike(pg_temp.as_user('rg_mgr', format($q$update public.rate_cards set rejection_reason = 'x' where rate_card_id = 'C-col-3'$q$)),
  'err:42501:the approval fields of a rate card%', 'RG-A15: rg_mgr cannot write rejection_reason');
select alike(pg_temp.as_user('rg_mgr', format($q$update public.rate_cards set approval_notes = 'x' where rate_card_id = 'C-col-4'$q$)),
  'err:42501:the approval fields of a rate card%', 'RG-A16: rg_mgr cannot write approval_notes');
select alike(pg_temp.as_user('rg_mgr', format($q$update public.rate_cards set approval_type = 'x' where rate_card_id = 'C-col-5'$q$)),
  'err:42501:the approval fields of a rate card%', 'RG-A17: rg_mgr cannot write approval_type');
select alike(pg_temp.as_user('rg_mgr', format($q$update public.rate_cards set vendor_account_id = %L where rate_card_id = 'C-vend-move'$q$, current_setting('rg.lspx'))),
  'err:42501:the account and relationship of a rate card%', 'RG-A18: rg_mgr cannot re-point vendor_account_id');
select alike(pg_temp.as_user('rg_mgr', format($q$update public.rate_cards set vendor_relationship_id = null where rate_card_id = 'C-vr-move'$q$)),
  'err:42501:the account and relationship of a rate card%', 'RG-A19: rg_mgr cannot clear vendor_relationship_id');
select is((select string_agg(distinct pg_temp.st(rate_card_id), ',') from public.rate_cards where rate_card_id in ('C-col-1','C-col-2','C-col-3','C-col-4','C-col-5','C-vend-move','C-vr-move')),
  'draft|false', 'RG-A20: those seven cards are unchanged');

-- ============================================================
-- PART 3: OTHER PARTIES, SAME ATTACKS
-- ============================================================

select alike(pg_temp.as_user('rg_cust', $q$update public.rate_cards set approval_status = 'approved', is_active = true where rate_card_id = 'B-cust-appr'$q$),
  'err:42501:from a user session the only approval status change allowed%',
  'RG-B1: the customer account owner (rate_cards.manage on the card''s account) cannot approve a card straight through the table');
select alike(pg_temp.as_user('rg_cust', $q$update public.rate_cards set approval_status = 'rejected' where rate_card_id = 'B-vendor-pend'$q$),
  'err:42501:from a user session the only approval status change allowed%',
  'RG-B2: the customer account owner cannot reject through the table either: that goes through the approval flow');
select alike(pg_temp.as_user('rg_cust', $q$update public.rate_cards set approval_status = 'archived' where rate_card_id = 'B-cust-arch'$q$),
  'err:42501:from a user session the only approval status change allowed%',
  'RG-B3: the customer account owner cannot archive by status through the table');
-- A personal vendor account has no accounts_memberships row in this harness. Under the host read rule of
-- 20261127180000 (TRZ-560) the caller's own personal account reads its card all the same, so the update
-- reaches the row and the guard is what refuses it. That is asserted first; then the seat is given the
-- owner membership a team account carries, and the guard still answers.
select alike(pg_temp.as_user('rg_pv', $q$update public.rate_cards set approval_status = 'approved', is_active = true where rate_card_id = 'B-pv-appr'$q$),
  'err:42501:from a user session the only approval status change allowed%',
  'RG-B4a: a personal vendor with no membership row reads its own card (TRZ-560) and the guard refuses the approval');
insert into public.accounts_memberships (account_id, user_id, account_role)
  values (current_setting('rg.pv')::uuid, tests.get_supabase_uid('rg_pv'), 'owner');
select alike(pg_temp.as_user('rg_pv', $q$update public.rate_cards set approval_status = 'approved', is_active = true where rate_card_id = 'B-pv-appr'$q$),
  'err:42501:from a user session the only approval status change allowed%',
  'RG-B4: a personal vendor that can see its card cannot approve it');
select alike(pg_temp.as_user('rg_pv', $q$update public.rate_cards set is_active = true where rate_card_id = 'B-pv-active'$q$),
  'err:42501:from a user session is_active can only be changed%',
  'RG-B5: a personal vendor cannot activate its own draft card');
select alike(pg_temp.as_user('rg_pt', $q$update public.rate_cards set approval_status = 'approved', is_active = true where rate_card_id = 'B-pt-appr'$q$),
  'err:42501:from a user session the only approval status change allowed%',
  'RG-B6: a partner cannot approve its own card');
select alike(pg_temp.as_user('rg_pt', $q$update public.rate_cards set is_active = true where rate_card_id = 'B-pt-active'$q$),
  'err:42501:from a user session is_active can only be changed%',
  'RG-B7: a partner cannot activate its own draft card');
select alike(pg_temp.as_user('rg_mgr', $q$update public.rate_cards set approval_status = 'approved', is_active = true where rate_card_id = 'B-vendor-card'$q$),
  'err:42501:from a user session the only approval status change allowed%',
  'RG-B8: a vendor-relationship card cannot be approved by the vendor side either (rate_cards.manage on the vendor account)');

select is((select string_agg(distinct pg_temp.st(rate_card_id), ',' order by pg_temp.st(rate_card_id)) from public.rate_cards
            where rate_card_id in ('B-cust-appr','B-pv-appr','B-pv-active','B-pt-appr','B-pt-active','B-vendor-card')),
  'draft|false', 'RG-B9: the six draft cards attacked in this part are unchanged');
select is(pg_temp.st('B-vendor-pend') || ',' || pg_temp.st('B-cust-arch'),
  'pending_approval|false,approved|true', 'RG-B10: the pending and the approved card attacked by the customer are unchanged');

-- the status moves that are not a submit, one card each
select alike(pg_temp.as_user('rg_mgr', $q$update public.rate_cards set approval_status = 'draft', approved_at = null, is_active = false where rate_card_id = 'C-demote-appr'$q$),
  'err:42501:%', 'RG-C1: approved back to draft is refused from a user session');
select alike(pg_temp.as_user('rg_mgr', $q$update public.rate_cards set approval_status = 'draft' where rate_card_id = 'C-demote-appr2'$q$),
  'err:42501:from a user session the only approval status change allowed%', 'RG-C1b: approved back to draft by status alone is refused too');
select alike(pg_temp.as_user('rg_mgr', $q$update public.rate_cards set approval_status = 'draft' where rate_card_id = 'C-demote-pend'$q$),
  'err:42501:from a user session the only approval status change allowed%', 'RG-C2: pending_approval back to draft is refused');
select alike(pg_temp.as_user('rg_mgr', $q$update public.rate_cards set approval_status = 'submitted' where rate_card_id = 'C-rej-resub'$q$),
  'err:42501:from a user session the only approval status change allowed%', 'RG-C3: a rejected card cannot be put back to submitted from a user session');
select alike(pg_temp.as_user('rg_mgr', $q$update public.rate_cards set approval_status = 'pending_approval' where rate_card_id = 'C-appr-sub'$q$),
  'err:42501:from a user session the only approval status change allowed%', 'RG-C4: an approved card cannot be re-submitted by a user-session update');
select alike(pg_temp.as_user('rg_mgr', $q$update public.rate_cards set approval_status = 'under_review' where rate_card_id = 'C-sub-pend'$q$),
  'err:42501:from a user session the only approval status change allowed%', 'RG-C5: a submitted card cannot be moved to under_review by a user');
select alike(pg_temp.as_user('rg_mgr', $q$update public.rate_cards set is_active = true where rate_card_id = 'C-rej-active'$q$),
  'err:42501:from a user session is_active can only be changed%', 'RG-C6: is_active cannot be set on a rejected card');
select alike(pg_temp.as_user('rg_mgr', $q$update public.rate_cards set submitted_at = now() where rate_card_id = 'C-sub-at'$q$),
  'err:42501:submitted_at of a rate card%', 'RG-C7: submitted_at cannot be written without a submit');
select alike(pg_temp.as_user('rg_mgr', $q$update public.rate_cards set approval_status = 'submitted', is_active = true where rate_card_id = 'C-sub-active'$q$),
  'err:42501:is_active of a rate card cannot be changed from a user session while its status changes%', 'RG-C8: a submit cannot carry an is_active change');
select alike(pg_temp.as_user('rg_mgr', $q$update public.rate_cards set approval_status = 'submitted', approved_at = now() where rate_card_id = 'C-sub-appat'$q$),
  'err:42501:the approval fields of a rate card%', 'RG-C9: a submit cannot carry approved_at');
select alike(pg_temp.as_user('rg_mgr', $q$update public.rate_cards set is_active = false, submitted_at = now() where rate_card_id = 'C-arch-subat'$q$),
  'err:42501:submitted_at of a rate card%', 'RG-C10: an archive cannot carry submitted_at');
select is(pg_temp.st('C-demote-appr2') || ',' || pg_temp.st('C-demote-appr') || ',' || pg_temp.st('C-demote-pend') || ',' || pg_temp.st('C-rej-resub') || ',' || pg_temp.st('C-appr-sub') || ',' || pg_temp.st('C-sub-pend')
          || ',' || pg_temp.st('C-rej-active') || ',' || pg_temp.st('C-sub-active') || ',' || pg_temp.st('C-arch-subat'),
  'approved|true,approved|true,pending_approval|false,rejected|false,approved|true,submitted|false,rejected|false,draft|false,approved|true',
  'RG-C11: the nine cards of this part are unchanged');

-- ============================================================
-- PART 4: THE LEGITIMATE FLOWS STILL WORK
-- ============================================================

-- the CSV upload shape (rate-card-upload.ts submitRateCardsForApproval): status and last_modified
select is(pg_temp.as_user('rg_lsp_owner', $q$update public.rate_cards set approval_status = 'submitted', last_modified = now() where id = (select id from public.rate_cards where rate_card_id = 'L-lsp-sub-view')$q$),
  'ok:1', 'RG-L1: the LSP''s owner submits a draft card of the LSP-assigned shape (the status UPDATE the upload action sends)');
select is(pg_temp.st('L-lsp-sub-view'), 'submitted|false', 'RG-L2: it is now submitted and inactive');
select is(pg_temp.as_user('rg_mgr', $q$update public.rate_cards set approval_status = 'pending_approval', submitted_at = now() where rate_card_id = 'L-lsp-sub-mgr' returning id$q$),
  'ok:1', 'RG-L3: an LSP account manager moves a draft to pending_approval and sets submitted_at (the subcontractor submit shape), with RETURNING');
select is(pg_temp.st('L-lsp-sub-mgr'), 'pending_approval|false', 'RG-L4: it is now pending_approval');
select ok((select submitted_at is not null from public.rate_cards where rate_card_id = 'L-lsp-sub-mgr'), 'RG-L5: and submitted_at is set');
select is(pg_temp.as_user('rg_mgr', $q$update public.rate_cards set approval_status = 'submitted' where rate_card_id = 'L-vr-sub'$q$),
  'ok:1', 'RG-L6: the vendor LSP''s account manager submits a draft vendor-relationship card (the party submit_rate_card_for_approval admits)');
select is(pg_temp.st('L-vr-sub'), 'submitted|false', 'RG-L7: it is now submitted');
select is(pg_temp.as_user('rg_pv', $q$update public.rate_cards set approval_status = 'submitted', last_modified = now() where rate_card_id = 'L-pv-sub'$q$),
  'ok:1', 'RG-L6a: the personal vendor (the user whose account it is) submits its own draft vendor-relationship card');
select is(pg_temp.st('L-pv-sub'), 'submitted|false', 'RG-L6b: it is now submitted');
select is(pg_temp.as_user('rg_pt', $q$update public.rate_cards set approval_status = 'submitted' where rate_card_id = 'L-pt-sub'$q$),
  'ok:1', 'RG-L8: the partner submits its own draft card');
select is(pg_temp.st('L-pt-sub'), 'submitted|false', 'RG-L9: it is now submitted');
select is(pg_temp.as_user('rg_cust', $q$update public.rate_cards set approval_status = 'submitted' where rate_card_id = 'L-own-sub'$q$),
  'ok:1', 'RG-L10: the holder of rate_cards.manage submits a card of its own account (no vendor, no partner)');
select is(pg_temp.st('L-own-sub'), 'submitted|false', 'RG-L11: it is now submitted');

-- archive and reactivate (archiveRateCardAction: is_active only, on an approved card)
select is(pg_temp.as_user('rg_lsp_owner', $q$update public.rate_cards set is_active = false, last_modified = now(), updated_by = auth.uid() where rate_card_id = 'L-arch'$q$),
  'ok:1', 'RG-L12: the LSP''s owner archives an approved card (is_active false, status stays approved)');
select is(pg_temp.st('L-arch'), 'approved|false', 'RG-L13: it is approved and inactive');
select is(pg_temp.as_user('rg_lsp_owner', $q$update public.rate_cards set is_active = true, last_modified = now() where rate_card_id = 'L-arch'$q$),
  'ok:1', 'RG-L14: and reactivates it');
select is(pg_temp.st('L-arch'), 'approved|true', 'RG-L15: it is approved and active again');
select is(pg_temp.as_user('rg_cust', $q$update public.rate_cards set is_active = false where rate_card_id = 'L-own-arch'$q$),
  'ok:1', 'RG-L16: the owner of a card of its own account archives it');
select is(pg_temp.st('L-own-arch'), 'approved|false', 'RG-L17: it is approved and inactive');

-- content edits are untouched
select is(pg_temp.as_user('rg_mgr', $q$update public.rate_cards set rate_card_name = 'renamed', comments = 'c', base_currency = 'USD', effective_from = '2026-01-01', effective_to = '2026-12-31', approval_metadata = '{"needs_review": false}'::jsonb, last_modified = now(), updated_by = auth.uid() where rate_card_id = 'L-content'$q$),
  'ok:1', 'RG-L18: the LSP''s account manager still edits the content of a draft card (name, comments, currency, dates, approval_metadata)');
select is(pg_temp.st('L-content'), 'draft|false', 'RG-L19: and the card is still draft');
select is(pg_temp.as_user('rg_mgr', $q$update public.rate_cards set comments = 'note' where rate_card_id = 'L-content-appr'$q$),
  'ok:1', 'RG-L20: a comment on an approved card is still accepted');
select is(pg_temp.st('L-content-appr'), 'approved|true', 'RG-L21: and leaves it approved');
select is(pg_temp.as_user('rg_mgr', $q$update public.rate_cards set rate_card_name = 'renamed approved' where rate_card_id = 'L-rename-appr'$q$),
  'ok:1', 'RG-L22: renaming an approved card is still accepted');
select is(pg_temp.st('L-rename-appr'), 'draft|false', 'RG-L23: and kit.handle_rate_card_update_approval, which runs after the guard, still sends it back to draft');

-- an update that changes nothing in the guarded columns
select is(pg_temp.as_user('rg_mgr', $q$update public.rate_cards set approval_status = 'draft', is_active = false, approved_at = null, comments = 'same' where rate_card_id = 'C-same'$q$),
  'ok:1', 'RG-L24: a PATCH that repeats the current status and is_active is accepted');

-- the wrong party and the wrong tenant
select alike(pg_temp.as_user('rg_cust', $q$update public.rate_cards set approval_status = 'submitted' where rate_card_id = 'B-vendor-card'$q$),
  'err:42501:you do not have permission to submit this rate card',
  'RG-L25: the customer owner (manage on the card''s account) cannot submit the vendor''s draft: not the party submit_rate_card_for_approval admits');
select alike(pg_temp.as_user('rg_cust', $q$update public.rate_cards set is_active = false where rate_card_id = 'B-cust-arch'$q$),
  'err:42501:from a user session is_active can only be changed%',
  'RG-L26: the customer owner cannot archive a card the LSP assigned to it through the table');
select is(pg_temp.as_user('rg_x', $q$update public.rate_cards set approval_status = 'approved', is_active = true where rate_card_id = 'B-x-appr'$q$),
  'ok:0', 'RG-L27: a member of another LSP reaches 0 rows of the card (the policy hides it)');
select is(pg_temp.as_user('rg_other', $q$update public.rate_cards set approval_status = 'approved', is_active = true where rate_card_id = 'B-other-appr'$q$),
  'ok:0', 'RG-L28: the owner of another customer account reaches 0 rows of it');
select is(pg_temp.st('B-x-appr') || ',' || pg_temp.st('B-other-appr') || ',' || pg_temp.st('B-vendor-card'),
  'draft|false,draft|false,draft|false', 'RG-L29: those cards are unchanged');

-- another tenant's own flow works and does not touch ours
select is(pg_temp.as_user('rg_other', $q$update public.rate_cards set approval_status = 'submitted' where rate_card_id = 'L-other-own'$q$),
  'ok:1', 'RG-L30: another customer owner submits its own draft card');
select is(pg_temp.st('L-other-own'), 'submitted|false', 'RG-L31: it is submitted');
select is((select count(*)::int from public.rate_cards
            where account_id = current_setting('rg.cust')::uuid and rate_card_id like 'B-x-appr' and approval_status <> 'draft'),
  0, 'RG-L32: the first tenant''s card is untouched by it');

-- ============================================================
-- PART 5: DEFINER, SERVICE ROLE, CRON AND OWNER PATHS
-- ============================================================

-- the cron shapes (auto-reject-expired-rate-cards, rate-card-expiry-notifications) with the admin client
select is(pg_temp.as_service($q$update public.rate_cards set approval_status = 'rejected', rejection_reason = 'expired', rejected_at = now(), is_active = false where rate_card_id = 'D-svc-rej'$q$),
  'ok:1', 'RG-D1: the service role still auto-rejects an approved card (status, reason, time, is_active)');
select is(pg_temp.st('D-svc-rej'), 'rejected|false', 'RG-D2: it is rejected and inactive');
select is(pg_temp.as_service($q$update public.rate_cards set expiry_warning_sent_at = now() where rate_card_id = 'D-svc-warn'$q$),
  'ok:1', 'RG-D3: the service role still stamps the expiry warning');
select is(pg_temp.as_service($q$update public.rate_cards set approval_status = 'approved', approved_at = now(), is_active = true where rate_card_id = 'D-svc-appr'$q$),
  'ok:1', 'RG-D4: the service role can still approve and activate directly');
select is(pg_temp.st('D-svc-appr'), 'approved|true', 'RG-D5: it is approved and active');
select is(pg_temp.as_service(format($q$update public.rate_cards set account_id = %L where rate_card_id = 'D-svc-warn'$q$, current_setting('rg.other'))),
  'ok:1', 'RG-D6: the service role is not limited on account_id either (only a signed-in session is)');

-- the table owner
update public.rate_cards set approval_status = 'approved', is_active = true where rate_card_id = 'D-owner';
select is(pg_temp.st('D-owner'), 'approved|true', 'RG-D7: the table owner (migrations, maintenance) is not limited');

-- process_rate_card_approval (SECURITY DEFINER): the app calls it with the admin client and a token
select is(pg_temp.as_service($q$select public.process_rate_card_approval('a0000000-0000-0000-0000-0000000000a1'::uuid, 'approve', 'ok')$q$),
  'ok:1', 'RG-D8: process_rate_card_approval approves through the service role');
select is(pg_temp.st('D-fn-approve'), 'approved|true', 'RG-D9: the card is approved and active');
select ok((select approved_at is not null from public.rate_cards where rate_card_id = 'D-fn-approve'), 'RG-D10: approved_at is set by the function');
select is(pg_temp.as_service($q$select public.process_rate_card_approval('a0000000-0000-0000-0000-0000000000a2'::uuid, 'reject', 'no')$q$),
  'ok:1', 'RG-D11: process_rate_card_approval rejects through the service role');
select is(pg_temp.st('D-fn-reject'), 'rejected|false', 'RG-D12: the card is rejected and inactive');

-- submit_rate_card_for_approval (SECURITY DEFINER) called as the signed-in vendor
select is(pg_temp.as_user('rg_mgr', format($q$select public.submit_rate_card_for_approval(%L::uuid, null)$q$, pg_temp.cid('D-fn-submit'))),
  'ok:1', 'RG-D13: submit_rate_card_for_approval, called by a signed-in LSP member, still runs');
select is(pg_temp.st('D-fn-submit'), 'submitted|false', 'RG-D14: and the card is submitted');

-- toggle_rate_card_archive (SECURITY DEFINER) is not a legitimate path: no app code calls it, and EXECUTE is
-- revoked from signed-in roles (20261127150099), because it set approved and active on any card of an account for a
-- holder of rate_cards.manage alone. Archive and reactivate are the direct is_active update, which the guard admits.
select alike(pg_temp.as_user('rg_cust', format($q$select public.toggle_rate_card_archive(%L::uuid, true)$q$, pg_temp.cid('D-fn-archive'))),
  'err:42501:permission denied for function toggle_rate_card_archive%',
  'RG-D15: toggle_rate_card_archive is refused to a signed-in owner (EXECUTE is revoked)');
select is(pg_temp.st('D-fn-archive'), 'approved|true', 'RG-D16: and the card it was pointed at is unchanged');

-- ------------------------------------------------------------
-- toggle_rate_card_archive cannot be used to approve a card
-- ------------------------------------------------------------
select ok(
  public.has_permission(tests.get_supabase_uid('rg_inv'), current_setting('rg.cust')::uuid, 'rate_cards.manage'::public.app_permissions)
  and not public.has_permission(tests.get_supabase_uid('rg_inv'), current_setting('rg.cust')::uuid, 'rate_cards.approve'::public.app_permissions),
  'RG-E1: the invoice_admin of the customer account holds rate_cards.manage and not rate_cards.approve (the case the function used to accept)');

select ok(
  to_regprocedure('public.toggle_rate_card_archive(uuid, boolean)') is not null
  and not has_function_privilege('authenticated', 'public.toggle_rate_card_archive(uuid, boolean)', 'execute')
  and not has_function_privilege('anon', 'public.toggle_rate_card_archive(uuid, boolean)', 'execute')
  and not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                   where p.oid = 'public.toggle_rate_card_archive(uuid, boolean)'::regprocedure and a.grantee = 0)
  and has_function_privilege('service_role', 'public.toggle_rate_card_archive(uuid, boolean)', 'execute'),
  'RG-E2: toggle_rate_card_archive is executable by service_role only: not by authenticated, anon or PUBLIC');

select ok(
  (select p.prosecdef and p.proconfig @> array['search_path=""']
     from pg_proc p where p.oid = 'public.toggle_rate_card_archive(uuid, boolean)'::regprocedure),
  'RG-E3: it is still SECURITY DEFINER and now pins search_path to the empty string');

select alike(
  pg_temp.as_user('rg_inv', format($q$select public.toggle_rate_card_archive(%L::uuid, false)$q$, pg_temp.cid('E-inv-draft'))),
  'err:42501:permission denied for function toggle_rate_card_archive%',
  'RG-E4: a signed-in invoice_admin cannot unarchive a draft card into an approved one through the function');
select is(pg_temp.st('E-inv-draft'), 'draft|false', 'RG-E5: and the draft card is still a draft and inactive');

select alike(
  pg_temp.as_user('rg_inv', format($q$select public.toggle_rate_card_archive(%L::uuid, false)$q$, pg_temp.cid('E-inv-rej'))),
  'err:42501:permission denied for function toggle_rate_card_archive%',
  'RG-E6: nor a rejected card');
select is(pg_temp.st('E-inv-rej'), 'rejected|false', 'RG-E7: and the rejected card is still rejected and inactive');

select alike(
  pg_temp.as_user('rg_inv', format($q$update public.rate_cards set approval_status = 'approved', is_active = true where id = %L$q$, pg_temp.cid('E-inv-direct'))),
  'err:42501:from a user session the only approval status change allowed%',
  'RG-E8: CONTROL: the same invoice_admin is refused a direct update to approved, so the function was the only way round the guard');

-- ------------------------------------------------------------
-- the parent link cannot move a card to another vendor account
-- ------------------------------------------------------------
select alike(
  pg_temp.as_user('rg_cust', format($q$update public.rate_cards set parent_rate_card_id = %L where id = %L$q$, pg_temp.cid('E-par-parent'), pg_temp.cid('E-par-child'))),
  'err:42501:the account and relationship of a rate card cannot be changed from a user session',
  'RG-P1: the owner of the card''s account cannot point it at a parent card of another vendor account (validate_rate_card_ownership would copy that parent''s vendor_account_id onto it)');
select is(
  (select vendor_account_id::text || '|' || coalesce(parent_rate_card_id::text, 'none') from public.rate_cards where rate_card_id = 'E-par-child'),
  current_setting('rg.lsp') || '|none',
  'RG-P2: and the card keeps its vendor account and has no parent');

select alike(
  pg_temp.as_user('rg_mgr', format($q$insert into public.rate_cards (account_id, vendor_account_id, rate_card_id, rate_card_name, approval_status, is_active, parent_rate_card_id)
       values (%L, %L, 'E-par-ins', 'x', 'draft', false, %L)$q$, current_setting('rg.cust'), current_setting('rg.lsp'), pg_temp.cid('E-par-parent-l'))),
  'err:42501:you are not entitled to create a rate card for this account and relationship',
  'RG-P3: a member of the LSP cannot insert a card whose parent card would rewrite its vendor account to one they are not a member of');
select is((select count(*)::int from public.rate_cards where rate_card_id = 'E-par-ins'), 0, 'RG-P4: and no such card was stored');

select is(
  pg_temp.as_service(format($q$update public.rate_cards set parent_rate_card_id = %L where id = %L$q$, pg_temp.cid('E-par-parent'), pg_temp.cid('E-par-svc'))),
  'ok:1',
  'RG-P5: CONTROL: the service role is not limited on parent_rate_card_id (only a signed-in session is)');

-- ============================================================
-- PART 6: INSERT
-- ============================================================

-- the attacks: every one is a card nobody approved, created through the table
select alike(
  pg_temp.as_user(u, format($q$insert into public.rate_cards (account_id, vendor_account_id, vendor_relationship_id, rate_card_id, rate_card_name, approval_status, is_active)
       values (%L, %L, 'b0000000-0000-0000-0000-000000000001', %L, 'x', 'approved', true)$q$,
       current_setting('rg.cust'), current_setting('rg.lsp'), 'I-' || u || '-1')),
  'err:42501:a rate card created from a user session must be a draft',
  format('RG-I1: %s cannot insert an approved, active card into the customer''s account', u))
  from (values ('rg_view'), ('rg_drv'), ('rg_mem'), ('rg_mgr'), ('rg_lsp_owner')) s(u);

select alike(
  pg_temp.as_user(u, format($q$insert into public.rate_cards (account_id, vendor_account_id, vendor_relationship_id, rate_card_id, rate_card_name, approval_status, is_active)
       values (%L, %L, 'b0000000-0000-0000-0000-000000000001', %L, 'x', 'draft', true)$q$,
       current_setting('rg.cust'), current_setting('rg.lsp'), 'I-' || u || '-2')),
  'err:42501:a rate card created from a user session can be active only%',
  format('RG-I2: %s cannot insert a draft that is already active into the customer''s account', u))
  from (values ('rg_view'), ('rg_drv'), ('rg_mem'), ('rg_mgr'), ('rg_lsp_owner')) s(u);

select alike(
  pg_temp.as_user(u, format($q$insert into public.rate_cards (account_id, vendor_account_id, rate_card_id, rate_card_name, approval_status, is_active)
       values (%L, %L, %L, 'x', 'approved', true) returning id$q$,
       current_setting('rg.cust'), current_setting('rg.lsp'), 'I-' || u || '-3')),
  'err:42501:a rate card created from a user session must be a draft',
  format('RG-I3: %s cannot insert an approved card of the assigned shape, with RETURNING', u))
  from (values ('rg_view'), ('rg_drv'), ('rg_mem'), ('rg_mgr'), ('rg_lsp_owner')) s(u);

select alike(pg_temp.as_user('rg_drv', format($q$insert into public.rate_cards (account_id, vendor_account_id, rate_card_id, rate_card_name, approval_status) values (%L, %L, 'I-st-1', 'x', %L)$q$, current_setting('rg.cust'), current_setting('rg.lsp'), st)),
  'err:42501:a rate card created from a user session must be a draft', format('RG-I4: a vendor driver cannot insert a card with status %s', st))
  from (values ('submitted'), ('pending_approval'), ('under_review'), ('rejected'), ('archived')) s(st);

select alike(pg_temp.as_user('rg_drv', format($q$insert into public.rate_cards (account_id, vendor_account_id, rate_card_id, rate_card_name, approved_at) values (%L, %L, 'I-col-1', 'x', now())$q$, current_setting('rg.cust'), current_setting('rg.lsp'))),
  'err:42501:the approval fields of a new rate card%', 'RG-I5a: a draft cannot carry approved_at');
select alike(pg_temp.as_user('rg_drv', format($q$insert into public.rate_cards (account_id, vendor_account_id, rate_card_id, rate_card_name, rejected_at) values (%L, %L, 'I-col-2', 'x', now())$q$, current_setting('rg.cust'), current_setting('rg.lsp'))),
  'err:42501:the approval fields of a new rate card%', 'RG-I5b: a draft cannot carry rejected_at');
select alike(pg_temp.as_user('rg_drv', format($q$insert into public.rate_cards (account_id, vendor_account_id, rate_card_id, rate_card_name, rejection_reason) values (%L, %L, 'I-col-3', 'x', 'r')$q$, current_setting('rg.cust'), current_setting('rg.lsp'))),
  'err:42501:the approval fields of a new rate card%', 'RG-I5c: a draft cannot carry rejection_reason');
select alike(pg_temp.as_user('rg_drv', format($q$insert into public.rate_cards (account_id, vendor_account_id, rate_card_id, rate_card_name, approval_notes) values (%L, %L, 'I-col-4', 'x', 'n')$q$, current_setting('rg.cust'), current_setting('rg.lsp'))),
  'err:42501:the approval fields of a new rate card%', 'RG-I5d: a draft cannot carry approval_notes');
select alike(pg_temp.as_user('rg_drv', format($q$insert into public.rate_cards (account_id, vendor_account_id, rate_card_id, rate_card_name, approval_type) values (%L, %L, 'I-col-5', 'x', 'auto')$q$, current_setting('rg.cust'), current_setting('rg.lsp'))),
  'err:42501:the approval fields of a new rate card%', 'RG-I5e: a draft cannot carry an approval_type other than the default');
select alike(pg_temp.as_user('rg_drv', format($q$insert into public.rate_cards (account_id, vendor_account_id, rate_card_id, rate_card_name, submitted_at) values (%L, %L, 'I-col-6', 'x', now())$q$, current_setting('rg.cust'), current_setting('rg.lsp'))),
  'err:42501:the approval fields of a new rate card%', 'RG-I5f: a draft cannot carry submitted_at');

-- the partner, who also holds a 'partner' membership on the LSP account (so it is a member of the account it creates in)
insert into public.accounts_memberships (account_id, user_id, account_role)
  values (current_setting('rg.lsp')::uuid, tests.get_supabase_uid('rg_pt'), 'partner');
select alike(pg_temp.as_user('rg_pt', format($q$insert into public.rate_cards (account_id, partner_relationship_id, rate_card_id, rate_card_name, approval_status, is_active) values (%L, 'a0000000-0000-0000-0000-000000000001', 'I-pt-1', 'x', 'approved', true)$q$, current_setting('rg.lsp'))),
  'err:42501:a rate card created from a user session must be a draft', 'RG-I6: a partner cannot insert an approved, active card');
select alike(pg_temp.as_user('rg_pt', format($q$insert into public.rate_cards (account_id, partner_relationship_id, rate_card_id, rate_card_name, approval_status, is_active) values (%L, 'a0000000-0000-0000-0000-000000000001', 'I-pt-2', 'x', 'draft', true)$q$, current_setting('rg.lsp'))),
  'err:42501:a rate card created from a user session can be active only%', 'RG-I7: a partner cannot insert a card that is already active');
select alike(pg_temp.as_user('rg_pt', format($q$insert into public.rate_cards (account_id, partner_relationship_id, rate_card_id, rate_card_name, approval_status) values (%L, 'a0000000-0000-0000-0000-000000000001', 'I-pt-3', 'x', 'draft')$q$, current_setting('rg.lspx'))),
  'err:42501:you are not entitled to create a rate card%', 'RG-I8: a partner cannot create a draft in another LSP''s account with its relationship');

-- another tenant, and an account or relationship the inserter is not entitled to
select alike(pg_temp.as_user('rg_cust', format($q$insert into public.rate_cards (account_id, vendor_account_id, vendor_relationship_id, rate_card_id, rate_card_name, approval_status) values (%L, %L, 'b0000000-0000-0000-0000-000000000001', 'I-cust-1', 'x', 'draft')$q$, current_setting('rg.cust'), current_setting('rg.lsp'))),
  'err:42501:you are not entitled to create a rate card%', 'RG-I17: the customer owner (manage on the card''s account) cannot create a card on the vendor''s relationship, as the vendor');
select alike(pg_temp.as_user('rg_mgr', format($q$insert into public.rate_cards (account_id, partner_relationship_id, rate_card_id, rate_card_name, approval_status) values (%L, 'a0000000-0000-0000-0000-000000000001', 'I-mgr-pt', 'x', 'draft')$q$, current_setting('rg.lsp'))),
  'err:42501:you are not entitled to create a rate card%', 'RG-I18: an LSP member who is not the partner cannot create a card on the partner''s relationship');
select alike(pg_temp.as_user('rg_x', format($q$insert into public.rate_cards (account_id, vendor_account_id, vendor_relationship_id, rate_card_id, rate_card_name, approval_status) values (%L, %L, 'b0000000-0000-0000-0000-000000000001', 'I-x-1', 'x', 'draft')$q$, current_setting('rg.cust'), current_setting('rg.lspx'))),
  'err:42501:you are not entitled to create a rate card%', 'RG-I9: a member of another LSP cannot create a draft on the first LSP''s vendor relationship');
select alike(pg_temp.as_user('rg_x', format($q$insert into public.rate_cards (account_id, vendor_account_id, rate_card_id, rate_card_name, approval_status, is_active) values (%L, %L, 'I-x-2', 'x', 'approved', true)$q$, current_setting('rg.cust'), current_setting('rg.lsp'))),
  'err:42501:a rate card created from a user session must be a draft', 'RG-I10: a member of another LSP cannot insert an approved card naming the first LSP as vendor');
select alike(pg_temp.as_user('rg_x', format($q$insert into public.rate_cards (account_id, vendor_account_id, rate_card_id, rate_card_name, approval_status) values (%L, %L, 'I-x-3', 'x', 'draft')$q$, current_setting('rg.cust'), current_setting('rg.lsp'))),
  'err:42501:you are not entitled to create a rate card%', 'RG-I11: nor a draft naming the first LSP as vendor');
select alike(pg_temp.as_user('rg_other', format($q$insert into public.rate_cards (account_id, rate_card_id, rate_card_name, approval_status) values (%L, 'I-other-1', 'x', 'draft')$q$, current_setting('rg.cust'))),
  'err:42501:you are not entitled to create a rate card%', 'RG-I12: the owner of another customer cannot create a card in the first customer''s account');
select alike(pg_temp.as_user('rg_other', format($q$insert into public.rate_cards (account_id, vendor_account_id, rate_card_id, rate_card_name, approval_status) values (%L, %L, 'I-other-2', 'x', 'draft')$q$, current_setting('rg.other'), current_setting('rg.lsp'))),
  'err:42501:you are not entitled to create a rate card%', 'RG-I13: and cannot name an LSP it does not belong to as the vendor of its own card');
select alike(pg_temp.as_user('rg_mgr', format($q$insert into public.rate_cards (account_id, vendor_account_id, vendor_relationship_id, rate_card_id, rate_card_name, approval_status) values (%L, %L, 'b0000000-0000-0000-0000-000000000001', 'I-mv-1', 'x', 'draft')$q$, current_setting('rg.other'), current_setting('rg.lsp'))),
  'err:42501:you are not entitled to create a rate card%', 'RG-I14: a vendor member cannot create a card on its relationship in an account the relationship does not point at');
select alike(pg_temp.as_user('rg_pv', format($q$insert into public.rate_cards (account_id, vendor_account_id, vendor_relationship_id, rate_card_id, rate_card_name, approval_status) values (%L, %L, 'b0000000-0000-0000-0000-000000000002', 'I-pv-1', 'x', 'draft')$q$, current_setting('rg.cust'), current_setting('rg.lsp'))),
  'err:42501:you are not entitled to create a rate card%', 'RG-I15: a vendor relationship card cannot name a different vendor account than the relationship''s');

select is((select count(*)::int from public.rate_cards where rate_card_id like 'I-%'), 0,
  'RG-I16: none of the attacked inserts left a row');

-- the app's real insert shapes still work
select is(pg_temp.as_user('rg_cust', format($q$insert into public.rate_cards (account_id, rate_card_id, rate_card_name, base_currency, comments, vendor_relationship_id, partner_relationship_id, vendor_name, agreement_type, approval_status, is_active)
       values (%L, 'LI-form', 'f', 'AUD', 'c', null, null, null, 'spot_rate', null, true) returning id, transport_mode_id$q$, current_setting('rg.cust'))),
  'ok:1', 'RG-J1: createRateCard for an internal card (status null, is_active true) still works');
select is(pg_temp.as_user('rg_cust', format($q$insert into public.rate_cards (account_id, rate_card_id, rate_card_name, carrier_id, effective_from, is_active, base_currency, comments)
       values (%L, 'LI-bulk', 'b', null, now(), true, 'AUD', 'Bulk imported from Excel') returning id$q$, current_setting('rg.cust'))),
  'ok:1', 'RG-J2: bulkImportRateCards (no status sent, is_active true) still works');
select is(pg_temp.as_user('rg_mgr', format($q$insert into public.rate_cards (rate_card_id, rate_card_name, approval_status, is_active, account_id, vendor_account_id, transport_mode_id)
       values ('LI-lspup', 'u', 'draft', true, %L, %L, null) returning id$q$, current_setting('rg.lsp'), current_setting('rg.lsp'))),
  'ok:1', 'RG-J3: an LSP upload into the LSP''s own account (draft, active) still works');
select is(pg_temp.as_user('rg_drv', format($q$insert into public.rate_cards (rate_card_id, rate_card_name, approval_status, is_active, account_id, vendor_account_id, vendor_relationship_id)
       values ('LI-vend', 'v', 'draft', false, %L, %L, 'b0000000-0000-0000-0000-000000000001') returning id$q$, current_setting('rg.cust'), current_setting('rg.lsp'))),
  'ok:1', 'RG-J4: a vendor upload or form create on the vendor relationship in the customer''s account (draft, inactive) still works');
select is(pg_temp.as_user('rg_mgr', format($q$insert into public.rate_cards (rate_card_id, rate_card_name, base_currency, approval_status, is_active, submitted_at, approved_at, approval_notes, approval_type, account_id, vendor_account_id, vendor_name, parent_rate_card_id, created_by, updated_by)
       values ('LI-assign', 'a', 'AUD', 'draft', false, null, null, null, 'submitted', %L, %L, 'RgLsp', null, auth.uid(), auth.uid()) returning id$q$, current_setting('rg.cust'), current_setting('rg.lsp'))),
  'ok:1', 'RG-J5: the LSP assign-to-customer copy (draft, inactive, fields reset, in the customer''s account) still works');
select is(pg_temp.as_user('rg_pt', format($q$insert into public.rate_cards (account_id, partner_relationship_id, rate_card_id, rate_card_name, approval_status, is_active, supplier_code)
       values (%L, 'a0000000-0000-0000-0000-000000000001', 'LI-pt', 'p', 'draft', false, 'PARTNER-x') returning id$q$, current_setting('rg.lsp'))),
  'ok:1', 'RG-J6: a partner creates or uploads its own draft in the LSP account still works');
select is(pg_temp.as_user('rg_pv', format($q$insert into public.rate_cards (account_id, rate_card_id, rate_card_name, approval_status, is_active) values (%L, 'LI-sub', 's', null, true) returning id$q$, current_setting('rg.pv'))),
  'ok:1', 'RG-J7: a subcontractor (personal account) creates a card in its own account (status null, active) still works');
select is(pg_temp.as_user('rg_pv', format($q$insert into public.rate_cards (account_id, vendor_account_id, vendor_relationship_id, rate_card_id, rate_card_name, approval_status, is_active) values (%L, %L, 'b0000000-0000-0000-0000-000000000002', 'LI-pvup', 'x', 'draft', false) returning id$q$, current_setting('rg.cust'), current_setting('rg.pv'))),
  'ok:1', 'RG-J8: a personal vendor uploads a draft on its own vendor relationship still works');
select is(pg_temp.as_user('rg_other', format($q$insert into public.rate_cards (account_id, rate_card_id, rate_card_name, approval_status, is_active) values (%L, 'LI-other', 'o', 'draft', true) returning id$q$, current_setting('rg.other'))),
  'ok:1', 'RG-J9: another tenant creates a card in its own account, unaffected');
select is((select count(*)::int from public.rate_cards where rate_card_id like 'LI-%'), 9, 'RG-J10: all nine legitimate inserts left a row');
select is((select pg_temp.st('LI-vend') || ',' || pg_temp.st('LI-assign') || ',' || pg_temp.st('LI-pt')), 'draft|false,draft|false,draft|false',
  'RG-J11: the vendor, assigned and partner cards are draft and inactive');

-- upsert-style insert of a draft that does not conflict is an ordinary create
select is(pg_temp.as_user('rg_drv', format($q$insert into public.rate_cards (account_id, vendor_account_id, vendor_relationship_id, rate_card_id, rate_card_name, approval_status, is_active)
       values (%L, %L, 'b0000000-0000-0000-0000-000000000001', 'LI-upsert', 'u', 'draft', false)
       on conflict (account_id, rate_card_id) do update set rate_card_name = excluded.rate_card_name$q$, current_setting('rg.cust'), current_setting('rg.lsp'))),
  'ok:1', 'RG-J12: an upsert of a draft that updates only content still works');

-- definer functions and the service role
select is(pg_temp.as_service(format($q$insert into public.rate_cards (account_id, rate_card_id, rate_card_name, approval_status, is_active, approved_at) values (%L, 'LI-svc', 's', 'approved', true, now())$q$, current_setting('rg.cust'))),
  'ok:1', 'RG-K1: the service role can still insert an approved, active card');
select is(pg_temp.as_user('rg_cust', format($q$select public.create_rate_card_version(%L::uuid, 'v2')$q$, pg_temp.cid('C-appr-sub'))),
  'ok:1', 'RG-K2: create_rate_card_version (SECURITY DEFINER), called by a signed-in user, still creates the new version');
select ok((select count(*) from public.rate_cards where parent_rate_card_id = pg_temp.cid('C-appr-sub')) >= 1,
  'RG-K3: and the version row exists');

select * from finish();
ROLLBACK;
