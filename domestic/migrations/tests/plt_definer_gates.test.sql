-- ============================================================================
-- dom114 · three SECURITY DEFINER functions that asked nothing · pgTAP
-- ============================================================================
-- ONE ACCEPTANCE CRITERION PER FUNCTION, and it is the same one in three shapes: a DRIVER of this
-- tenant and a SEAT OF ANOTHER TENANT are refused with 42501, and the seat that legitimately uses
-- the function still gets exactly the answer it got before.
--
--   trz_persona_role_drift      DRIFT-*   members.manage | roles.manage, on a named account
--   trz_config_actor            CFG-*     tenant_settings.manage, on an account p_user is part of
--   trz_customer_dependents     DEP-*     customers.manage, on p_account (the delete path's own
--                                         permission; founder's ruling 13 Oct 2026)
--   trz_customer_detail         SCR-*     NOT one of the holes. dom114 re-defines it so the
--                                         narrowing above does not turn a view-only seat's
--                                         customer page into a 42501, and these six are what that
--                                         seat sees instead.
--
-- A REFUSAL PROVED AGAINST AN EMPTY FIXTURE PROVES NOTHING, so every refusal below sits beside a
-- FIX assertion showing there was a real answer to withhold, and beside a seat that still receives
-- it. The three FIX assertions are taken with the JWT claims CLEARED, which is this file's
-- service-side view: that is also the path the three demo seeds use, so FIX-01 and FIX-02 double as
-- the proof that dom114 did not break them.
--
-- `set local role postgres` IS NOT A SESSION WITH NO END USER, and the whole file turns on it.
-- tests.authenticate_as sets request.jwt.claims, `set local role` does not clear them, so auth.uid()
-- survives a switch back to postgres and the gate still fires. Where this file wants the
-- service-side path it says `select set_config('request.jwt.claims', null, true)` and means it.
-- rol_membership_authority.test.sql's PSN-03 is the assertion that was built on the other reading
-- and now names its account.
--
-- RED ON THE OLD SCHEMA, MEASURED TWO WAYS (rule 12), on copies of the clean-room database dom114
-- went green on.
--
--   THE CONTROL · dom114's three signatures with dom114's three GATES STRIPPED and dom087's own
--   trz_customer_detail put back, and nothing else changed. 16 of the 39 go red:
--     DRIFT-01 02 03 04 07 08 · CFG-01 02 03 04 · DEP-01 02 03 04   fourteen refusals that did
--                                                                    not happen
--     SCR-03 SCR-05                                                 the view-only seat handed the
--                                                                    erasure block: an object of
--                                                                    counts where a null belongs,
--                                                                    and the counts enumerated in
--                                                                    the refusal sentence
--   The other 23 stay green, which matters as much: SCR-01, SCR-02, SCR-04 and SCR-06 among them,
--   so no positive assertion in this file passes BECAUSE of a gate, and section 4 is measured to
--   change only what it claims to change on management's own page.
--
--   THE FULL ROLLBACK · the three pre-dom114 definitions, which is what dom114's header tells an
--   operator to run. The suite does not report 13 failures there, it ABORTS at FIX-01 with
--   `function public.trz_persona_role_drift(uuid) does not exist`, because the old census takes no
--   argument at all. True, and a weaker statement than the control's, which is why the control is
--   the one quoted. OVL-01 and OVL-02 are the two assertions that exist for that difference.
--
-- Runs before the demo seed; every fixture below is its own.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(39);

select tests.create_supabase_user('dg_owner',      'dg_owner@test.com');
select tests.create_supabase_user('dg_mgmt',       'dg_mgmt@test.com');
select tests.create_supabase_user('dg_ops',        'dg_ops@test.com');
select tests.create_supabase_user('dg_driver',     'dg_driver@test.com');
select tests.create_supabase_user('dg_plain',      'dg_plain@test.com');
select tests.create_supabase_user('dg_leaver',     'dg_leaver@test.com');
select tests.create_supabase_user('dg_other',      'dg_other@test.com');
select tests.create_supabase_user('dg_othermgmt',  'dg_othermgmt@test.com');
select tests.create_supabase_user('dg_otherplain', 'dg_otherplain@test.com');
select tests.create_supabase_user('dg_cust',       'dg_cust@test.com');
select tests.create_supabase_user('dg_othercust',  'dg_othercust@test.com');
set local role postgres;

-- TEAM accounts, never personal ones: trz_may_see is true when account = auth.uid(), so on a
-- personal account every permission assertion here would pass for the wrong reason.
select public.create_team_account('DgTeam'::text,  tests.get_supabase_uid('dg_owner'));
select public.create_team_account('DgOther'::text, tests.get_supabase_uid('dg_other'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('dg_owner'),      makerkit.get_account_id_by_slug('dgteam'),  'owner'),
  -- lsp_management holds all three permissions this file gates on (dom061): members.manage,
  -- roles.manage, customers.view, customers.manage, and tenant_settings.manage from dom075.
  (tests.get_supabase_uid('dg_mgmt'),       makerkit.get_account_id_by_slug('dgteam'),  'lsp_management'),
  -- lsp_operations_manager holds customers.view and NEITHER of the other two. It is this file's
  -- most useful seat: same tenant, same rows, entitled to one of the three functions and not to
  -- the other two, so a blanket "any member may" fix would fail CFG-02 and DRIFT-03.
  (tests.get_supabase_uid('dg_ops'),        makerkit.get_account_id_by_slug('dgteam'),  'lsp_operations_manager'),
  (tests.get_supabase_uid('dg_driver'),     makerkit.get_account_id_by_slug('dgteam'),  'lsp_driver'),
  -- `member` has no domestic persona mapping at all, which is what makes the census non-empty
  -- below without touching accounts_memberships after the fact (dom062's trigger accepts it, and
  -- plt_persona_role_binding.test.sql's TRG-04 is the assertion that says so).
  (tests.get_supabase_uid('dg_plain'),      makerkit.get_account_id_by_slug('dgteam'),  'member'),
  (tests.get_supabase_uid('dg_leaver'),     makerkit.get_account_id_by_slug('dgteam'),  'lsp_management'),
  (tests.get_supabase_uid('dg_other'),      makerkit.get_account_id_by_slug('dgother'), 'owner'),
  (tests.get_supabase_uid('dg_othermgmt'),  makerkit.get_account_id_by_slug('dgother'), 'lsp_management'),
  (tests.get_supabase_uid('dg_otherplain'), makerkit.get_account_id_by_slug('dgother'), 'member')
on conflict (user_id, account_id) do nothing;

-- ── fixtures · the handset identities, one DRIFTED on each tenant ────────────────────────────
-- persona comes from dom062's own mapping wherever there is one, so the trigger is satisfied by
-- construction rather than by a typed list.
insert into public.field_personas (account_id, user_id, persona, display_name)
select m.account_id, m.user_id, public.trz_persona_for_role(m.account_role), v.display_name
  from (values ('dg_mgmt',   'Dg Mgmt'),
               ('dg_ops',    'Dg Ops'),
               ('dg_driver', 'Dg Driver')) v(ident, display_name)
  join public.accounts_memberships m
    on m.user_id = tests.get_supabase_uid(v.ident) and m.account_id = makerkit.get_account_id_by_slug('dgteam');
-- THE DRIFT. A persona on a seat whose platform role maps to nothing, so its authorisation rests
-- on the demo value alone. One on each tenant, because DRIFT-06's claim is that our census shows
-- ours and not theirs, and that is empty talk if theirs has nothing in it.
insert into public.field_personas (account_id, user_id, persona, display_name) values
  (makerkit.get_account_id_by_slug('dgteam'),  tests.get_supabase_uid('dg_plain'),      'operations', 'Dg Plain'),
  (makerkit.get_account_id_by_slug('dgother'), tests.get_supabase_uid('dg_otherplain'), 'operations', 'Dg Other Plain');

-- ── fixtures · a customer with something billed against it, on each tenant ───────────────────
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code) values
  (makerkit.get_account_id_by_slug('dgteam'),  tests.get_supabase_uid('dg_cust'),      'Dg Traded',       'DG-TRADED'),
  (makerkit.get_account_id_by_slug('dgother'), tests.get_supabase_uid('dg_othercust'), 'Dg Other Traded', 'DG-OTHER');
insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
                                  status, origin_state, destination_state, chargeable_weight)
select makerkit.get_account_id_by_slug('dgteam'), 'BLIS/MAA/26/940001', id, 'Dg Consignor', 'Dg Consignee',
       'pod_received', 'Tamil Nadu', 'Karnataka', 100
  from public.customer_relationships where customer_code = 'DG-TRADED';
insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
                                  status, origin_state, destination_state, chargeable_weight)
