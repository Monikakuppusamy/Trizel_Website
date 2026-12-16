-- TRZ-FLT lane fixtures · AT-OPS-015 · the fleet this lane owns and may move.
--
-- WHY THIS FILE DELIBERATELY SEEDS A BROKEN STATE, AND WHY THAT IS THE POINT.
--
-- dom093's census (public.trz_fleet_identity_drift) found two real disagreements on the demo
-- tenant the first time it ran, neither of them planted:
--   · `Bala Subramanian` holds the platform role lsp_driver and a field_personas row with persona
--     `driver` and a handset number, and has NO row in public.drivers. He can sign in on the app
--     and can never be assigned a pickup, because /ops/pickers reads public.drivers.
--   · `Ravi K` has one phone number on his driver record and a different one on his handset.
-- Both belong to other lanes' fixtures (ROL's and the base seed's) and this file does not touch
-- either — a lane that repairs another lane's row to make its own screenshot look tidy is the
-- wave-1 `priya` defect in a new table.
--
-- So this file reproduces the FIRST of those two states on a fixture this lane owns, on purpose:
--   `Selvam R`  a row in public.drivers with NO user_id
--   `selvam`    a seated lsp_driver with a field_personas row and NO driver record
-- They are one human, split across two tables that do not know about each other. The Fleet screen
-- then joins them with one click (public.trz_link_driver_login), which is the whole subject of the
-- lane, and the suite proves the census goes from finding it to not finding it.
--
-- FLEET MUTATION OWNERSHIP (new registry half, on the same footing as LR MUTATION OWNERSHIP and
-- ROLE MUTATION OWNERSHIP in scripts/seed-demo.sql).
--   · packages/domain/tests/fltFleet.integration.test.ts may create, link, unlink, deactivate and
--     reactivate ONLY: the driver `Selvam R`, the persona `selvam`, and the vehicle
--     `TN 09 CF 7781`. It restores all three before it ends, so the file is re-runnable on one
--     database and the starting state is a fact rather than a hope.
--   · It touches NEITHER `Ravi K` nor `Murugan T` nor any vehicle another lane seeded. Ravi is on
--     13 lorry receipts and 6 recorded events, `bala` is ROL's to re-seat, and deactivating either
--     would silently change what seven other suites sign in as or read.
--   · Every REFUSAL it probes is aimed at a row it does NOT own, on purpose: a refusal that lands
--     leaves no state to restore.
--
-- PHONE ALLOCATION REGISTRY · claims the block +919840012358 to +919840012361.
--   +919840012358 selvam (used here)
--   +919840012359 · +919840012360 · +919840012361  (reserved for FLT: a driver given a handset
--                                                   through the screen needs a number, and the
--                                                   evidence walkthrough creates one)
--   Next free after this file: +919840012362.
-- DEMO_USERNAME ALLOCATION REGISTRY · claims `selvam`.
-- ROLE ASSIGNMENT REGISTRY · this file CREATES `selvam` as lsp_driver. It re-assigns nobody.
-- LR NUMBER / FLIGHT / CUSTOMER CODE / PO / INVOICE / CREDIT NOTE registries: claims NOTHING.
--   No house record, no customer (DEMO-C8 is still free), no PO, no invoice, no credit note.
--
-- Runs AFTER seed-demo-rol.sql, because it creates a membership and a persona and must leave
-- PLT's invariant (public.trz_persona_role_drift() is empty) true; it re-asserts that before it
-- ends, exactly as ROL's file does.

do $$
declare
  v_team   uuid;
  v_selvam uuid;
begin
  v_team := (select id from public.accounts where slug='broekman-demo');
  if v_team is null then raise exception 'FLT SEED: broekman-demo does not exist; seed-demo.sql must run first'; end if;

  -- ── the driver record with no login ────────────────────────────────────────────────────────
  -- The normal case for a subcontracted driver, and the half of `Selvam R` that operations sees.
  insert into public.drivers (account_id, full_name, phone, licence_number)
  select v_team, 'Selvam R', '+919840012358', 'TN-38-2019-0044488'
  where not exists (select 1 from public.drivers where account_id=v_team and full_name='Selvam R');

  -- ── a vehicle this lane owns, so the suite has one it may take off the road ────────────────
  insert into public.vehicles (account_id, vehicle_number, vehicle_type)
  select v_team, 'TN 09 CF 7781', 'LCV'
  where not exists (select 1 from public.vehicles where account_id=v_team and vehicle_number='TN 09 CF 7781');

  -- ── the seat and the handset, which do not yet know about the driver record ────────────────
  -- Membership FIRST and persona SECOND, for the reason seed-demo-rol.sql gives: dom062's trigger
  -- then has a role to validate the persona against, so the two are proven consistent at INSERT
  -- rather than by a census afterwards.
  v_selvam := coalesce((select id from auth.users where email='selvam@svaan.local'),
                       tests.create_supabase_user('selvam','selvam@svaan.local'));

  -- `do nothing`, not `do update`: kit.prevent_memberships_update() RAISES when an UPDATE leaves
  -- account_role unchanged, so an upsert re-stating a role a row already holds turns a re-run of
  -- this idempotent seed into an error. (Same note as seed-demo-rol.sql, same trigger.)
  insert into public.accounts_memberships (user_id, account_id, account_role)
  values (v_selvam, v_team, 'lsp_driver')
  on conflict (user_id, account_id) do nothing;

  -- demo credentials: selvam/haul
  insert into public.field_personas (account_id, user_id, persona, display_name, demo_username, demo_secret_hash, phone)
  values (v_team, v_selvam, 'driver', 'Selvam Rajendran', 'selvam',
          encode(digest('haul','sha256'),'hex'), '+919840012358')
  on conflict (demo_username) do nothing;

  -- ── PLT's invariant, re-asserted after this file's inserts ────────────────────────────────
  if exists (select 1 from public.trz_persona_role_drift()) then
    raise exception 'FLT SEED: % persona(s) do not rest on a platform role: %',
      (select count(*) from public.trz_persona_role_drift()),
      (select string_agg(format('%s (persona %s, role %s: %s)', display_name, persona,
                                coalesce(account_role,'none'), problem), '; ')
         from public.trz_persona_role_drift());
  end if;

  -- ── and the FLEET census, stated rather than asserted empty ───────────────────────────────
  -- Deliberately NOT `raise exception`. Two of the entries below are other lanes' fixtures this
  -- file may not repair, and the third is the one this file plants for the screen to repair. The
  -- claim that matters is that they are VISIBLE, and migrations/tests/flt_fleet_management.test.sql
  -- asserts the census FINDS each shape on fixtures of its own.
  raise notice 'FLT SEED: drivers=% vehicles=% fleet-identity-problems=% [%]',
    (select count(*) from public.drivers where account_id=v_team),
    (select count(*) from public.vehicles where account_id=v_team),
    (select count(*) from public.trz_fleet_identity_drift(v_team)),
    (select string_agg(format('%s: %s', who, problem), ' | ' order by who)
       from public.trz_fleet_identity_drift(v_team));
end $$;
