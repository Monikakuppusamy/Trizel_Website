-- ============================================================================================
-- AT-PLTX-008 · TRZ-CFG · tenant configuration: the account boundary, the write gate,
--                         and the placeholder banner · pgTAP
-- ============================================================================================
-- Three claims, and each one was FALSE before migrations 074-077:
--
--  1. WRITING configuration is management-only. Measured before: `public.tenant_config`
--     (migration 002) carried the four-verb tenant template and nothing else, so
--     `has_role_on_account` was the whole test and ANY member of the account could rewrite
--     `lr.number_format`, a volumetric divisor, or the supplier GSTIN that goes on the tax
--     invoice. The driver seat could do it from a handset.
--
--  2. The supplier identity is PRODUCT configuration, not a demo seed. Measured before: the
--     ten `supplier.*` rows existed only as literal INSERTs in scripts/seed-demo-fin.sql, on
--     one account. A second tenant received divisors (004) and finance policy (011), because
--     those are functions in migrations, and received no letterhead at all.
--
--  3. The red placeholder banner cannot be cleared by flipping a flag. Measured before:
--     `supplier.identifiers_verified` had no relationship to the stored values, so setting it
--     true removed the banner from a rendered tax invoice still carrying 33AAACB0000B1Z9.
--     BAN-03 is that exact scenario, and it is the assertion this suite exists for.
--
-- READS ARE DELIBERATELY NOT GATED and WR-01 says so out loud: every service in the build
-- resolves configuration under the caller's own session, so a driver who cannot read a divisor
-- cannot compute a chargeable weight at the door. The gate is on CHANGING it. What reads must
-- still be true is the ACCOUNT boundary, which is the ISO block.
--
-- FIXTURES run as postgres (service-side setup); ASSERTIONS run as the authenticated users.
-- Runs before the demo seed; every fixture below is its own.
-- ============================================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(53);

select tests.create_supabase_user('cfg_owner',  'cfg_owner@test.com');
select tests.create_supabase_user('cfg_mgmt',   'cfg_mgmt@test.com');
select tests.create_supabase_user('cfg_ops',    'cfg_ops@test.com');
select tests.create_supabase_user('cfg_accts',  'cfg_accts@test.com');
select tests.create_supabase_user('cfg_driver', 'cfg_driver@test.com');
select tests.create_supabase_user('cfg_member', 'cfg_member@test.com');
select tests.create_supabase_user('cfg_other',  'cfg_other@test.com');
set local role postgres;

