-- ============================================================================
-- dom141 · TRZ-318 · each tenant family keeps its own role ladder · pgTAP
-- ============================================================================
-- THE CLAIM. On an LSP account and on a shipper account, no role held by a party outside that account's family ranks
-- above ANY role inside it, `owner` and the family's own top seats included; and every comparison between two roles on
-- the same side of an account is decided exactly as it was before dom141, with no role and no membership rewritten.
-- An LSP tenant left with the default account_type ('shipper', as create_team_account leaves it) keeps every lsp_* seat
-- at its old rank: see the header of dom141 for why lsp_* is not read as outside on a 'shipper' account.
--
-- The outside sets are written out here as literals, independently of public.trz_outside_role_on_account, so the test
-- states the rule rather than reading it back from the function under test.
--
-- WHAT FAILS WITHOUT dom141. LAD-01 and LAD-02 (partner, subcontractor and vendor rank 8-10, above lsp_account_manager 11
-- and shipper_account_manager 19), and BEH-01 to BEH-05, each of which was measured the other way round on the global
-- ladder. LAD-03 to LAD-05, BEH-06 to BEH-08, BEH-10 and BEH-11 hold before and after: they are the "unchanged" half.
-- BEH-09 holds before and after too: the vendor out-ranked the shipper_account_manager on the global ladder, and an OUTSIDE
-- caller is still held to that comparison (dom141's can_action_account_member). REG-01 and REG-04 pin dom141 section 3:
-- removing an outside seat is now possible for an inside seat, changing its role is not, for any caller but the primary
-- owner (REG-02). MSG-01 pins section 4. LAD-06 pins the limit the header names: on an LSP tenant typed 'shipper', shipper_*
-- seats keep their raw level.
--
-- THE REVIEW FINDINGS THIS SUITE PINS (independent database security review of PR 418, 14 Nov 2026):
--   S2-1  SET-01 to SET-04, SET-07, REG-05. trz_set_member_role (dom081, POST /rol/members/role) asks the same
--         trz_outside_seat_role_change_refused as update_account_member_role, so an inside seat with members.manage cannot
--         re-role a partner, subcontractor, vendor or shipper seat on an LSP account into an inside role. Each was admitted
--         by the first version of this PR (SET-*: no check on that path at all; REG-05: the global comparison let
--         lsp_management (16) re-role a customer (24)).
--   S2-3  DEL-01 to DEL-05. On an LSP tenant typed 'shipper' a shipper_account_manager seat reads as inside on the ladder;
--         can_action_account_member holds an outside caller to the global comparison, so it cannot action, or DELETE
--         through accounts_memberships_delete, the partner, subcontractor or vendor seated there. DEL-06 and DEL-07: an
--         inside seat still removes them.
--   hardening  HRD-01 to HRD-03 (trz_outside_role_on_account fails closed on an account it cannot read; a rank that
--         cannot be read refuses), FN-03 and FN-04 (no EXECUTE for anon or PUBLIC on the three new functions).
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(48);

-- ── the two families, with an outside party seated on each ──────────────────────────────────────
select tests.create_supabase_user('ld_lsp_owner', 'ld_lsp_owner@test.com');   -- primary owner, LSP account
select tests.create_supabase_user('ld_lam',       'ld_lam@test.com');         -- lsp_account_manager (11)
select tests.create_supabase_user('ld_drv',       'ld_drv@test.com');         -- lsp_driver (25)
select tests.create_supabase_user('ld_ptn',       'ld_ptn@test.com');         -- partner (8), outside
select tests.create_supabase_user('ld_sam_on_lsp','ld_sam_on_lsp@test.com');  -- shipper_account_manager (19) on the LSP, outside
select tests.create_supabase_user('ld_shp_owner', 'ld_shp_owner@test.com');   -- primary owner, shipper account
select tests.create_supabase_user('ld_sam',       'ld_sam@test.com');         -- shipper_account_manager (19)
select tests.create_supabase_user('ld_aud',       'ld_aud@test.com');         -- shipper_auditor (23)
select tests.create_supabase_user('ld_ven',       'ld_ven@test.com');         -- vendor (10), outside
select tests.create_supabase_user('ld_lam_on_shp','ld_lam_on_shp@test.com');  -- lsp_account_manager (11) on the shipper
select tests.create_supabase_user('ld_dflt_owner','ld_dflt_owner@test.com');  -- primary owner, LSP tenant with the default type
select tests.create_supabase_user('ld_dsam',      'ld_dsam@test.com');        -- shipper_account_manager (19) on the default-typed LSP
select tests.create_supabase_user('ld_dptn',      'ld_dptn@test.com');        -- partner (8), outside, same account
select tests.create_supabase_user('ld_dsub',      'ld_dsub@test.com');        -- subcontractor (9), outside, same account
select tests.create_supabase_user('ld_dven',      'ld_dven@test.com');        -- vendor (10), outside, same account
select tests.create_supabase_user('ld_dmgmt',     'ld_dmgmt@test.com');       -- lsp_management (16), inside, same account
select tests.create_supabase_user('ld_set_owner', 'ld_set_owner@test.com');   -- primary owner, a second LSP account
select tests.create_supabase_user('ld_set_mgmt',  'ld_set_mgmt@test.com');    -- lsp_management (16), members.manage + roles.manage
select tests.create_supabase_user('ld_set_ptn',   'ld_set_ptn@test.com');     -- partner (8), outside
select tests.create_supabase_user('ld_set_sub',   'ld_set_sub@test.com');     -- subcontractor (9), outside
select tests.create_supabase_user('ld_set_ven',   'ld_set_ven@test.com');     -- vendor (10), outside
select tests.create_supabase_user('ld_set_sam',   'ld_set_sam@test.com');     -- shipper_account_manager (19), outside on an lsp account
select tests.create_supabase_user('ld_set_cus',   'ld_set_cus@test.com');     -- customer (24), outside
set local role postgres;

select public.create_team_account('LdLsp'::text, tests.get_supabase_uid('ld_lsp_owner'));
select public.create_team_account('LdShp'::text, tests.get_supabase_uid('ld_shp_owner'));
select public.create_team_account('LdDflt'::text, tests.get_supabase_uid('ld_dflt_owner'));   -- account_type left at its default
select public.create_team_account('LdSet'::text, tests.get_supabase_uid('ld_set_owner'));
update public.accounts set account_type = 'lsp'     where slug in ('ldlsp', 'ldset');
update public.accounts set account_type = 'shipper' where slug = 'ldshp';

insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('ld_lam'),        makerkit.get_account_id_by_slug('ldlsp'), 'lsp_account_manager'),
  (tests.get_supabase_uid('ld_drv'),        makerkit.get_account_id_by_slug('ldlsp'), 'lsp_driver'),
  (tests.get_supabase_uid('ld_ptn'),        makerkit.get_account_id_by_slug('ldlsp'), 'partner'),
  (tests.get_supabase_uid('ld_sam_on_lsp'), makerkit.get_account_id_by_slug('ldlsp'), 'shipper_account_manager'),
  (tests.get_supabase_uid('ld_sam'),        makerkit.get_account_id_by_slug('ldshp'), 'shipper_account_manager'),
  (tests.get_supabase_uid('ld_aud'),        makerkit.get_account_id_by_slug('ldshp'), 'shipper_auditor'),
  (tests.get_supabase_uid('ld_ven'),        makerkit.get_account_id_by_slug('ldshp'), 'vendor'),
  (tests.get_supabase_uid('ld_lam_on_shp'), makerkit.get_account_id_by_slug('ldshp'), 'lsp_account_manager'),
  (tests.get_supabase_uid('ld_dsam'),       makerkit.get_account_id_by_slug('lddflt'), 'shipper_account_manager'),
  (tests.get_supabase_uid('ld_dptn'),       makerkit.get_account_id_by_slug('lddflt'), 'partner'),
  (tests.get_supabase_uid('ld_dsub'),       makerkit.get_account_id_by_slug('lddflt'), 'subcontractor'),
  (tests.get_supabase_uid('ld_dven'),       makerkit.get_account_id_by_slug('lddflt'), 'vendor'),
  (tests.get_supabase_uid('ld_dmgmt'),      makerkit.get_account_id_by_slug('lddflt'), 'lsp_management'),
  (tests.get_supabase_uid('ld_set_mgmt'),   makerkit.get_account_id_by_slug('ldset'),  'lsp_management'),
  (tests.get_supabase_uid('ld_set_ptn'),    makerkit.get_account_id_by_slug('ldset'),  'partner'),
  (tests.get_supabase_uid('ld_set_sub'),    makerkit.get_account_id_by_slug('ldset'),  'subcontractor'),
  (tests.get_supabase_uid('ld_set_ven'),    makerkit.get_account_id_by_slug('ldset'),  'vendor'),
  (tests.get_supabase_uid('ld_set_sam'),    makerkit.get_account_id_by_slug('ldset'),  'shipper_account_manager'),
  (tests.get_supabase_uid('ld_set_cus'),    makerkit.get_account_id_by_slug('ldset'),  'customer')
