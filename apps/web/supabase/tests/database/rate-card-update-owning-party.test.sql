BEGIN;
create extension "basejump-supabase_test_helpers" version '0.0.6';

select plan(129);

-- ============================================================
-- TRZ-562: only the party that owns a rate card may update it, and a
-- signed-in update never changes the accounts recorded on it.
--
-- 20261130100000_rate_card_update_owning_party.sql adds the RESTRICTIVE
-- policy rate_cards_update_owning_party (FOR UPDATE TO authenticated) and the
-- invoker helper rate_card_party_may_edit. The column guard of 20261127150000
-- (TS-027) already keeps the account columns fixed; PART 3 proves it for every
-- seat the new policy admits, so the two halves are shown together.
--
-- THE CLAIMS
--   STR   the policy exists, is restrictive, covers UPDATE for authenticated;
--         the helper is SECURITY INVOKER with search_path pinned, and anon
--         cannot execute it.
--   M     every seat against every card shape, one content edit each (the
--         comments column, which no trigger looks at): the card's party gets
--         ok:1, every other seat ok:0 and the card is not changed. Shapes:
--           M-int   a card of the customer's own account
--           M-asg   the copy an LSP assigned to the customer (vendor_account_id = LSP), draft
--           M-asgA  the same, approved (clause 5 reached any status)
--           M-vrl   a vendor-relationship card whose vendor is the LSP (vendor_account_id the LSP, as an upload writes it), draft
--           M-vrp   a vendor-relationship card of a personal vendor (vendor_account_id the vendor), draft
--           M-pt    a partner card on the LSP, draft
--           M-sub   a card of a subcontractor's personal account, draft
--   W     what each card carries afterwards: exactly the admitted seats wrote.
--   OWN   every admitted party, on its own card shape, cannot change
--         account_id, vendor_account_id, vendor_relationship_id,
--         partner_relationship_id or parent_rate_card_id; a seat outside the
--         party changes no row; afterwards every card is where it was.
--
-- Seats: on the customer, rg_cust (owner), rg_inv (invoice_admin, holds
-- rate_cards.manage) and rg_cmem (member); on the LSP, rg_lsp_owner (primary
-- owner, owner role), rg_lo (lsp_owner, rate_cards.view only), rg_mgr
-- (lsp_account_manager, rate_cards.manage), rg_ops (lsp_operations_manager),
-- rg_view (lsp_viewer), rg_drv (lsp_driver) and rg_mem (member); rg_pv a
-- personal vendor, rg_pt a partner, rg_sub a subcontractor with a personal
-- card; rg_x owns another LSP and rg_other another customer.
--
-- Shown able to fail (30 Nov 2026, on a clean-room database): with the restrictive policy dropped, 18 go red, STR-01
-- and STR-02, the 12 M cases of rg_ops, rg_view, rg_drv and rg_mem on M-asg, M-asgA and M-vrl, W for those three
-- cards and OWN-07; M-pt and M-sub answer the same without it. With the column guard disabled instead, OWN-01 to
-- OWN-06 and OWN-08 to OWN-12 go red. Restored, 129 of 129 pass.
-- ============================================================

-- ============================================================
-- FIXTURES
-- ============================================================

select tests.create_supabase_user(u, u || '@test.com')
  from unnest(array['rg_cust','rg_inv','rg_cmem','rg_lsp_owner','rg_lo','rg_mgr','rg_ops','rg_view','rg_drv','rg_mem',
                    'rg_pv','rg_pt','rg_sub','rg_x','rg_other']) u;

-- `as created`, not `as ok`: the clean room counts lines that start with "ok" against the plan, and a column header
-- of that name was four of them (TRZ-562).
select public.create_team_account('OpCust'::text,  tests.get_supabase_uid('rg_cust')) is not null as created;
select public.create_team_account('OpLsp'::text,   tests.get_supabase_uid('rg_lsp_owner')) is not null as created;
select public.create_team_account('OpLspX'::text,  tests.get_supabase_uid('rg_x')) is not null as created;
select public.create_team_account('OpOther'::text, tests.get_supabase_uid('rg_other')) is not null as created;

update public.accounts set account_type = 'lsp'     where slug in ('oplsp', 'oplspx');
update public.accounts set account_type = 'shipper' where slug in ('opcust', 'opother');

