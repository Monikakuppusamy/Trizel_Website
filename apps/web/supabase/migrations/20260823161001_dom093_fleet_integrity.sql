-- 093 · TRZ-FLT · AT-OPS-015 · the fleet stops being a table anyone on the account may rewrite,
-- and a driver stops being three unrelated rows that happen to describe one person.
--
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- WHAT A DRIVER ACTUALLY IS, MEASURED. This is the thing nobody had written down.
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- One human who drives a lorry for Broekman is represented by up to FOUR rows, in four tables,
-- with no foreign key between any of them beyond a nullable `user_id`:
--
--   public.drivers               (dom007)  the OPERATIONAL row. full_name, phone, licence_number.
--                                          It is what house_records.driver_id and
--                                          transport_legs.driver_id point at, what
--                                          documentService prints on the lorry receipt, and what
--                                          /ops/pickers offers when an operator assigns a pickup.
--                                          `user_id` is NULLABLE: a driver may exist with no login.
--   public.field_personas        (dom010)  the DEMO SESSION row. persona, display_name,
--                                          demo_username, demo_secret_hash, and since dom051 a
--                                          `phone` the demo OTP sign-in resolves a session from.
--                                          user_id is NOT NULL. Replaced by Supabase Auth (T-1602).
--   public.accounts_memberships  (platform) the AUTHORITY row. account_role, which since dom061 is
--                                          `lsp_driver` and carries shipments.view + shipments.pickup.
--                                          dom062 made field_personas.persona a projection of THIS.
--   auth.users                   (platform) the login the other two hang off.
--
-- The relationship is: **`accounts_memberships` decides what the person MAY DO, `field_personas`
-- is a cache of that for the demo handset, and `drivers` is what the person IS to operations.**
-- The first two are joined on (account_id, user_id) and dom062 enforces that they agree. The
-- THIRD is joined to them by `drivers.user_id` and NOTHING enforced that at all until this file.
--
-- MEASURED ON trizel_cleanroom_155704, the demo tenant, before this migration:
--
--   · `Bala Subramanian` holds the platform role `lsp_driver`, has a field_personas row with
--     persona `driver` and handset number +919840012354 — and **no row in public.drivers**.
--     He can sign in on the handset. He can never be assigned a pickup, because /ops/pickers
--     reads public.drivers. TRZ-ROL seated a driver that the operations desk cannot see.
--   · `Ravi K` has `drivers.phone = '+91-90000-00001'` and `field_personas.phone =
--     '+919840012345'`. **Two different numbers for one human.** The lorry receipt prints the
--     first (documentService.ts joins public.drivers); the demo OTP sign-in resolves the second.
--     The first is not even E.164 — it carries hyphens.
--   · `public.drivers` had a NON-unique index on (account_id, user_id), so one login could hold
--     two driver rows, and an operator assigning "Ravi" would be picking between two of him.
--
-- None of that is a bug in any one lane. It is what happens when three tables describe one person
-- and no file is responsible for the sentence "these are the same human".
--
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- WHO MAY WRITE THE FLEET, MEASURED BEFORE CHOOSING A GATE
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- dom007 gave drivers and vehicles the standard four-policy template:
--     using (account_id = (select auth.uid()) or public.has_role_on_account(account_id))
-- `has_role_on_account(account_id)` with no role argument asks "is this caller a MEMBER", not
-- "may this caller do that". Probed on trizel_cleanroom_155704 as `ravi`, the DRIVER seat
-- (makerkit.authenticate_as, so auth.uid() is real):
--
--     insert into public.vehicles  ...                  ->  INSERT 0 1     accepted
--     insert into public.drivers   ...                  ->  INSERT 0 1     accepted
--     update public.drivers set full_name='PROBE OVERWRITE' where full_name='Murugan T'
--                                                       ->  UPDATE 1      accepted
--     delete from public.drivers where full_name='PROBE DRIVER'
--                                                       ->  DELETE 1      accepted
--     delete a driver that HAS an LR                    ->  23503, house_records_driver_id_fkey
--
-- A handset could rename and delete the fleet. The only thing standing in the way was a foreign
-- key, and a foreign key protects the row that happens to be referenced — not the person.
--
-- THE GATE CHOSEN IS `reference_data.manage`, AND THE NAME WAS CHECKED AGAINST THE GRANT LIST
-- rather than trusted (wave 7 found three permissions whose names implied a boundary their grants
-- did not enforce). Measured on the same database:
--
--   reference_data.manage   4 roles   lsp_account_manager · lsp_management · lsp_owner · owner
--   settings.manage        10 roles   ... including `member`, `vendor`, `subcontractor`   <- NO
--   shipments.manage        6 roles   ... including shipper_account_manager,
--                                     shipper_operations_coordinator                      <- NO
--   members.manage          6 roles   ... including shipper_account_manager               <- NO
--
-- `reference_data.manage` is the only candidate whose holders are ALL inside the operator. It is
-- also what dom060 created the permission FOR, in its own words: "a tenant that cannot maintain
-- its own airports, charge codes, SAC mapping, weight brackets and notification recipients is a
-- tenant we administer for them". A fleet is the same kind of thing, and reusing it rather than
-- inventing `fleet.manage` follows dom060's stated rule: invent a value only when reusing
-- something wider would be wrong. This is not wider — it is four internal roles.
--
-- THE CONSEQUENCE, STATED RATHER THAN HIDDEN. `lsp_operations_manager` holds
-- `reference_data.view` and NOT `reference_data.manage` (dom061). So the ops desk can pick a
-- driver all day and cannot create one; management and the account manager can. Broekman can run
-- their UAT — that is the requirement this lane exists for — but if the ops desk should also
-- maintain the fleet, that is ONE row in public.role_permissions and a founder's decision, not
-- something this migration should make quietly. It is asserted as a known fact in
-- migrations/tests/flt_fleet_management.test.sql (PERM-04), so the day it changes, it is noticed.
--
-- READS ARE NOT NARROWED. A driver's handset must read the fleet (the app shows the vehicle it is
-- assigned to), and every desk seat needs the picker. SELECT keeps the dom007 template exactly.

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 0 · ONE COMPARISON FOR TWO PHONE COLUMNS THAT WERE WRITTEN IN DIFFERENT SHAPES
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- public.drivers.phone holds what an operator typed for the lorry receipt ('+91-90000-00001' in
-- the demo seed). public.field_personas.phone holds an E.164 number the demo OTP sign-in resolves
-- ('+919840012345'). Comparing them as text says "different" for two spellings of one number, so
-- the census below would cry wolf on formatting and stay silent on the real case. This strips
-- everything that is not a digit and keeps the last ten, which is the national significant number
-- for India — the only country this build serves (docs/01, domestic air freight).
create or replace function public.trz_normalise_msisdn(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p is null then null
    when length(regexp_replace(p, '[^0-9]', '', 'g')) < 10 then regexp_replace(p, '[^0-9]', '', 'g')
    else right(regexp_replace(p, '[^0-9]', '', 'g'), 10)
  end;
$$;
comment on function public.trz_normalise_msisdn(text) is
  'AT-OPS-015 · the last ten digits of an Indian mobile number, so `+91-90000-00001` and `+919000000001` compare equal. Used only to compare two columns that were populated in different shapes; it normalises nothing in storage.';
grant execute on function public.trz_normalise_msisdn(text) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 1 · ONE LOGIN, ONE DRIVER ROW
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- dom007 created `drivers_account_user_idx` as a plain index. A unique one, partial on the
-- nullable column, is the constraint that was meant: many driver rows may have no login, but a
-- login identifies exactly one driver.
create unique index if not exists drivers_account_user_uq
  on public.drivers (account_id, user_id) where user_id is not null;
comment on index public.drivers_account_user_uq is
  'AT-OPS-015 · one login is one driver. dom007 indexed this pair but did not constrain it, so two driver rows could share a handset and an operator assigning "Ravi" would be choosing between two of him.';

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 2 · THE WRITE GATE · reference_data.manage, restrictive, ANDed onto the dom007 template
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- RESTRICTIVE, so it ANDs with the existing permissive policies rather than replacing them:
-- tenant isolation is still what the permissive four do, and this adds the permission question on
-- top. Exactly the shape dom064 uses for the cost gates.
--
-- trz_may_see (dom061) and not trz_has_any, deliberately: a Makerkit PERSONAL account has
-- id = user_id and NO row in accounts_memberships at all, so has_permission can never answer for
-- one, and migrations/tests/operational_2_isolation.test.sql uses a personal account as its
-- tenant. trz_may_see's first clause (p_account = auth.uid()) mirrors the first clause of the
-- four-policy template and keeps that suite green. Verified: that suite's 14 assertions pass
-- unchanged after this file, and its ST-03/ST-04 count PERMISSIVE policies, which stay at 4.
drop policy if exists "drivers_fleet_write_gate" on public.drivers;
create policy "drivers_fleet_write_gate" on public.drivers
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['reference_data.manage'])));