on conflict (user_id, account_id) do nothing;

-- The account ids, read once as postgres, for the assertions that run as a session which cannot see an account.
create temp table ld_ids on commit drop as
  select a.slug, a.id from public.accounts a where a.slug in ('ldlsp', 'ldshp', 'lddflt', 'ldset');
grant select on ld_ids to authenticated;

-- Which roles are outside each family, stated independently of the function under test.
create temp table ld_family (slug text, role text, outside boolean) on commit drop;
insert into ld_family
select f.slug, r.name,
       r.name in ('customer', 'partner', 'subcontractor', 'vendor')
       or (f.slug = 'ldlsp' and r.name like 'shipper\_%')
  from (values ('ldlsp'), ('ldshp')) f(slug)
 cross join public.roles r;

-- ── the ladders ────────────────────────────────────────────────────────────────────────────────
select is((select count(*)::int
             from ld_family i join ld_family o on o.slug = i.slug and o.outside and not i.outside
            where public.trz_role_rank(makerkit.get_account_id_by_slug(o.slug), o.role)
               <= public.trz_role_rank(makerkit.get_account_id_by_slug(i.slug), i.role)), 0,
  'LAD-01: on the LSP account and on the shipper account, no outside role ranks at or above ANY inside role');

select is((select string_agg(slug || ':' || role, ', ' order by slug, role)
             from ld_family o
            where o.outside
              and public.trz_role_rank(makerkit.get_account_id_by_slug(o.slug), o.role)
               <= greatest(public.trz_role_rank(makerkit.get_account_id_by_slug(o.slug), 'owner'),
                        public.trz_role_rank(makerkit.get_account_id_by_slug(o.slug),
                          case o.slug when 'ldlsp' then 'lsp_owner' else 'shipper_account_manager' end))), null,
  'LAD-02: in particular no outside role outranks `owner` or the family''s own top seat (lsp_owner, shipper_account_manager)');