select makerkit.get_account_id_by_slug('dgother'), 'BLIS/MAA/26/940002', id, 'Dg Other Consignor', 'Dg Other Consignee',
       'pod_received', 'Karnataka', 'Tamil Nadu', 50
  from public.customer_relationships where customer_code = 'DG-OTHER';
-- one row on the CASCADE side of the object too, so DEP-05 asserts a count that something produced
-- rather than a zero that an empty fixture would also give.
insert into public.customer_tax_identities
  (account_id, customer_id, legal_name, gstin, pan, billing_address, billing_city, billing_pin, state_of_supply)
select makerkit.get_account_id_by_slug('dgteam'), id, 'Dg Traded Private Limited',
       '33AAACZ7777Z1ZK', 'AAACZ7777Z', '4 Probe Road, Chennai', 'Chennai', '600002', 'Tamil Nadu'
  from public.customer_relationships where customer_code = 'DG-TRADED';

-- ── fixtures · configuration, written by two people, one of whom then LEAVES ─────────────────
select makerkit.authenticate_as('dg_mgmt');
select public.trz_set_tenant_config(makerkit.get_account_id_by_slug('dgteam'), 'gst.gsp', '"clear-tax"'::jsonb);
select makerkit.authenticate_as('dg_leaver');
select public.trz_set_tenant_config(makerkit.get_account_id_by_slug('dgteam'), 'ar.credit_days', '45'::jsonb);
select makerkit.authenticate_as('dg_othermgmt');
select public.trz_set_tenant_config(makerkit.get_account_id_by_slug('dgother'), 'gst.gsp', '"other-tax"'::jsonb);
set local role postgres;
select set_config('request.jwt.claims', null, true);
-- dg_leaver walks out, leaving their uuid on a configuration row the screen still has to label.
delete from public.accounts_memberships
 where user_id = tests.get_supabase_uid('dg_leaver') and account_id = makerkit.get_account_id_by_slug('dgteam');