drop policy if exists "drivers_fleet_update_gate" on public.drivers;
create policy "drivers_fleet_update_gate" on public.drivers
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['reference_data.manage'])))
  with check ((select public.trz_may_see(account_id, array['reference_data.manage'])));

drop policy if exists "drivers_fleet_delete_gate" on public.drivers;
create policy "drivers_fleet_delete_gate" on public.drivers
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['reference_data.manage'])));

drop policy if exists "vehicles_fleet_write_gate" on public.vehicles;
create policy "vehicles_fleet_write_gate" on public.vehicles
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['reference_data.manage'])));

drop policy if exists "vehicles_fleet_update_gate" on public.vehicles;
create policy "vehicles_fleet_update_gate" on public.vehicles
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['reference_data.manage'])))
  with check ((select public.trz_may_see(account_id, array['reference_data.manage'])));

drop policy if exists "vehicles_fleet_delete_gate" on public.vehicles;
create policy "vehicles_fleet_delete_gate" on public.vehicles
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['reference_data.manage'])));

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 3 · DEACTIVATION, NOT DELETION
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- The foreign keys from house_records and transport_legs already refuse to delete a driver who is
-- ON an LR. They do NOT refuse to delete a driver who has SIGNED one: public.lr_documents records
-- the POD against `uploaded_by` (an auth.users id), and public.domain_events records who did the
-- act against `actor_user_id` — neither is a foreign key to public.drivers, so a driver whose
-- house_records rows have since been reassigned, or who only ever captured PODs on somebody
-- else's LR, deletes cleanly and takes the only name attached to that history with them.
--
-- Two functions, so the SCREEN can ask the same question the DATABASE will answer with, and the
-- two cannot drift.
create or replace function public.trz_driver_history(p_driver uuid)
returns table (
  lorry_receipts   int,
  transport_legs   int,
  documents_signed int,
  events_recorded  int,
  total            int
)
language sql
stable
security definer
set search_path = ''
as $$
  with d as (select id, account_id, user_id from public.drivers where id = p_driver),
  c as (
    select
      (select count(*)::int from public.house_records h, d where h.driver_id = d.id)              as lr,
      (select count(*)::int from public.transport_legs t, d where t.driver_id = d.id)             as legs,
      (select count(*)::int from public.lr_documents x, d
        where d.user_id is not null and x.uploaded_by = d.user_id and x.account_id = d.account_id) as docs,
      (select count(*)::int from public.domain_events e, d
        where d.user_id is not null and e.actor_user_id = d.user_id and e.account_id = d.account_id) as evs
  )
  select c.lr, c.legs, c.docs, c.evs, c.lr + c.legs + c.docs + c.evs from c;