select is((select count(*)::int
             from ld_family a join ld_family b on b.slug = a.slug and b.outside = a.outside and b.role <> a.role
             join public.roles ra on ra.name = a.role
             join public.roles rb on rb.name = b.role
            where sign(public.trz_role_rank(makerkit.get_account_id_by_slug(a.slug), a.role)
                     - public.trz_role_rank(makerkit.get_account_id_by_slug(a.slug), b.role))
               <> sign(ra.hierarchy_level - rb.hierarchy_level)), 0,
  'LAD-03: any two roles on the same side of an account compare exactly as their hierarchy_level always did');

select is((select count(*)::int from public.roles r
            where r.name like 'lsp\_%'
              and public.trz_role_rank(makerkit.get_account_id_by_slug('lddflt'), r.name) <> r.hierarchy_level), 0,
  'LAD-05: on an LSP tenant left with the default account_type, every lsp_* seat keeps exactly its old rank');

select is((select count(*)::int from public.roles r
            where r.name like 'shipper\_%'
              and public.trz_role_rank(makerkit.get_account_id_by_slug('lddflt'), r.name) <> r.hierarchy_level), 0,
  'LAD-06: KNOWN LIMIT, deliberate: on an LSP tenant typed shipper, shipper_* seats keep their raw level too, until the tenant carries account_type lsp');