-- ── FIX · there is a real answer here to withhold ────────────────────────────────────────────
-- Taken with the claims cleared, which is both this file's service-side view and the path
-- scripts/seed-demo-{rol,plt,flt}.sql take when they assert this census is empty after seeding.
select cmp_ok((select count(*) from public.trz_persona_role_drift(makerkit.get_account_id_by_slug('dgteam'))), '>=', 1::bigint,
  'FIX-01: our tenant has a seat resting on the demo persona alone, so a zero below is a refusal and not an empty census');
select cmp_ok((select count(*) from public.trz_persona_role_drift(makerkit.get_account_id_by_slug('dgother'))), '>=', 1::bigint,
  'FIX-02: and so does the OTHER tenant, which is what makes DRIFT-06 worth asserting');
-- `dg_mgmt` and not `Dg Mgmt`: dom075 reads the PERSONAL ACCOUNT name first and falls back to the
-- field persona's display_name, and the platform gives every auth.users row a personal account
-- named from its identifier, so the first branch answers for every seat in this file. That is also
-- the branch the product hits, because a configuration writer is a signed-in human. The fallback is
-- dom075's and dom114 does not touch it.
select is(public.trz_config_actor(tests.get_supabase_uid('dg_mgmt')), 'dg_mgmt',
  'FIX-03: trz_config_actor does put a name to a uuid, so a refusal below is the gate and not a missing account row');
select is((public.trz_customer_dependents(makerkit.get_account_id_by_slug('dgteam'),
            (select id from public.customer_relationships where customer_code='DG-TRADED'))->>'shipments')::int, 1,
  'FIX-04: and one shipment stands against erasing our customer, so a refusal below withholds a real count');
select is((select updated_by from public.tenant_config
            where account_id = makerkit.get_account_id_by_slug('dgteam') and key = 'ar.credit_days'),
  tests.get_supabase_uid('dg_leaver'),
  'FIX-05: a configuration row carries the uuid of somebody who is NO LONGER a member of the account - the case CFG-06 exists for');