select public.create_team_account('CfgTeam'::text,  tests.get_supabase_uid('cfg_owner'));
select public.create_team_account('CfgOther'::text, tests.get_supabase_uid('cfg_other'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('cfg_owner'),  makerkit.get_account_id_by_slug('cfgteam'),  'owner'),
  (tests.get_supabase_uid('cfg_mgmt'),   makerkit.get_account_id_by_slug('cfgteam'),  'lsp_management'),
  (tests.get_supabase_uid('cfg_ops'),    makerkit.get_account_id_by_slug('cfgteam'),  'lsp_operations_manager'),
  (tests.get_supabase_uid('cfg_accts'),  makerkit.get_account_id_by_slug('cfgteam'),  'lsp_accounts'),
  (tests.get_supabase_uid('cfg_driver'), makerkit.get_account_id_by_slug('cfgteam'),  'lsp_driver'),
  (tests.get_supabase_uid('cfg_member'), makerkit.get_account_id_by_slug('cfgteam'),  'member'),
  (tests.get_supabase_uid('cfg_other'),  makerkit.get_account_id_by_slug('cfgother'), 'owner')
on conflict (user_id, account_id) do nothing;

-- ── 0 · STRUCTURAL · the two policy layers, side by side ────────────────────────────────────
select is((select count(*)::int from pg_policies
            where schemaname='public' and tablename='tenant_config' and permissive='PERMISSIVE'), 4,
  'ST-01: migration 002''s four-verb tenant template is untouched - 075 ANDs onto it, it does not replace it');
select is((select count(*)::int from pg_policies
            where schemaname='public' and tablename='tenant_config' and permissive='RESTRICTIVE' and policyname not like '%\_outside\_party\_%'), 3,
  'ST-02: and there are exactly 3 RESTRICTIVE policies - insert, update, delete (not counting dom150''s outside-party containment, which is on every domestic tenant table and is not part of this lane''s gate)');
select is((select count(*)::int from pg_policies
            where schemaname='public' and tablename='tenant_config' and permissive='RESTRICTIVE' and cmd='SELECT' and policyname not like '%\_outside\_party\_%'), 0,
  'ST-03: and NONE on select. Reading configuration is open to every seat on the account by decision (every service resolves config under the caller''s own session); this assertion fails the day somebody closes it, and they should delete it and say why');
select ok((select count(*)::int from pg_trigger
            where tgrelid='public.tenant_config'::regclass and tgname='trz_tenant_config_stamp_trg') = 1,
  'ST-04: the audit stamp trigger is on the table (074)');
select ok((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace
            where n.nspname='public' and c.relname='tenant_config'),
  'ST-05: RLS is enabled on tenant_config');

-- ── 1 · FIXTURES · the supplier identity a SECOND tenant gets on day one ────────────────────
select is(public.seed_default_supplier_identity(makerkit.get_account_id_by_slug('cfgteam')), 12,
  'FX-01: seed_default_supplier_identity writes the 12 supplier rows - 10 identity fields, the verified flag, and the placeholder marker. A count, deliberately, so a key added without a decision fails here');
select is(public.seed_default_supplier_identity(makerkit.get_account_id_by_slug('cfgteam')), 0,
  'FX-02: and it is idempotent - a second call changes nothing');
select is(public.seed_default_supplier_identity(makerkit.get_account_id_by_slug('cfgother')), 12,
  'FX-03: the OTHER tenant gets its own identity from the same function. Before migration 076 this was ten literals in a demo seed for one account, and tenant two got nothing');
select is((select value #>> '{}' from public.tenant_config
            where account_id=makerkit.get_account_id_by_slug('cfgteam') and key='supplier.gstin'),
  '33AAACB0000B1Z9',
  'FX-04: the seeded GSTIN is the INVENTED placeholder. It is asserted rather than avoided: this suite is what stops it quietly becoming a different invented number');
select is((select value #>> '{}' from public.tenant_config
            where account_id=makerkit.get_account_id_by_slug('cfgteam') and key='supplier.identifiers_verified'),
  'false',
  'FX-05: identifiers_verified is FALSE on a fresh tenant. An unconfigured tenant must warn on every document, never stay silent');

-- Ordinary configuration to isolate and to refuse writes against.
select public.seed_default_tenant_config(makerkit.get_account_id_by_slug('cfgteam'));
select public.seed_default_tenant_config(makerkit.get_account_id_by_slug('cfgother'));

-- ── 2 · THE ACCOUNT BOUNDARY · configuration reads stop at the tenant ───────────────────────
select makerkit.authenticate_as('cfg_mgmt');
select cmp_ok((select count(*)::int from public.tenant_config), '>', 10,
  'ISO-01: management on CfgTeam reads its own configuration - an absence proved by an empty table is not a proof');
select is((select count(*)::int from public.tenant_config
            where account_id = makerkit.get_account_id_by_slug('cfgother')), 0,
  'ISO-02: ...and NOT ONE row belonging to the other tenant, though the rows exist and FX-03 created them');
select is((select (public.trz_supplier_identity(makerkit.get_account_id_by_slug('cfgother')) ->> 'gstin')), null,
  'ISO-03: trz_supplier_identity is SECURITY INVOKER, so asking it about another account returns an empty block rather than that account''s GSTIN');
select ok((public.trz_supplier_identity(makerkit.get_account_id_by_slug('cfgother')) ->> 'is_configured')::boolean = false,
  'ISO-04: ...and reports that account as not configured, which is what "no rows visible" honestly looks like');
select throws_ok(
  format($q$ select public.trz_tenant_settings(%L::uuid) $q$, makerkit.get_account_id_by_slug('cfgother')),
  '42501', null,
  'ISO-05: the settings read refuses another account by name, rather than answering with an empty page');
select lives_ok(
  format($q$ update public.tenant_config set value='9999'::jsonb
              where account_id=%L and key='volumetric_divisor.AIR_A2A' $q$, makerkit.get_account_id_by_slug('cfgother')),
  'ISO-06: an UPDATE aimed at the other tenant does not error - RLS filters the rows, which is why the next assertion is the one that matters');
-- Measured as postgres, deliberately. From the management seat the row is not merely unchanged, it
-- is INVISIBLE, so a NULL there would prove isolation and say nothing about whether the write was
-- refused. The first draft asserted it from the authenticated session and read NULL, which looked
-- like a pass for the wrong reason.
set local role postgres;
select is((select value #>> '{}' from public.tenant_config
            where account_id=makerkit.get_account_id_by_slug('cfgother') and key='volumetric_divisor.AIR_A2A'),
  '6000',
  'ISO-07: ...and it changed NOTHING. Read as postgres, where the row is actually visible, the other tenant''s divisor is still 6000');
select makerkit.authenticate_as('cfg_mgmt');
select throws_ok(
  format($q$ insert into public.tenant_config (account_id, key, value) values (%L, 'cfg.smuggled', '"x"'::jsonb) $q$,
         makerkit.get_account_id_by_slug('cfgother')),
  '42501', null,
  'ISO-08: and an INSERT onto the other tenant is refused outright');

-- ── 3 · THE WRITE GATE · who may change configuration, and who may only read it ─────────────
select makerkit.authenticate_as('cfg_driver');
select is((select value #>> '{}' from public.tenant_config
            where account_id=makerkit.get_account_id_by_slug('cfgteam') and key='volumetric_divisor.AIR_A2A'),
  '6000',
  'WR-01: a DRIVER still READS the divisor. This is the assertion that stops the rest being a lockout: a driver who cannot resolve a divisor cannot compute a chargeable weight at the door');
select lives_ok(
  format($q$ update public.tenant_config set value='1'::jsonb
              where account_id=%L and key='volumetric_divisor.AIR_A2A' $q$, makerkit.get_account_id_by_slug('cfgteam')),
  'WR-02: a driver''s UPDATE of the divisor does not raise - the restrictive policy filters rows on UPDATE');
select is((select value #>> '{}' from public.tenant_config
            where account_id=makerkit.get_account_id_by_slug('cfgteam') and key='volumetric_divisor.AIR_A2A'),
  '6000',
  'WR-03: ...and the divisor is UNCHANGED. Before migration 075 this row would now read 1, and every chargeable weight in the tenant with it');
select throws_ok(
  format($q$ insert into public.tenant_config (account_id, key, value) values (%L, 'lr.number_format', '"HACK/{seq6}"'::jsonb) $q$,
         makerkit.get_account_id_by_slug('cfgteam')),
  '42501', null,
  'WR-04: a driver cannot INSERT a configuration row');
select lives_ok(
  format($q$ delete from public.tenant_config where account_id=%L and key='volumetric_divisor.SEA' $q$,
         makerkit.get_account_id_by_slug('cfgteam')),
  'WR-05: a driver''s DELETE does not raise either');
select ok(exists (select 1 from public.tenant_config
                   where account_id=makerkit.get_account_id_by_slug('cfgteam') and key='volumetric_divisor.SEA'),
  'WR-06: ...and the row is still there');
select throws_ok(
  format($q$ select * from public.trz_set_tenant_config(%L::uuid, 'invoice.format_label', '"HACKED"'::jsonb) $q$,
         makerkit.get_account_id_by_slug('cfgteam')),
  '42501', 'You need tenant_settings.manage on this account to change ''invoice.format_label''.',
  'WR-07: and the settings function refuses him with a sentence naming the permission, not a policy error');

select makerkit.authenticate_as('cfg_ops');
select throws_ok(
  format($q$ select * from public.trz_set_tenant_config(%L::uuid, 'invoice.format_label', '"OPS"'::jsonb) $q$,
         makerkit.get_account_id_by_slug('cfgteam')),
  '42501', null,
  'WR-08: the OPERATIONS MANAGER is refused too. settings.manage is not seniority - the ops desk holds shipments.manage, rate_cards.edit and notifications.manage and still may not change what the tenant IS');

select makerkit.authenticate_as('cfg_accts');
select throws_ok(
  format($q$ select * from public.trz_set_tenant_config(%L::uuid, 'ar.credit_days', '90'::jsonb) $q$,
         makerkit.get_account_id_by_slug('cfgteam')),
  '42501', null,
  'WR-09: and so is the ACCOUNTS desk, on the payment term it works with every day');

select makerkit.authenticate_as('cfg_mgmt');
select is((select value #>> '{}' from public.trz_set_tenant_config(
             makerkit.get_account_id_by_slug('cfgteam'), 'invoice.format_label', '"CONSOLIDATED"'::jsonb)),
  'CONSOLIDATED',
  'WR-10: MANAGEMENT sets it, and the function returns what landed');