select is((select string_agg(name || '=' || hierarchy_level, ' ' order by hierarchy_level) from public.roles),
  'owner=1 member=2 invoice_admin=4 invoice_approver=5 invoice_processor=6 invoice_viewer=7 partner=8 subcontractor=9 '
  'vendor=10 lsp_account_manager=11 lsp_owner=12 lsp_operations_manager=13 lsp_billing_specialist=14 lsp_viewer=15 '
  'lsp_management=16 lsp_accounts=17 shipper_account_manager=19 shipper_procurement_manager=20 '
  'shipper_operations_coordinator=21 shipper_finance_controller=22 shipper_auditor=23 customer=24 lsp_driver=25 '
  'lsp_airport_staff=26 lsp_delivery_staff=27',
  'LAD-04: the role catalogue is untouched: every role keeps its hierarchy_level');

-- ── what the ladders change, through the platform's own functions ───────────────────────────────
select is(public.has_more_elevated_role(tests.get_supabase_uid('ld_ptn'), makerkit.get_account_id_by_slug('ldlsp'), 'lsp_owner'), false,
  'BEH-01: a partner (8) no longer outranks lsp_owner (12) on the LSP account');
select is(public.has_more_elevated_role(tests.get_supabase_uid('ld_lam'), makerkit.get_account_id_by_slug('ldlsp'), 'partner'), true,
  'BEH-02: and lsp_account_manager now outranks the partner');
select is(public.has_more_elevated_role(tests.get_supabase_uid('ld_ven'), makerkit.get_account_id_by_slug('ldshp'), 'shipper_account_manager'), false,
  'BEH-03: a vendor (10) no longer outranks shipper_account_manager (19) on the shipper account');
select is(public.has_more_elevated_role(tests.get_supabase_uid('ld_sam_on_lsp'), makerkit.get_account_id_by_slug('ldlsp'), 'lsp_driver'), false,
  'BEH-04: a shipper_account_manager seated on the LSP may no longer grant or invite into lsp_driver');

select makerkit.authenticate_as('ld_sam_on_lsp');
select throws_ok($$ select public.can_action_account_member(makerkit.get_account_id_by_slug('ldlsp'), tests.get_supabase_uid('ld_drv')) $$,
  'P0001', 'You do not have permission to action a member from this account',
  'BEH-05: on an LSP account a shipper_account_manager seat ranks below the LSP''s driver, so it may not action it');

select makerkit.authenticate_as('ld_lam_on_shp');
select is(public.can_action_account_member(makerkit.get_account_id_by_slug('ldshp'), tests.get_supabase_uid('ld_sam')), true,
  'BEH-06: KNOWN LIMIT, deliberate: an lsp_* seat on a shipper-typed account keeps its rank (11, above shipper_account_manager 19), because shipper is also the default type LSP tenants carry');

-- ── what must keep working exactly as before ────────────────────────────────────────────────────
select makerkit.authenticate_as('ld_lam');
select is(public.can_action_account_member(makerkit.get_account_id_by_slug('ldlsp'), tests.get_supabase_uid('ld_drv')), true,
  'BEH-07: lsp_account_manager still actions the LSP''s driver');

select makerkit.authenticate_as('ld_sam');
select is(public.can_action_account_member(makerkit.get_account_id_by_slug('ldshp'), tests.get_supabase_uid('ld_aud')), true,
  'BEH-08: shipper_account_manager still actions the shipper''s auditor');
select throws_ok($$ select public.can_action_account_member(makerkit.get_account_id_by_slug('ldshp'), tests.get_supabase_uid('ld_ven')) $$,
  'P0001', 'You do not have permission to action a member from this account',
  'BEH-09: but not the vendor seated on its account, which out-ranks it on the global ladder: shipper_account_manager is an outside party''s role (dom080, dom150), and an outside caller gains nothing from the per-family ladder');

select makerkit.authenticate_as('ld_lsp_owner');
select is(public.has_more_elevated_role(tests.get_supabase_uid('ld_lsp_owner'), makerkit.get_account_id_by_slug('ldlsp'), 'owner'), true,
  'BEH-10: the primary owner still outranks every role, owner included');
select is(public.has_same_role_hierarchy_level(tests.get_supabase_uid('ld_lam'), makerkit.get_account_id_by_slug('ldlsp'), 'lsp_account_manager'), true,
  'BEH-11: a seat still has the same level as its own role');