-- ── OVL · one function of that name, not two ─────────────────────────────────────────────────
-- dom112's lesson: `create or replace f(a default x)` over f() leaves BOTH, and every existing
-- zero-argument call then fails with `is not unique`. The drop in dom114 is what prevents it, and
-- this is the assertion that fails the day somebody removes the drop.
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = 'trz_persona_role_drift'), 1,
  'OVL-01: exactly ONE public.trz_persona_role_drift exists, so no call of it can be ambiguous');
select lives_ok($$ select count(*) from public.trz_persona_role_drift() $$,
  'OVL-02: and a zero-argument call still resolves, to the defaulted p_account - which is what keeps the three seeds and plt_persona_role_binding working unchanged');

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- DRIFT · public.trz_persona_role_drift
-- ═════════════════════════════════════════════════════════════════════════════════════════════
select makerkit.authenticate_as('dg_driver');
select throws_ok($$ select * from public.trz_persona_role_drift(null) $$, '42501', null,
  'DRIFT-01: a driver asking for the census across every tenant is refused (before dom114 he was handed it, every operator''s mis-seated staff by name)');
select throws_ok($$ select * from public.trz_persona_role_drift(makerkit.get_account_id_by_slug('dgteam')) $$, '42501', null,
  'DRIFT-02: and refused his own tenant''s too, because reading who is mis-seated is a members.manage act');
select makerkit.authenticate_as('dg_ops');
select throws_ok($$ select * from public.trz_persona_role_drift(makerkit.get_account_id_by_slug('dgteam')) $$, '42501', null,
  'DRIFT-03: so is the operations desk, which holds customers.view on this very account - the gate is the PERMISSION and not membership');
select makerkit.authenticate_as('dg_mgmt');
select throws_ok($$ select * from public.trz_persona_role_drift(null) $$, '42501', null,
  'DRIFT-04: management must NAME an account; "every tenant" is not a thing a signed-in session may ask for');
select cmp_ok((select count(*) from public.trz_persona_role_drift(makerkit.get_account_id_by_slug('dgteam'))), '>=', 1::bigint,
  'DRIFT-05: for its own account it still gets the census it had before');
select is((select count(*)::int from public.trz_persona_role_drift(makerkit.get_account_id_by_slug('dgteam'))
            where account_id <> makerkit.get_account_id_by_slug('dgteam')), 0,
  'DRIFT-06: and not one row from any other tenant, which FIX-02 proves is not vacuous');
select makerkit.authenticate_as('dg_othermgmt');
select throws_ok($$ select * from public.trz_persona_role_drift(makerkit.get_account_id_by_slug('dgteam')) $$, '42501', null,
  'DRIFT-07: the other tenant''s management holds members.manage over THERE and is refused our account');
-- ANONYMOUS is not "no end user". PostgREST serves it with a role claim and no sub, so auth.uid()
-- is NULL for it as well, and hosted Supabase's default privileges can leave anon able to reach
-- public and EXECUTE the function. The clean room's own harness grants anon EXECUTE on every public
-- function at step 5 and withholds USAGE on the schema, which would make this pass for the wrong
-- reason (permission denied is also 42501), so usage is granted HERE, inside the transaction that
-- rolls back, and the MESSAGE is matched: it must be the function's own refusal.
set local role postgres;
select set_config('request.jwt.claims', null, true);
grant usage on schema public to anon;
grant execute on function public.trz_persona_role_drift(uuid) to anon;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_like($$ select * from public.trz_persona_role_drift(null) $$, 'Name an account%',
  'DRIFT-08: an ANONYMOUS caller, given the access hosted defaults would give it, gets the function''s own refusal and not the all-tenant census');
-- and a session with NO end user still reads across tenants, which is what the seeds rely on
set local role postgres;
select set_config('request.jwt.claims', null, true);
select is((select count(distinct account_id)::int from public.trz_persona_role_drift(null)
            where account_id in (makerkit.get_account_id_by_slug('dgteam'), makerkit.get_account_id_by_slug('dgother'))), 2,
  'DRIFT-09: with no end user in the session the census across both tenants is still available, which is what the three demo seeds assert the emptiness of');

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- CFG · public.trz_config_actor
-- ═════════════════════════════════════════════════════════════════════════════════════════════
select makerkit.authenticate_as('dg_driver');
select throws_ok(
  format($q$ select public.trz_config_actor(%L::uuid) $q$, tests.get_supabase_uid('dg_mgmt')),
  '42501', null,
  'CFG-01: a driver cannot put a name to a colleague''s uuid - before dom114 this named ANY user on the database');