select is((select value #>> '{}' from public.tenant_config
            where account_id=makerkit.get_account_id_by_slug('cfgteam') and key='invoice.format_label'),
  'CONSOLIDATED',
  'WR-11: ...and the row in the table agrees');
select ok(public.trz_unset_tenant_config(makerkit.get_account_id_by_slug('cfgteam'), 'invoice.format_label'),
  'WR-12: management removes it, so the registered default applies again');
select ok(not exists (select 1 from public.tenant_config
                       where account_id=makerkit.get_account_id_by_slug('cfgteam') and key='invoice.format_label'),
  'WR-13: ...and the row is gone');
select throws_ok(
  format($q$ select * from public.trz_set_tenant_config(%L::uuid, 'supplier.identity_placeholder', '{"gstin":"x"}'::jsonb) $q$,
         makerkit.get_account_id_by_slug('cfgteam')),
  '42501', null,
  'WR-14: the placeholder MARKER is refused even to management. Editable, it would be the one-click way to clear the red banner while still printing an invented GSTIN');
select throws_ok(
  format($q$ select public.trz_unset_tenant_config(%L::uuid, 'supplier.identity_placeholder') $q$,
         makerkit.get_account_id_by_slug('cfgteam')),
  '42501', null,
  'WR-15: and removing it is refused for the same reason - deleting the marker clears the banner without changing a single number');