$$;
comment on function public.trz_driver_history(uuid) is
  'AT-OPS-015 · everything that would lose its only name if this driver row were deleted. Two of the four (documents_signed, events_recorded) are joined on auth.users and carry NO foreign key to public.drivers, so the database would allow that delete without this.';
revoke all on function public.trz_driver_history(uuid) from public;
grant execute on function public.trz_driver_history(uuid) to authenticated, service_role;

create or replace function public.trz_vehicle_history(p_vehicle uuid)
returns table (lorry_receipts int, transport_legs int, total int)
language sql
stable
security definer
set search_path = ''
as $$
  select (select count(*)::int from public.house_records h where h.vehicle_id = p_vehicle),
         (select count(*)::int from public.transport_legs t where t.vehicle_id = p_vehicle),
         (select count(*)::int from public.house_records h where h.vehicle_id = p_vehicle)
       + (select count(*)::int from public.transport_legs t where t.vehicle_id = p_vehicle);
$$;
comment on function public.trz_vehicle_history(uuid) is
  'AT-OPS-015 · the LRs and legs a vehicle row carries. Both ARE foreign keys, unlike the driver case, so this exists for the SCREEN to explain the refusal before Postgres states it as a constraint name.';
revoke all on function public.trz_vehicle_history(uuid) from public;
grant execute on function public.trz_vehicle_history(uuid) to authenticated, service_role;