select throws_ok(
  format($q$ select public.trz_config_actor(%L::uuid) $q$, tests.get_supabase_uid('dg_othermgmt')),
  '42501', null,
  'CFG-02: nor another tenant''s staff, which is the disclosure that mattered');
select makerkit.authenticate_as('dg_ops');
select throws_ok(
  format($q$ select public.trz_config_actor(%L::uuid) $q$, tests.get_supabase_uid('dg_mgmt')),
  '42501', null,
  'CFG-03: and neither can the operations desk on its OWN colleague: naming a configuration actor is a tenant_settings.manage act, and ops does not hold it (dom075 gave it to three roles)');
select makerkit.authenticate_as('dg_othermgmt');
select throws_ok(
  format($q$ select public.trz_config_actor(%L::uuid) $q$, tests.get_supabase_uid('dg_mgmt')),
  '42501', null,
  'CFG-04: the other tenant''s management holds tenant_settings.manage over THERE, and is still refused our author''s name');
select makerkit.authenticate_as('dg_mgmt');
select is((select public.trz_config_actor(tests.get_supabase_uid('dg_mgmt'))), 'dg_mgmt',
  'CFG-05: our management still gets the name, which is the whole content of the configuration screen''s "changed by" column');
select is((select public.trz_config_actor(null)), null,
  'CFG-06: a NULL actor is still NULL and not a refusal - dom075 defines that as "a write with no auth.uid()" and the screen renders it "system"');
select is((select public.trz_config_actor(tests.get_supabase_uid('dg_leaver'))), 'dg_leaver',
  'CFG-07: and the colleague who wrote a row and then LEFT is still nameable, because the authorship half of the rule outlives the membership half. Without it the whole screen would raise over one departed person');
select cmp_ok((select count(*) from jsonb_array_elements(
                 public.trz_tenant_settings(makerkit.get_account_id_by_slug('dgteam')) -> 'rows') r
                where r ->> 'updated_by_name' is not null), '>=', 2::bigint,
  'CFG-08: end to end, the real screen: trz_tenant_settings still puts a name beside both written rows, the present colleague''s and the departed one''s');
select is((select updated_by_name from public.trz_set_tenant_config(
             makerkit.get_account_id_by_slug('dgteam'), 'invoice.format_label', '"DG"'::jsonb)), 'dg_mgmt',
  'CFG-09: and a write of a NEW key still names its own author in the RETURNING list, where a sub-select cannot see the row the same command just inserted - the case the membership half of the rule exists for');
-- the assumption the "no personal-account clause" decision rests on, pinned rather than remembered
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('trz_tenant_settings','trz_set_tenant_config','trz_unset_tenant_config')
              and pg_get_functiondef(p.oid) like '%trz_has_any(p_account%'), 3,
  'CFG-10: all three dom077 entry points gate on trz_has_any and not trz_may_see, so a personal-account tenant never reaches trz_config_actor and dom114 deliberately carries no personal-account clause. The day one moves to trz_may_see, this fails and the clause has to be added');

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- DEP · public.trz_customer_dependents
-- ═════════════════════════════════════════════════════════════════════════════════════════════
select makerkit.authenticate_as('dg_driver');
select throws_ok(
  format($q$ select public.trz_customer_dependents(%L::uuid, (select id from public.customer_relationships where customer_code='DG-TRADED')) $q$,
         makerkit.get_account_id_by_slug('dgteam')),
  '42501', null,
  'DEP-01: a driver cannot count what has been billed to his own tenant''s customer');
select throws_ok(
  format($q$ select public.trz_customer_dependents(%L::uuid, (select id from public.customer_relationships where customer_code='DG-OTHER')) $q$,
         makerkit.get_account_id_by_slug('dgother')),
  '42501', null,
  'DEP-02: and pointed at ANOTHER tenant''s account and customer he is refused as well - before dom114 both arguments were his to choose');
select makerkit.authenticate_as('dg_othermgmt');
select throws_ok(
  format($q$ select public.trz_customer_dependents(%L::uuid, (select id from public.customer_relationships where customer_code='DG-TRADED')) $q$,
         makerkit.get_account_id_by_slug('dgteam')),
  '42501', null,
  'DEP-03: the other tenant''s management holds customers.manage over THERE and cannot count our billing');