insert into public.accounts_memberships (account_id, user_id, account_role) values
  (makerkit.get_account_id_by_slug('opcust'), tests.get_supabase_uid('rg_inv'),  'invoice_admin'),
  (makerkit.get_account_id_by_slug('opcust'), tests.get_supabase_uid('rg_cmem'), 'member'),
  (makerkit.get_account_id_by_slug('oplsp'),  tests.get_supabase_uid('rg_lo'),   'lsp_owner'),
  (makerkit.get_account_id_by_slug('oplsp'),  tests.get_supabase_uid('rg_mgr'),  'lsp_account_manager'),
  (makerkit.get_account_id_by_slug('oplsp'),  tests.get_supabase_uid('rg_ops'),  'lsp_operations_manager'),
  (makerkit.get_account_id_by_slug('oplsp'),  tests.get_supabase_uid('rg_view'), 'lsp_viewer'),
  (makerkit.get_account_id_by_slug('oplsp'),  tests.get_supabase_uid('rg_drv'),  'lsp_driver'),
  (makerkit.get_account_id_by_slug('oplsp'),  tests.get_supabase_uid('rg_mem'),  'member');

select set_config('op.cust',  makerkit.get_account_id_by_slug('opcust')::text, true);
select set_config('op.lsp',   makerkit.get_account_id_by_slug('oplsp')::text, true);
select set_config('op.lspx',  makerkit.get_account_id_by_slug('oplspx')::text, true);
select set_config('op.other', makerkit.get_account_id_by_slug('opother')::text, true);
select set_config('op.pv',    tests.get_supabase_uid('rg_pv')::text, true);
select set_config('op.sub',   tests.get_supabase_uid('rg_sub')::text, true);

-- A personal account has no accounts_memberships row in this harness, so the select policies hide a personal vendor's
-- own relationship and cards from it. It is given the owner membership a team account carries, as
-- rate-card-approval-columns-guard.test.sql does (RG-B4), so the update rule is what answers. rg_sub is left without one.
insert into public.accounts_memberships (account_id, user_id, account_role)
  values (current_setting('op.pv')::uuid, tests.get_supabase_uid('rg_pv'), 'owner');

insert into public.vendor_relationships (id, shipper_account_id, vendor_account_id, vendor_name, vendor_status) values
  ('c0000000-0000-0000-0000-000000000001', current_setting('op.cust')::uuid, current_setting('op.lsp')::uuid, 'OpLsp', 'active'),
  ('c0000000-0000-0000-0000-000000000002', current_setting('op.cust')::uuid, current_setting('op.pv')::uuid,  'OpPv',  'active');

insert into public.partner_relationships (id, primary_lsp_account_id, partner_user_id, partner_code, status, markup_percentage) values
  ('d0000000-0000-0000-0000-000000000001', current_setting('op.lsp')::uuid, tests.get_supabase_uid('rg_pt'), 'OPPT', 'active', 0);

-- one rate card, written as the table owner with the status and is_active asked for
create function pg_temp.mk(
  p_name text, p_status text, p_acct uuid,
  p_vendor uuid default null, p_vr uuid default null, p_pr uuid default null, p_active boolean default false
) returns void language plpgsql as $$
begin
  insert into public.rate_cards (account_id, vendor_account_id, vendor_relationship_id, partner_relationship_id,
                                 rate_card_id, rate_card_name, approval_status, is_active, comments)
  values (p_acct, p_vendor, p_vr, p_pr, p_name, p_name, p_status, p_active, '');
  update public.rate_cards set is_active = p_active
   where rate_card_id = p_name and account_id = p_acct and is_active is distinct from p_active;
end $$;

-- the accounts recorded on a card, read as the table owner
create function pg_temp.acc(p_name text) returns text language sql as $$
  select concat_ws('|', account_id, vendor_account_id, vendor_relationship_id, partner_relationship_id, parent_rate_card_id)
    from public.rate_cards where rate_card_id = p_name $$;

-- run ONE statement as a signed-in seat; never raises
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

select pg_temp.mk('M-int',  'draft',    current_setting('op.cust')::uuid);
select pg_temp.mk('M-asg',  'draft',    current_setting('op.cust')::uuid, current_setting('op.lsp')::uuid);
select pg_temp.mk('M-asgA', 'approved', current_setting('op.cust')::uuid, current_setting('op.lsp')::uuid, null, null, true);
select pg_temp.mk('M-vrl',  'draft',    current_setting('op.cust')::uuid, current_setting('op.lsp')::uuid, 'c0000000-0000-0000-0000-000000000001');
select pg_temp.mk('M-vrp',  'draft',    current_setting('op.cust')::uuid, current_setting('op.pv')::uuid, 'c0000000-0000-0000-0000-000000000002');
select pg_temp.mk('M-pt',   'draft',    current_setting('op.lsp')::uuid,  null, null, 'd0000000-0000-0000-0000-000000000001');
select pg_temp.mk('M-sub',  'draft',    current_setting('op.sub')::uuid);