select throws_ok(
  format($q$ select * from public.trz_set_tenant_config(%L::uuid, '  ', '"x"'::jsonb) $q$,
         makerkit.get_account_id_by_slug('cfgteam')),
  '23514', null,
  'WR-16: a blank key is refused as a bad request, not stored');

-- ── 4 · THE PLATFORM ROLE THIS DOES NOT CLAIM TO FIX ────────────────────────────────────────
-- Recorded rather than claimed away, in the shape plt_cost_visibility uses for public.locations:
-- an assertion that names a known state fails the day somebody changes it, and then they delete it.
select is((select array_agg(role::text order by role::text) from public.role_permissions
            where permission::text='tenant_settings.manage'),
  array['lsp_management','lsp_owner','owner']::text[],
  'MEM-01: exactly three roles hold tenant_settings.manage - the account owner, the LSP owner, and the domestic management role. The whole set, not a probe: a grant added by a later migration fails here');
select cmp_ok((select count(*)::int from public.role_permissions where permission::text='settings.manage'), '>=', 10,
  'MEM-02: and the PLATFORM''s older settings.manage is held by ten or more roles - this is the measurement that made migration 074 necessary, and it is asserted so the reason survives the decision');
select cmp_ok((select count(*)::int from public.role_permissions
                where permission::text='settings.manage' and role::text in ('vendor','subcontractor','member')), '>=', 3,
  'MEM-03: including `vendor`, `subcontractor` and the generic `member`. A screen gated on settings.manage and labelled management-only would have been a decoration, however clearly it was labelled');