-- THE FOUNDER'S NARROWING, and the assertion that states it plainly. The operations desk holds
-- customers.view on this very account and may read the customer; the counts are the ERASURE
-- question, erasure is a customers.manage act, and it may not read those.
select makerkit.authenticate_as('dg_ops');
select throws_ok(
  format($q$ select public.trz_customer_dependents(%L::uuid, (select id from public.customer_relationships where customer_code='DG-TRADED')) $q$,
         makerkit.get_account_id_by_slug('dgteam')),
  '42501', null,
  'DEP-04: and so is the operations desk on its OWN account''s customer: it holds customers.view, the counts need customers.manage');
select makerkit.authenticate_as('dg_mgmt');
select is((public.trz_customer_dependents(makerkit.get_account_id_by_slug('dgteam'),
            (select id from public.customer_relationships where customer_code='DG-TRADED'))->>'shipments')::int, 1,
  'DEP-05: the seat that legitimately uses it, management, gets the same count it got before');
select is((public.trz_customer_dependents(makerkit.get_account_id_by_slug('dgteam'),
            (select id from public.customer_relationships where customer_code='DG-TRADED'))->'would_cascade'->>'tax_identity')::int, 1,
  'DEP-06: and the full object with it, including the GST identity on the CASCADE side that would vanish into a delete rather than refuse it');

-- ── SCREEN · what the narrowing does to the customer detail page, both seats ──────────────────
select is(((public.trz_customer_detail(makerkit.get_account_id_by_slug('dgteam'),
             (select id from public.customer_relationships where customer_code='DG-TRADED'))
            -> 'dependents' ->> 'shipments'))::int, 1,
  'SCR-01: end to end, the real screen: management''s customer page still carries the erasure block');
select makerkit.authenticate_as('dg_ops');
select is((public.trz_customer_detail(makerkit.get_account_id_by_slug('dgteam'),
            (select id from public.customer_relationships where customer_code='DG-TRADED'))
           -> 'customer' ->> 'customer_code'), 'DG-TRADED',
  'SCR-02: and the view-only seat''s page still DRAWS. Narrowing the counts without this would have turned an entitled seat''s screen into a 42501, which is why dom114 re-defines trz_customer_detail at all');
select is(jsonb_typeof(public.trz_customer_detail(makerkit.get_account_id_by_slug('dgteam'),
            (select id from public.customer_relationships where customer_code='DG-TRADED')) -> 'dependents'), 'null',
  'SCR-03: with `dependents` a JSON null - the key is PRESENT and its value is null, not an object of zeros. Zeros would say "this customer has never traded", which is a different claim and here a false one');
select is((public.trz_customer_detail(makerkit.get_account_id_by_slug('dgteam'),
            (select id from public.customer_relationships where customer_code='DG-TRADED')) ->> 'can_manage'), 'false',
  'SCR-04: and can_manage false, which is the field Customers.tsx already keyed its Delete button off, so no button is offered for an action the page can no longer describe');
select is((public.trz_customer_detail(makerkit.get_account_id_by_slug('dgteam'),
            (select id from public.customer_relationships where customer_code='DG-TRADED')) ->> 'erasure_refusal'),
  'A customer is deactivated, never erased.',
  'SCR-05: and the refusal still states the RULE, without enumerating what it cannot read. The rule is true for every seat; only the count of what stands in the way is a customers.manage fact');
select isnt((public.trz_customer_detail(makerkit.get_account_id_by_slug('dgteam'),
              (select id from public.customer_relationships where customer_code='DG-TRADED')) ->> 'erasable'), null,
  'SCR-06: and `erasable` is still answered, because it is false for everybody: a statement about the product, not about the caller');

-- The trigger is the path RLS does not reach, and it must still refuse with its own error rather
-- than with the new gate's. A session with no end user is not asked, which is the reason it can.
set local role postgres;
select set_config('request.jwt.claims', null, true);
select throws_ok(
  $q$ delete from public.customer_relationships where customer_code = 'DG-TRADED' $q$,
  '2BP01', null,
  'DEP-07: the no-hard-delete trigger still refuses a service-side delete with dependent_objects_still_exist, not with 42501 - it reads the TRUE count as the owner, which is why dom085 made the function DEFINER in the first place');

select * from finish();
ROLLBACK;