create or replace function public.trz_refuse_erasing_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare h record;
begin
  if tg_table_name = 'drivers' then
    select * into h from public.trz_driver_history(old.id);
    if h.total > 0 then
      raise exception using
        errcode = '42501',
        message = format(
          'A driver who has worked cannot be erased. %L is on %s lorry receipt(s), %s transport leg(s), signed %s document(s) and is the actor on %s recorded event(s). Deactivate instead: an inactive driver stops appearing in the assignment picker and every one of those records keeps their name.',
          old.full_name, h.lorry_receipts, h.transport_legs, h.documents_signed, h.events_recorded),
        hint = 'update public.drivers set is_active = false — or use the Fleet screen, which has no delete.';
    end if;
  else
    select * into h from public.trz_vehicle_history(old.id);
    if h.total > 0 then
      raise exception using
        errcode = '42501',
        message = format(
          'A vehicle that has carried cargo cannot be erased. %L is on %s lorry receipt(s) and %s transport leg(s). Deactivate instead.',
          old.vehicle_number, h.lorry_receipts, h.transport_legs),
        hint = 'update public.vehicles set is_active = false — or use the Fleet screen, which has no delete.';
    end if;
  end if;
  return old;
end $$;
comment on function public.trz_refuse_erasing_history() is
  'AT-OPS-015 · refuses a hard delete that would leave history with no name on it, with a sentence rather than a constraint name. The foreign keys catch two of the four cases for a driver; this catches all four.';

drop trigger if exists trz_drivers_no_erase_trg on public.drivers;
create trigger trz_drivers_no_erase_trg
  before delete on public.drivers
  for each row execute function public.trz_refuse_erasing_history();

drop trigger if exists trz_vehicles_no_erase_trg on public.vehicles;
create trigger trz_vehicles_no_erase_trg
  before delete on public.vehicles
  for each row execute function public.trz_refuse_erasing_history();

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 4 · A DRIVER ROW MAY NOT BE BOUND TO AN OUTSIDE PARTY'S LOGIN
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- The same rule TRZ-ROL applied to seats, applied to the other direction. `drivers.user_id` is a
-- bare reference to auth.users with no check on what that user IS on this account, so a customer
-- principal, a vendor or a subcontractor could be made the driver of record on the operator's own
-- lorry receipts. trz_outside_party_role (dom080) is the same set dom061's AT-COM-017 apply-time
-- guard names, so there is one list and not two.
create or replace function public.trz_driver_login_is_inside()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_role text;
begin
  if new.user_id is null then return new; end if;

  select m.account_role into v_role
    from public.accounts_memberships m
   where m.user_id = new.user_id and m.account_id = new.account_id;

  -- No membership yet is a real state, and the same one dom062's trigger tolerates: the drivers
  -- row may be written before the person is seated. trz_fleet_identity_drift() below is what
  -- reports a binding that never acquires one.
  if v_role is null then return new; end if;

  if public.trz_outside_party_role(v_role) then
    raise exception using
      errcode = '42501',
      message = format(
        'That login holds %L on this account, a role belonging to a party OUTSIDE the logistics operator. It cannot be the driver of record on the operator''s own lorry receipts.',
        v_role),
      hint = 'A customer principal holds `owner` on their OWN account and no membership here (ADR-013). Seat the person as lsp_driver first, on the People screen.';
  end if;
  return new;
end $$;
comment on function public.trz_driver_login_is_inside() is
  'AT-OPS-015 · refuses binding a drivers row to a login that is an outside party on this account. Same set as dom080 trz_outside_party_role and dom061''s AT-COM-017 guard; one list, three users of it.';