-- ── 5 · THE AUDIT STAMP ─────────────────────────────────────────────────────────────────────
select is((select updated_by from public.tenant_config
            where account_id=makerkit.get_account_id_by_slug('cfgteam') and key='supplier.gstin'), null,
  'AUD-01: a row written by the seed function carries a NULL actor. A migration is not a person and the trigger does not invent one');
select isnt((select updated_at from public.trz_set_tenant_config(
             makerkit.get_account_id_by_slug('cfgteam'), 'gst.gsp', '"clear-tax"'::jsonb)), null,
  'AUD-02: a management write returns the instant it landed');
select is((select updated_by from public.tenant_config
            where account_id=makerkit.get_account_id_by_slug('cfgteam') and key='gst.gsp'),
  tests.get_supabase_uid('cfg_mgmt'),
  'AUD-03: and the row records WHO. updated_by was NULL on every tenant_config row in the build before migration 074, because the column existed and nothing ever wrote it');
select cmp_ok((select updated_at from public.tenant_config
                where account_id=makerkit.get_account_id_by_slug('cfgteam') and key='gst.gsp'),
  '>',
  (select updated_at from public.tenant_config
    where account_id=makerkit.get_account_id_by_slug('cfgteam') and key='supplier.gstin'),
  'AUD-04: and updated_at moved on the row that changed, which `default now()` cannot do on an UPDATE');
select is(public.trz_config_actor(null), null,
  'AUD-05: an actorless row resolves to NULL rather than to a name nobody chose - the screen reads that as "system"');

-- ── 6 · THE BANNER · the four states, and the one that was reachable by accident ────────────
set local role postgres;
select ok((public.trz_supplier_identity(makerkit.get_account_id_by_slug('cfgteam')) ->> 'show_placeholder_banner')::boolean,
  'BAN-01: a freshly seeded tenant shows the placeholder banner on every generated document');
select is((public.trz_supplier_identity(makerkit.get_account_id_by_slug('cfgteam')) -> 'placeholder_fields'),
  '["cin", "gstin", "legal_name", "pan"]'::jsonb,
  'BAN-02: and it names WHICH fields are still the placeholder, rather than saying "something is wrong"');

-- THE ASSERTION THIS SUITE EXISTS FOR. Confirm the registrations without changing one digit.
update public.tenant_config set value='true'::jsonb
 where account_id=makerkit.get_account_id_by_slug('cfgteam') and key='supplier.identifiers_verified';
select ok((public.trz_supplier_identity(makerkit.get_account_id_by_slug('cfgteam')) ->> 'identifiers_verified')::boolean,
  'BAN-03: the flag is now TRUE...');
select ok((public.trz_supplier_identity(makerkit.get_account_id_by_slug('cfgteam')) ->> 'show_placeholder_banner')::boolean,
  'BAN-04: ...AND THE BANNER IS STILL THERE. Before migration 076 this single UPDATE took the red strip off a rendered tax invoice carrying 33AAACB0000B1Z9, AAACB0000B and U63090TN2026PTC000000');

-- Real-looking registrations, confirmation withdrawn: still a banner.
update public.tenant_config set value='false'::jsonb
 where account_id=makerkit.get_account_id_by_slug('cfgteam') and key='supplier.identifiers_verified';
update public.tenant_config set value='"33ZZZZZ9999Z9Z9"'::jsonb
 where account_id=makerkit.get_account_id_by_slug('cfgteam') and key='supplier.gstin';
update public.tenant_config set value='"ZZZZZ9999Z"'::jsonb
 where account_id=makerkit.get_account_id_by_slug('cfgteam') and key='supplier.pan';
update public.tenant_config set value='"U63090TN2026PTC999999"'::jsonb
 where account_id=makerkit.get_account_id_by_slug('cfgteam') and key='supplier.cin';