-- ── what the members screen is given ───────────────────────────────────────────────────────────
select is((select string_agg(m.role || '=' || m.role_hierarchy_level, ' ' order by m.role_hierarchy_level)
             from public.get_account_members('ldlsp') m),
  'owner=1 lsp_account_manager=11 lsp_driver=25 partner=1008 shipper_account_manager=1019',
  'SCR-01: get_account_members carries the rank on this account, so the screen sorts the partner and the shipper seat below the LSP''s staff');

select makerkit.authenticate_as('ld_ptn');
select is((select w.role_hierarchy_level from public.team_account_workspace('ldlsp') w), 1008,
  'SCR-02: team_account_workspace gives the partner its rank on this account, so the screen offers it no action on the LSP''s staff');

select makerkit.authenticate_as('ld_lam');
select is((select w.role_hierarchy_level from public.team_account_workspace('ldlsp') w), 11,
  'SCR-03: and an inside seat the same number it had before');

-- ── a role change on an outside seat keeps the comparison it had (dom141 section 3) ────────────
select makerkit.authenticate_as('ld_lam_on_shp');
select throws_ok($$ select public.update_account_member_role(makerkit.get_account_id_by_slug('ldshp'),
                                                             tests.get_supabase_uid('ld_ven'), 'shipper_auditor') $$,
  '42501', 'You cannot change the role of a member who belongs to a party outside this account. Remove the seat and invite again.',
  'REG-01: an inside seat that may action the vendor seated on the shipper account may still not change its role');

select makerkit.authenticate_as('ld_lam');
select throws_ok($$ select public.update_account_member_role(makerkit.get_account_id_by_slug('ldlsp'),
                                                             tests.get_supabase_uid('ld_ptn'), 'lsp_viewer') $$,
  '42501', 'You cannot change the role of a member who belongs to a party outside this account. Remove the seat and invite again.',
  'REG-04: nor may lsp_account_manager turn the partner seated on the LSP into an lsp_viewer');

select makerkit.authenticate_as('ld_shp_owner');
select lives_ok($$ select public.update_account_member_role(makerkit.get_account_id_by_slug('ldshp'),
                                                            tests.get_supabase_uid('ld_ven'), 'shipper_auditor') $$,
  'REG-02: the primary owner still may, as before dom141');
set local role postgres;
select is((select account_role::text from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('ldshp') and user_id = tests.get_supabase_uid('ld_ven')),
  'shipper_auditor', 'REG-03: and the change is written');

-- ── S2-1 · the domestic role change asks the same question (dom141 section 3b) ──────────────────
-- An inside seat holding members.manage and roles.manage, each target role below it on BOTH ladders, so only the new
-- gate can refuse: lsp_driver (25) is grantable by lsp_management (16), and every target ranks 1000+ on this lsp account.
select makerkit.authenticate_as('ld_set_mgmt');
select throws_ok($$ select * from public.trz_set_member_role(makerkit.get_account_id_by_slug('ldset'),
                                                             tests.get_supabase_uid('ld_set_ptn'), 'lsp_driver') $$,
  '42501', 'You cannot change the role of a member who belongs to a party outside this account. Remove the seat and invite again.',
  'SET-01: trz_set_member_role refuses lsp_management turning the partner seated on the LSP into an lsp_driver');
select throws_ok($$ select * from public.trz_set_member_role(makerkit.get_account_id_by_slug('ldset'),
                                                             tests.get_supabase_uid('ld_set_sub'), 'lsp_driver') $$,
  '42501', 'You cannot change the role of a member who belongs to a party outside this account. Remove the seat and invite again.',
  'SET-02: ...and the subcontractor');
select throws_ok($$ select * from public.trz_set_member_role(makerkit.get_account_id_by_slug('ldset'),
                                                             tests.get_supabase_uid('ld_set_ven'), 'lsp_driver') $$,
  '42501', 'You cannot change the role of a member who belongs to a party outside this account. Remove the seat and invite again.',
  'SET-03: ...and the vendor');
select throws_ok($$ select * from public.trz_set_member_role(makerkit.get_account_id_by_slug('ldset'),
                                                             tests.get_supabase_uid('ld_set_sam'), 'lsp_driver') $$,
  '42501', 'You cannot change the role of a member who belongs to a party outside this account. Remove the seat and invite again.',
  'SET-04: ...and a shipper_account_manager seated on the LSP, which lsp_management out-ranks even on the global ladder');