-- the OWN cards: one per (seat, column) attempt, so one success cannot mask a later case
select pg_temp.mk('O-int-cust',  'draft', current_setting('op.cust')::uuid);
select pg_temp.mk('O-int-par',   'draft', current_setting('op.cust')::uuid);
select pg_temp.mk('O-asg-mgr-a', 'draft', current_setting('op.cust')::uuid, current_setting('op.lsp')::uuid);
select pg_temp.mk('O-asg-mgr-v', 'draft', current_setting('op.cust')::uuid, current_setting('op.lsp')::uuid);
select pg_temp.mk('O-asg-lo',    'draft', current_setting('op.cust')::uuid, current_setting('op.lsp')::uuid);
select pg_temp.mk('O-asg-inv',   'draft', current_setting('op.cust')::uuid, current_setting('op.lsp')::uuid);
select pg_temp.mk('O-asg-view',  'draft', current_setting('op.cust')::uuid, current_setting('op.lsp')::uuid);
select pg_temp.mk('O-vrl-mgr',   'draft', current_setting('op.cust')::uuid, current_setting('op.lsp')::uuid, 'c0000000-0000-0000-0000-000000000001');
select pg_temp.mk('O-vrp-pv',    'draft', current_setting('op.cust')::uuid, current_setting('op.pv')::uuid, 'c0000000-0000-0000-0000-000000000002');
select pg_temp.mk('O-pt-pt-p',   'draft', current_setting('op.lsp')::uuid,  null, null, 'd0000000-0000-0000-0000-000000000001');
select pg_temp.mk('O-pt-pt-a',   'draft', current_setting('op.lsp')::uuid,  null, null, 'd0000000-0000-0000-0000-000000000001');

create temp table op_before as select rate_card_id, pg_temp.acc(rate_card_id) as acc from public.rate_cards where rate_card_id like 'O-%';

-- ============================================================
-- PART 1: STRUCTURAL
-- ============================================================

select is((select permissive from pg_policies where schemaname = 'public' and tablename = 'rate_cards' and policyname = 'rate_cards_update_owning_party'),
  'RESTRICTIVE', 'STR-01: rate_cards_update_owning_party is a restrictive policy');
select is((select cmd || '|' || array_to_string(roles, ',') from pg_policies where schemaname = 'public' and tablename = 'rate_cards' and policyname = 'rate_cards_update_owning_party'),
  'UPDATE|authenticated', 'STR-02: it covers UPDATE for authenticated');
select ok(not (select prosecdef from pg_proc where oid = 'public.rate_card_party_may_edit(uuid)'::regprocedure),
  'STR-03: rate_card_party_may_edit is SECURITY INVOKER');