update public.tenant_config set value='"Broekman Logistics India Private Limited"'::jsonb
 where account_id=makerkit.get_account_id_by_slug('cfgteam') and key='supplier.legal_name';
select ok(not (public.trz_supplier_identity(makerkit.get_account_id_by_slug('cfgteam')) ->> 'is_placeholder')::boolean,
  'BAN-05: with all four identity fields changed, the tenant no longer matches its recorded placeholder');
select ok((public.trz_supplier_identity(makerkit.get_account_id_by_slug('cfgteam')) ->> 'show_placeholder_banner')::boolean,
  'BAN-06: ...and the banner is STILL there, because nobody has confirmed the new numbers. docConfig''s original argument, kept: a value match alone would pass the moment somebody typed a different invented number');

update public.tenant_config set value='true'::jsonb
 where account_id=makerkit.get_account_id_by_slug('cfgteam') and key='supplier.identifiers_verified';
select ok(not (public.trz_supplier_identity(makerkit.get_account_id_by_slug('cfgteam')) ->> 'show_placeholder_banner')::boolean,
  'BAN-07: changed AND confirmed, and only then, the banner comes off. Two conditions, both required');

select ok((public.trz_supplier_identity(tests.get_supabase_uid('cfg_owner')) ->> 'show_placeholder_banner')::boolean,
  'BAN-08: a tenant with NO supplier rows at all still gets the banner - unconfigured warns, it does not stay silent');
select ok(not (public.trz_supplier_identity(tests.get_supabase_uid('cfg_owner')) ->> 'is_configured')::boolean,
  'BAN-09: ...and reports itself unconfigured, which is a different sentence from "still the placeholder"');

-- ── 7 · THE SEED FUNCTION IS NOT A WRITE BYPASS ────────────────────────────────────────────
-- CORRECTED 23 Aug (TRZ-RDY measured it, dom097 closed it): 004 and 011 are INVOKER, not DEFINER.
-- seed_default_supplier_identity WAS the only DEFINER of the four and is now INVOKER too, so
-- migration 075's tenant_settings.manage gate decides for all of them. What this comment used to
-- say about 004 and 011 was simply wrong, and the assertion below passed anyway because every key
-- already existed so no row ever reached the policy. Original line follows, kept for the record:
-- seed_default_supplier_identity is SECURITY DEFINER, like seed_default_tenant_config (004) and
-- seed_default_finance_config (011) before it, so migration 075's policy does not apply to what it
-- writes. That is what lets a demo seed running as postgres use it. It is only safe because it
-- cannot CHANGE anything: `on conflict do nothing`. Asserted, not assumed.
select makerkit.authenticate_as('cfg_driver');
-- CHANGED by dom097. This used to assert that a driver calling the function wrote 0 rows, and it
-- passed for a reason the comment above admits: every key already existed, so nothing reached the
-- policy. The function was DEFINER, so if anything HAD been missing it would have been written -
-- into any account the caller could name. It is INVOKER now, migration 075's policy applies, and
-- because that policy is a WITH CHECK on an INSERT the refusal RAISES rather than silently
-- filtering. That difference is worth having: a blocked cross-account write that returns 0 looks
-- exactly like an idempotent one.
select throws_ok(
  $$select public.seed_default_supplier_identity(makerkit.get_account_id_by_slug('cfgteam'))$$,
  '42501',
  null,
  'SEED-01: a driver calling the seed function is REFUSED by migration 075 - dom097 made it INVOKER, so the tenant_settings.manage gate applies to it like everything else that writes tenant_config');
select is((select value #>> '{}' from public.tenant_config
            where account_id=makerkit.get_account_id_by_slug('cfgteam') and key='supplier.gstin'),
  '33ZZZZZ9999Z9Z9',
  'SEED-02: ...and in particular it did NOT reset the tenant''s real GSTIN back to the placeholder, which is what would make it a write bypass');

select * from finish();
ROLLBACK;