select throws_ok($$ select public.update_account_member_role(makerkit.get_account_id_by_slug('ldset'),
                                                             tests.get_supabase_uid('ld_set_cus'), 'lsp_driver') $$,
  '42501', 'You cannot change the role of a member who belongs to a party outside this account. Remove the seat and invite again.',
  'REG-05: and the platform path refuses lsp_management turning the customer seated there into an lsp_driver: out-ranking an outside seat on the global ladder (16 above 24) is no licence to re-role it');
select is(public.trz_outside_seat_role_change_refused(makerkit.get_account_id_by_slug('ldset'), tests.get_supabase_uid('ld_set_mgmt')), false,
  'SET-05: the gate is about the TARGET''s seat: a seat held in an inside role is not refused by it');
select makerkit.authenticate_as('ld_set_owner');
select is(public.trz_outside_seat_role_change_refused(makerkit.get_account_id_by_slug('ldset'), tests.get_supabase_uid('ld_set_ptn')), false,
  'SET-06: the primary owner is the one caller it does not refuse, the platform''s own rule (REG-02)');
set local role postgres;
select is((select string_agg(account_role::text, ' ' order by account_role::text) from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('ldset')
              and user_id in (tests.get_supabase_uid('ld_set_ptn'), tests.get_supabase_uid('ld_set_sub'),
                              tests.get_supabase_uid('ld_set_ven'), tests.get_supabase_uid('ld_set_sam'),
                              tests.get_supabase_uid('ld_set_cus'))),
  'customer partner shipper_account_manager subcontractor vendor',
  'SET-07: and no seat was re-roled');

-- ── S2-3 · an outside caller gains no removal power (dom141 can_action_account_member) ─────────
-- LdDflt is an LSP tenant left at the default type 'shipper', where the ladder reads shipper_* as inside.
select makerkit.authenticate_as('ld_dsam');
select throws_ok($$ select public.can_action_account_member(makerkit.get_account_id_by_slug('lddflt'), tests.get_supabase_uid('ld_dptn')) $$,
  'P0001', 'You do not have permission to action a member from this account',
  'DEL-01: on an LSP tenant typed shipper, a shipper_account_manager seat may not action the partner seated there');
select throws_ok($$ select public.can_action_account_member(makerkit.get_account_id_by_slug('lddflt'), tests.get_supabase_uid('ld_dsub')) $$,
  'P0001', 'You do not have permission to action a member from this account',
  'DEL-02: ...nor the subcontractor');
select throws_ok($$ select public.can_action_account_member(makerkit.get_account_id_by_slug('lddflt'), tests.get_supabase_uid('ld_dven')) $$,
  'P0001', 'You do not have permission to action a member from this account',
  'DEL-03: ...nor the vendor');
-- The row is named by InitPlans, which the planner may push below the security barrier (rol_membership_authority SELF-01
-- to SELF-03), so the policy is evaluated on the partner's row and nobody else's.
select throws_ok($$ delete from public.accounts_memberships
                     where account_id = (select makerkit.get_account_id_by_slug('lddflt'))
                       and user_id    = (select tests.get_supabase_uid('ld_dptn')) $$,
  'P0001', 'You do not have permission to action a member from this account',
  'DEL-04: and a DELETE of the partner''s seat from that session, through accounts_memberships_delete, is refused');
set local role postgres;
select is((select count(*)::int from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('lddflt')
              and user_id in (tests.get_supabase_uid('ld_dptn'), tests.get_supabase_uid('ld_dsub'), tests.get_supabase_uid('ld_dven'))), 3,
  'DEL-05: the partner, subcontractor and vendor seats are all still there');
select makerkit.authenticate_as('ld_dmgmt');
select lives_ok($$ delete from public.accounts_memberships
                    where account_id = (select makerkit.get_account_id_by_slug('lddflt'))
                      and user_id    = (select tests.get_supabase_uid('ld_dven')) $$,
  'DEL-06: an INSIDE seat with members.manage still removes the vendor seated on its account, through the same policy');
set local role postgres;
select is((select count(*)::int from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('lddflt') and user_id = tests.get_supabase_uid('ld_dven')), 0,
  'DEL-07: and the vendor seat is gone');