select ok((select 'search_path=""' = any(proconfig) from pg_proc where oid = 'public.rate_card_party_may_edit(uuid)'::regprocedure),
  'STR-04: and pins search_path to ''''');
select ok(not has_function_privilege('anon', 'public.rate_card_party_may_edit(uuid)', 'execute'),
  'STR-05: anon cannot execute it');

-- ============================================================
-- PART 2: EVERY SEAT AGAINST EVERY CARD SHAPE
-- ============================================================

create temp table op_admitted (card text, seat text);
insert into op_admitted values
  ('M-int',  'rg_cust'), ('M-int',  'rg_inv'),
  ('M-asg',  'rg_cust'), ('M-asg',  'rg_inv'), ('M-asg',  'rg_lsp_owner'), ('M-asg',  'rg_lo'), ('M-asg',  'rg_mgr'),
  ('M-asgA', 'rg_cust'), ('M-asgA', 'rg_inv'), ('M-asgA', 'rg_lsp_owner'), ('M-asgA', 'rg_lo'), ('M-asgA', 'rg_mgr'),
  ('M-vrl',  'rg_cust'), ('M-vrl',  'rg_inv'), ('M-vrl',  'rg_lsp_owner'), ('M-vrl',  'rg_lo'), ('M-vrl',  'rg_mgr'),
  ('M-vrp',  'rg_cust'), ('M-vrp',  'rg_inv'), ('M-vrp',  'rg_pv'),
  ('M-pt',   'rg_pt');
-- M-pt: the LSP's own staff do not even SEE a partner's draft (rate_cards_select hides partner drafts from the
-- LSP's members), so they update no row of it, with or without this policy. M-sub: no permissive policy admits the
-- user of a personal account (has_permission finds no membership there), so the subcontractor's own card is not
-- updatable from a session today either; this policy would admit it and changes nothing for it. Both are as they
-- were before TRZ-562, shown by the run with the policy dropped.

select is(
  pg_temp.as_user(s.u, format($q$update public.rate_cards set comments = comments || '|' || %L where rate_card_id = %L$q$, s.u, c.card)),
  case when exists (select 1 from op_admitted a where a.card = c.card and a.seat = s.u) then 'ok:1' else 'ok:0' end,
  format('M: %s %s the content of %s', s.u,
         case when exists (select 1 from op_admitted a where a.card = c.card and a.seat = s.u) then 'edits' else 'changes no row of' end, c.card))
  from (values ('rg_cust'), ('rg_inv'), ('rg_cmem'), ('rg_lsp_owner'), ('rg_lo'), ('rg_mgr'), ('rg_ops'), ('rg_view'),
               ('rg_drv'), ('rg_mem'), ('rg_pv'), ('rg_pt'), ('rg_sub'), ('rg_x'), ('rg_other')) s(u)
  cross join (values ('M-int'), ('M-asg'), ('M-asgA'), ('M-vrl'), ('M-vrp'), ('M-pt'), ('M-sub')) c(card)
  order by c.card, s.u;

-- W: what each card carries, read as the table owner: exactly the admitted seats, in any order
select is(
  (select coalesce(string_agg(x, ',' order by x), '') from unnest(string_to_array(trim(both '|' from r.comments), '|')) x where x <> ''),
  (select coalesce(string_agg(seat, ',' order by seat), '') from op_admitted a where a.card = r.rate_card_id),
  format('W: %s carries the edits of its party and of nobody else', r.rate_card_id))
  from public.rate_cards r where r.rate_card_id like 'M-%' order by r.rate_card_id;

-- ============================================================
-- PART 3: THE ACCOUNTS ON A CARD STAY FIXED, FOR EVERY ADMITTED PARTY
-- ============================================================

select alike(pg_temp.as_user('rg_cust', format($q$update public.rate_cards set account_id = %L where rate_card_id = 'O-int-cust'$q$, current_setting('op.other'))),
  'err:42501:the account and relationship of a rate card%', 'OWN-01: the host owner cannot move its own card to another account');
select alike(pg_temp.as_user('rg_cust', $q$update public.rate_cards set parent_rate_card_id = (select id from public.rate_cards where rate_card_id = 'M-asg') where rate_card_id = 'O-int-par'$q$),
  'err:42501:the account and relationship of a rate card%', 'OWN-02: nor point it at a parent card (which would re-home its vendor account)');
select alike(pg_temp.as_user('rg_mgr', format($q$update public.rate_cards set account_id = %L where rate_card_id = 'O-asg-mgr-a'$q$, current_setting('op.other'))),
  'err:42501:the account and relationship of a rate card%', 'OWN-03: the LSP account manager cannot move an assigned card to another customer');
select alike(pg_temp.as_user('rg_mgr', format($q$update public.rate_cards set vendor_account_id = %L where rate_card_id = 'O-asg-mgr-v'$q$, current_setting('op.lspx'))),
  'err:42501:the account and relationship of a rate card%', 'OWN-04: nor hand it to another LSP');
select alike(pg_temp.as_user('rg_lo', $q$update public.rate_cards set vendor_account_id = null where rate_card_id = 'O-asg-lo'$q$),
  'err:42501:the account and relationship of a rate card%', 'OWN-05: the lsp_owner seat cannot clear the LSP from an assigned card');
select alike(pg_temp.as_user('rg_inv', $q$update public.rate_cards set vendor_account_id = null where rate_card_id = 'O-asg-inv'$q$),
  'err:42501:the account and relationship of a rate card%', 'OWN-06: the host''s invoice_admin cannot take the LSP off a card it holds');
select is(pg_temp.as_user('rg_view', format($q$update public.rate_cards set account_id = %L where rate_card_id = 'O-asg-view'$q$, current_setting('op.other'))),
  'ok:0', 'OWN-07: an LSP viewer, outside the party, changes no row');
select alike(pg_temp.as_user('rg_mgr', $q$update public.rate_cards set vendor_relationship_id = null where rate_card_id = 'O-vrl-mgr'$q$),
  'err:42501:the account and relationship of a rate card%', 'OWN-08: the LSP account manager cannot detach a vendor card from its relationship');
select alike(pg_temp.as_user('rg_pv', $q$update public.rate_cards set vendor_relationship_id = 'c0000000-0000-0000-0000-000000000001' where rate_card_id = 'O-vrp-pv'$q$),
  'err:42501:the account and relationship of a rate card%', 'OWN-09: the personal vendor cannot re-point its card at another vendor''s relationship');
select alike(pg_temp.as_user('rg_pt', $q$update public.rate_cards set partner_relationship_id = null where rate_card_id = 'O-pt-pt-p'$q$),
  'err:42501:the account and relationship of a rate card%', 'OWN-10: the partner cannot detach its card from the partner relationship');
select alike(pg_temp.as_user('rg_pt', format($q$update public.rate_cards set account_id = %L where rate_card_id = 'O-pt-pt-a'$q$, current_setting('op.lspx'))),
  'err:42501:the account and relationship of a rate card%', 'OWN-11: nor move it to another LSP');
select is((select count(*)::int from op_before b where pg_temp.acc(b.rate_card_id) is distinct from b.acc),
  0, 'OWN-12: every OWN card still records the accounts it was created with');

select * from finish();
ROLLBACK;
