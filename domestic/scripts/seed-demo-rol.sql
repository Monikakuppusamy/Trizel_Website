-- TRZ-ROL lane fixtures · the two seats this lane OWNS and may move between roles.
--
-- Runs after seed-demo-plt.sql, and the position is the claim: PLT's file ends by asserting that no
-- active field persona rests on a demo value rather than a platform role
-- (public.trz_persona_role_drift() is empty). Anything this file creates must leave that true, so it
-- creates the membership FIRST and the persona SECOND — migration 062's trigger then has a role to
-- validate the persona against, and the two are proven consistent at INSERT rather than by a census
-- afterwards. This file re-asserts the same invariant before it ends.
--
-- ROLE ASSIGNMENT OWNERSHIP (the registry TRZ-PLT added to scripts/seed-demo.sql).
-- accounts_memberships.account_role is a shared namespace WITH STATE, and this lane is the first one
-- whose whole subject is changing it. So the ownership rule needs the half nobody has needed until
-- now: not only "one file CREATES a given person's role", but "one suite MUTATES a given person's
-- role". They are the same defect as LR MUTATION OWNERSHIP, in a different table.
--   · ROL creates, owns and is the only thing that may re-seat:  bala · nithya
--   · ROL re-seats NOBODY ELSE. Not ravi, anita, suresh, priya, ops, maya, other_ops (PLT's),
--     not meena (FIN's), not kavitha (COM's), not either account owner, not the portal customers.
--     Seven suites assert against those seats; moving one to make a screenshot look fuller would
--     break them somewhere else, which is exactly the wave-1 `priya` defect.
--   · packages/domain/tests/rolNegativePaths.integration.test.ts promotes bala and then puts him
--     back, so the file is re-runnable on the same database and the starting state is a fact rather
--     than a hope.
--
-- PHONE ALLOCATION REGISTRY · claims the block +919840012354 to +919840012357.
--   +919840012354 bala · +919840012355 nithya  (used here)
--   +919840012356 · +919840012357              (reserved for ROL; an invited person who ACCEPTS
--                                               becomes a member and, if they are a field seat,
--                                               needs a number. The suite's invitee takes one.)
--   Next free after this file: +919840012358.
-- DEMO_USERNAME ALLOCATION REGISTRY · claims `bala` and `nithya`.
-- EMAIL · this lane invites `uat.newhire@svaan.local`, which is a name in the demo namespace and
--   not a deliverable address. NO MAIL LEAVES THIS BUILD (nerv/SESSIONS.md rule 7): the invitation
--   row is created, the token is returned to the operator, and nothing is sent to anybody.
-- LR NUMBER / FLIGHT / CUSTOMER CODE / PO / INVOICE / CREDIT NOTE registries: this file claims
--   NOTHING from any of them. It creates no house record, no customer (DEMO-C8 is still free), no
--   PO, no invoice and no credit note.

do $$
declare
  v_team   uuid;
  v_bala   uuid;
  v_nithya uuid;
begin
  v_team := (select id from public.accounts where slug='broekman-demo');
  if v_team is null then raise exception 'ROL SEED: broekman-demo does not exist; seed-demo.sql must run first'; end if;

  -- ── the two seats this lane owns ───────────────────────────────────────────────────────────
  -- Two field hires, because the point of AT-PLT-013 is that Broekman can seat their own people
  -- without an engineer, and the demo has to contain somebody it is SAFE to move. They are the
  -- least elevated roles in the system (levels 25 and 26), so every "may this caller grant that
  -- role" question has a real answer either way.
  v_bala   := coalesce((select id from auth.users where email='bala@svaan.local'),
                       tests.create_supabase_user('bala','bala@svaan.local'));
  v_nithya := coalesce((select id from auth.users where email='nithya@svaan.local'),
                       tests.create_supabase_user('nithya','nithya@svaan.local'));

  -- `do nothing`, not `do update`: kit.prevent_memberships_update() RAISES when an UPDATE leaves
  -- account_role unchanged, so an upsert re-stating a role a row already holds turns a re-run of
  -- this idempotent seed into an error. (Same note as seed-demo-plt.sql, same trigger.)
  insert into public.accounts_memberships (user_id, account_id, account_role) values
    (v_bala,   v_team, 'lsp_driver'),
    (v_nithya, v_team, 'lsp_airport_staff')
  on conflict (user_id, account_id) do nothing;

  -- AFTER the memberships, so migration 062's trigger validates rather than the census.
  -- demo credentials: bala/route · nithya/dock
  insert into public.field_personas (account_id, user_id, persona, display_name, demo_username, demo_secret_hash, phone) values
    (v_team, v_bala,   'driver',  'Bala Subramanian', 'bala',   encode(digest('route','sha256'),'hex'), '+919840012354'),
    (v_team, v_nithya, 'airport', 'Nithya Raman',     'nithya', encode(digest('dock','sha256'),'hex'),  '+919840012355')
  on conflict (demo_username) do nothing;

  -- ── the invariant PLT's file asserts, re-asserted after this file's inserts ────────────────
  -- If this raises, this seed has produced a seat whose authorisation rests on the demo table, and
  -- it says which one instead of leaving it for a suite on a later tree.
  if exists (select 1 from public.trz_persona_role_drift()) then
    raise exception 'ROL SEED: % persona(s) do not rest on a platform role: %',
      (select count(*) from public.trz_persona_role_drift()),
      (select string_agg(format('%s (persona %s, role %s: %s)', display_name, persona,
                                coalesce(account_role,'none'), problem), '; ')
         from public.trz_persona_role_drift());
  end if;

  raise notice 'ROL SEED: seats=% (bala lsp_driver, nithya lsp_airport_staff), drift=0, invitations=%',
    (select count(*) from public.accounts_memberships where account_id=v_team),
    (select count(*) from public.invitations where account_id=v_team);
end $$;