-- ── hardening · fail closed ──────────────────────────────────────────────────────────────────────
select makerkit.authenticate_as('ld_lsp_owner');    -- no seat on LdShp, so cannot read its account_type
select is(public.trz_outside_role_on_account((select id from ld_ids where slug = 'ldshp'), 'shipper_auditor'), true,
  'HRD-01: on an account the caller cannot read, shipper_* is read as outside (as on an lsp account), not inside');
select makerkit.authenticate_as('ld_sam');          -- a seat on LdShp, which reads its type
select is(public.trz_outside_role_on_account((select id from ld_ids where slug = 'ldshp'), 'shipper_auditor'), false,
  'HRD-02: ...while a seat on that shipper account reads its own shipper_* roles as inside, as before');
set local role postgres;
select is(array[public.trz_outside_role_on_account(gen_random_uuid(), 'shipper_auditor'),
                public.trz_outside_role_on_account((select id from ld_ids where slug = 'ldshp'), null)],
  array[true, true],
  'HRD-03: an account that does not exist, and a null role, are read as outside');
-- A rank that cannot be read. trz_role_rank is stubbed to answer null for lsp_driver for the length of one assertion,
-- then put back from its own catalogue definition (the suite rolls back in any case).
create temp table ld_rank_def on commit drop as
  select pg_get_functiondef('public.trz_role_rank(uuid, text)'::regprocedure) as d;
create or replace function public.trz_role_rank(p_account uuid, p_role text)
returns integer language sql stable set search_path = ''
as $$ select case when p_role = 'lsp_driver' then null::int
                  else (select r.hierarchy_level from public.roles r where r.name = p_role) end $$;
select makerkit.authenticate_as('ld_lam');
select throws_ok($$ select public.can_action_account_member(makerkit.get_account_id_by_slug('ldlsp'), tests.get_supabase_uid('ld_drv')) $$,
  'P0001', 'You do not have permission to action a member from this account',
  'HRD-04: when the target''s rank cannot be read, can_action_account_member refuses (a null comparison does not raise, so it used to answer true)');
set local role postgres;
do $$ begin execute (select d from ld_rank_def); end $$;

-- ── the refusal sentence quotes the rank on this account (dom141 section 4) ──────────────────────
select makerkit.authenticate_as('ld_sam_on_lsp');
select matches(public.trz_role_grant_refusal(makerkit.get_account_id_by_slug('ldlsp'), 'lsp_driver'),
  'on this account it ranks 25 and your own seat ranks 1019',
  'MSG-01: refusing lsp_driver to a shipper seat on the LSP quotes 25 against 1019, not 25 against 19');

-- ── the functions ───────────────────────────────────────────────────────────────────────────────
set local role postgres;
select is((select count(*)::int from pg_proc
            where pronamespace = 'public'::regnamespace
              and proname in ('trz_role_rank', 'trz_outside_role_on_account', 'trz_outside_seat_role_change_refused')
              and not prosecdef and proconfig @> array['search_path=""']), 3,
  'FN-01: the three new functions are SECURITY INVOKER, with search_path pinned');
select is(has_function_privilege('anon', 'public.trz_role_rank(uuid, text)', 'EXECUTE'), false,
  'FN-02: anon may not call trz_role_rank');
select is(array[has_function_privilege('anon', 'public.trz_outside_role_on_account(uuid, text)', 'EXECUTE'),
                has_function_privilege('anon', 'public.trz_outside_seat_role_change_refused(uuid, uuid)', 'EXECUTE')],
  array[false, false],
  'FN-03: nor trz_outside_role_on_account, nor trz_outside_seat_role_change_refused');
select is((select count(*)::int
             from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
            where p.oid in ('public.trz_role_rank(uuid, text)'::regprocedure,
                            'public.trz_outside_role_on_account(uuid, text)'::regprocedure,
                            'public.trz_outside_seat_role_change_refused(uuid, uuid)'::regprocedure)
              and a.grantee = 0 and a.privilege_type = 'EXECUTE'), 0,
  'FN-04: and PUBLIC holds EXECUTE on none of the three (a function with no ACL of its own is executable by PUBLIC)');

select * from finish();
ROLLBACK;