drop trigger if exists trz_drivers_login_inside_trg on public.drivers;
create trigger trz_drivers_login_inside_trg
  before insert or update of user_id, account_id on public.drivers
  for each row execute function public.trz_driver_login_is_inside();

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 5 · THE CENSUS · where the three rows describing one human disagree
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- The direction a trigger cannot see, in the shape dom062's trz_persona_role_drift() established:
-- a membership or a persona can change AFTER the drivers row is written, and accounts_memberships
-- is a platform table this build does not put triggers on (BLK-05).
--
-- IT FOUND TWO ON ITS FIRST RUN, on the real seed and not on a fixture — see this file's header.
-- Unlike dom062's census, this one is NOT asserted empty: `Bala Subramanian` is a genuine
-- unstaffed-seat state that TRZ-ROL created on purpose (it owns two seats it may re-seat), and
-- the phone disagreement is a data-quality fact about the demo seed, not a defect this migration
-- may fix by editing another lane's fixture. What the suite asserts is that the census FINDS
-- them, which is the claim that matters: the state is visible instead of silent.
create or replace function public.trz_fleet_identity_drift(p_account uuid default null)
returns table (
  account_id   uuid,
  driver_id    uuid,
  user_id      uuid,
  who          text,
  problem      text,
  detail       text
)
language sql
stable
security definer
set search_path = ''
as $$
  -- (a) a driver bound to a login that has no persona row: the handset cannot sign in as them
  select d.account_id, d.id, d.user_id, d.full_name,
         'login without a handset identity',
         'drivers.user_id is set but there is no field_personas row on this account, so this person cannot sign in on the app at all.'
    from public.drivers d
   where d.user_id is not null
     and (p_account is null or d.account_id = p_account)
     and not exists (select 1 from public.field_personas fp
                      where fp.user_id = d.user_id and fp.account_id = d.account_id)
  union all
  -- (b) a driver persona with no drivers row: signs in, can never be assigned anything
  select fp.account_id, null::uuid, fp.user_id, fp.display_name,
         'handset identity without a driver record',
         'field_personas.persona is `driver` but no public.drivers row exists, so /ops/pickers cannot offer this person and no lorry receipt can carry their name.'
    from public.field_personas fp
   where fp.persona = 'driver'::public.field_persona
     and fp.is_active
     and (p_account is null or fp.account_id = p_account)
     and not exists (select 1 from public.drivers d
                      where d.user_id = fp.user_id and d.account_id = fp.account_id)
  union all
  -- (c) a driver bound to a login whose persona is something else entirely
  select d.account_id, d.id, d.user_id, d.full_name,
         'the login is not a driver',
         format('drivers row bound to a login whose field persona is %L.', fp.persona)
    from public.drivers d
    join public.field_personas fp on fp.user_id = d.user_id and fp.account_id = d.account_id
   where d.user_id is not null
     and (p_account is null or d.account_id = p_account)
     and fp.persona <> 'driver'::public.field_persona
  union all
  -- (d) one human, two phone numbers. The lorry receipt prints drivers.phone
  --     (documentService.ts); the demo OTP sign-in resolves field_personas.phone (dom051).
  select d.account_id, d.id, d.user_id, d.full_name,
         'two phone numbers for one person',
         format('the lorry receipt prints %L; the handset signs in on %L.', d.phone, fp.phone)
    from public.drivers d
    join public.field_personas fp on fp.user_id = d.user_id and fp.account_id = d.account_id
   where d.user_id is not null
     and (p_account is null or d.account_id = p_account)
     and fp.phone is not null
     and public.trz_normalise_msisdn(d.phone) is distinct from public.trz_normalise_msisdn(fp.phone)
  union all
  -- (e) active on one surface, inactive on the other
  select d.account_id, d.id, d.user_id, d.full_name,
         'active on one surface, not the other',
         format('drivers.is_active=%s but field_personas.is_active=%s, so the person is half-retired.',
                d.is_active, fp.is_active)
    from public.drivers d
    join public.field_personas fp on fp.user_id = d.user_id and fp.account_id = d.account_id
   where d.user_id is not null
     and (p_account is null or d.account_id = p_account)
     and d.is_active <> fp.is_active;
$$;
comment on function public.trz_fleet_identity_drift(uuid) is
  'AT-OPS-015 · every place the three rows describing one driver disagree. Found two on the demo tenant on its first run: a seated lsp_driver with no drivers row (unassignable), and a driver whose lorry receipt and handset carry different phone numbers.';
revoke all on function public.trz_fleet_identity_drift(uuid) from public;
grant execute on function public.trz_fleet_identity_drift(uuid) to authenticated, service_role;
