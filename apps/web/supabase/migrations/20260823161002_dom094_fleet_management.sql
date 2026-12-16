-- 094 · TRZ-FLT · AT-OPS-015 · the fleet management surface: the two lists Broekman reads, and
-- the seven writes they make, including the ONE TRANSACTION that binds a person to a handset.
--
-- WHAT IS REUSED AND NOT RE-INVENTED:
--   public.trz_has_any / trz_may_see           "may this caller"                    (dom061)
--   public.trz_require_any                     the refusal that NAMES the permission (dom080)
--   public.trz_require_membership_admin        permission AND not an outside party   (dom080)
--   public.trz_personas_for_role               role -> the personas it may present   (dom062)
--   public.trz_role_for_persona                persona -> the role a new seat gets   (dom062)
--   public.trz_driver_history / trz_vehicle_history   what a delete would orphan     (dom093)
--   public.trz_fleet_identity_drift            where the three rows disagree         (dom093)
--
-- READS ARE `security definer` WITH THE GATE INSIDE, because they read auth.users for the email
-- and count public.lr_documents and public.domain_events, neither of which a desk seat necessarily
-- sees under RLS. Each asks trz_require_any FIRST and raises 42501 naming the permission — a
-- definer function that forgets its own gate is a hole with a nice name (dom080's words).
--
-- WRITES ARE `security invoker`, DELIBERATELY, AND THAT IS THE OPPOSITE CHOICE FROM TRZ-ROL.
-- ROL had no option: public.accounts_memberships has no UPDATE policy at all, so an UPDATE by
-- `authenticated` matches no row and reports UPDATE 0 silently — running its write through RLS
-- would have been a no-op that looks like a success. public.drivers and public.vehicles are the
-- opposite case: they carry a full four-policy template AND, since dom093, a restrictive
-- permission gate. Running these writes as the CALLER means the policy is what actually refuses,
-- and the check in this file is the explanation rather than the enforcement. Both layers are then
-- real and can be checked against each other, which is what
-- migrations/tests/flt_fleet_management.test.sql does for every seat.

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 0 · THE TWO PERMISSION SETS, STATED ONCE
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.trz_fleet_read_permissions()
returns text[] language sql immutable set search_path = ''
as $$ select array['reference_data.view','reference_data.manage']::text[] $$;
comment on function public.trz_fleet_read_permissions() is
  'AT-OPS-015 · reading the fleet: the same pair routes/plt.ts REFERENCE_READ uses. Eight roles hold one of them, every one of them inside the operator.';
revoke all on function public.trz_fleet_read_permissions() from public;
grant execute on function public.trz_fleet_read_permissions() to authenticated, service_role;

create or replace function public.trz_fleet_write_permissions()
returns text[] language sql immutable set search_path = ''
as $$ select array['reference_data.manage']::text[] $$;
comment on function public.trz_fleet_write_permissions() is
  'AT-OPS-015 · changing the fleet. FOUR roles hold it — lsp_account_manager, lsp_management, lsp_owner, owner — and the grant list was measured rather than inferred from the name (dom093 header). The ops desk holds reference_data.VIEW only, so it may pick a driver and not create one; that is a founder decision the migration states rather than makes.';
revoke all on function public.trz_fleet_write_permissions() from public;
grant execute on function public.trz_fleet_write_permissions() to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 0b · ONE NUMBER, ONE HANDSET · the asymmetry between the two phone columns
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- FOUND BY THE DELIBERATE-BREAK RUN, not by reading the schema. dom051 put
-- `unique (account_id, phone) where phone is not null` on public.field_personas, because the demo
-- OTP sign-in resolves a session FROM that column and two people on one number is two people with
-- one login. public.drivers has NO uniqueness on phone at all, and should not: two subcontracted
-- drivers sharing an office landline is a real and harmless state as long as neither carries a
-- handset.
--
-- The consequence is that the moment the SECOND of them is given a login, the write that keeps the
-- two columns together violates a constraint the operator has never heard of. Measured, before this
-- check existed: `POST /flt/drivers/login -> 409 23505: duplicate key value violates unique
-- constraint "field_personas_account_phone_uq"`. A correct refusal with an unreadable reason.
create or replace function public.trz_assert_handset_number_free(
  p_account uuid, p_phone text, p_user uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare v_who text;
begin
  if p_phone is null then return; end if;
  select coalesce(fp.display_name, fp.demo_username) into v_who
    from public.field_personas fp
   where fp.account_id = p_account and fp.phone = p_phone and fp.user_id is distinct from p_user
   limit 1;
  if v_who is not null then
    raise exception using
      errcode = '23505',
      message = format('%L is already the handset number for %s on this account. A driver record may share a phone number with another driver; a LOGIN may not, because the demo sign-in resolves the session from it.', p_phone, v_who),
      hint    = 'Give this driver their own number on the driver record first, then link the login.';
  end if;
end $$;
comment on function public.trz_assert_handset_number_free(uuid, text, uuid) is
  'AT-OPS-015 · dom051 made field_personas.phone unique per account and public.drivers has no such rule, so the write that keeps the two together can violate a constraint the operator has never heard of. This turns that into a sentence.';
revoke all on function public.trz_assert_handset_number_free(uuid, text, uuid) from public;
grant execute on function public.trz_assert_handset_number_free(uuid, text, uuid) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 1 · THE DRIVER LIST · one row per human, with all three tables' answers side by side
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.trz_fleet_drivers(p_account uuid)
returns table (
  driver_id        uuid,
  full_name        text,
  phone            text,
  licence_number   text,
  is_active        boolean,
  user_id          uuid,
  email            text,
  -- what the PLATFORM says this login is, which is the authority (dom062)
  account_role     text,
  role_display     text,
  -- what the DEMO table says, which is a cache of it
  persona          text,
  persona_phone    text,
  persona_active   boolean,
  demo_username    text,
  -- what would lose its only name if this row were deleted (dom093)
  lorry_receipts   int,
  transport_legs   int,
  documents_signed int,
  events_recorded  int,
  history_total    int,
  may_delete       boolean,
  -- the census, per row, so the screen does not have to join it back
  problems         text[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.trz_require_any(p_account, public.trz_fleet_read_permissions(), 'read the driver list');
  return query
  select d.id, d.full_name::text, d.phone::text, d.licence_number::text, d.is_active,
         d.user_id, u.email::text,
         m.account_role::text, dr.display_name::text,
         fp.persona::text, fp.phone::text, fp.is_active, fp.demo_username::text,
         h.lorry_receipts, h.transport_legs, h.documents_signed, h.events_recorded, h.total,
         (h.total = 0),
         coalesce((select array_agg(x.problem order by x.problem)
                     from public.trz_fleet_identity_drift(p_account) x
                    where x.driver_id = d.id), array[]::text[])
    from public.drivers d
    left join auth.users u                  on u.id = d.user_id
    left join public.accounts_memberships m on m.user_id = d.user_id and m.account_id = d.account_id
    left join public.trz_domestic_roles dr  on dr.role_name = m.account_role
    left join public.field_personas fp      on fp.user_id = d.user_id and fp.account_id = d.account_id
    cross join lateral public.trz_driver_history(d.id) h
   where d.account_id = p_account
   order by d.is_active desc, d.full_name;
end $$;
comment on function public.trz_fleet_drivers(uuid) is
  'AT-OPS-015 · the driver list. One row per human with the operational row, the platform role, the demo persona and the history the row carries, so the screen shows the three tables agreeing (or not) instead of one of them.';
revoke all on function public.trz_fleet_drivers(uuid) from public;
grant execute on function public.trz_fleet_drivers(uuid) to authenticated, service_role;

create or replace function public.trz_fleet_vehicles(p_account uuid)
returns table (
  vehicle_id     uuid,
  vehicle_number text,
  vehicle_type   text,
  is_active      boolean,
  lorry_receipts int,
  transport_legs int,
  history_total  int,
  may_delete     boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.trz_require_any(p_account, public.trz_fleet_read_permissions(), 'read the vehicle list');
  return query
  select v.id, v.vehicle_number::text, v.vehicle_type::text, v.is_active,
         h.lorry_receipts, h.transport_legs, h.total, (h.total = 0)
    from public.vehicles v
    cross join lateral public.trz_vehicle_history(v.id) h
   where v.account_id = p_account
   order by v.is_active desc, v.vehicle_number;
end $$;
comment on function public.trz_fleet_vehicles(uuid) is
  'AT-OPS-015 · the vehicle list with the history each row carries, so the screen can explain a refusal before Postgres states it as a foreign-key name.';
revoke all on function public.trz_fleet_vehicles(uuid) from public;
grant execute on function public.trz_fleet_vehicles(uuid) to authenticated, service_role;

-- Who on this account COULD be given a driver record. Derived from the platform role, through
-- dom062's mapping, and not from a list anybody typed: a role added later that projects to
-- `driver` appears here the day it exists.
create or replace function public.trz_fleet_candidate_logins(p_account uuid)
returns table (
  user_id      uuid,
  email        text,
  display_name text,
  account_role text,
  persona      text,
  already_linked boolean,
  linked_to    text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.trz_require_any(p_account, public.trz_fleet_read_permissions(), 'read the seats that could hold a driver record');
  return query
  select m.user_id, u.email::text,
         coalesce(fp.display_name, split_part(coalesce(u.email::text,'unknown'), '@', 1))::text,
         m.account_role::text, fp.persona::text,
         (d.id is not null), d.full_name::text
    from public.accounts_memberships m
    left join auth.users u             on u.id = m.user_id
    left join public.field_personas fp on fp.user_id = m.user_id and fp.account_id = m.account_id
    left join public.drivers d         on d.user_id = m.user_id and d.account_id = m.account_id
   where m.account_id = p_account
     and 'driver'::public.field_persona = any (public.trz_personas_for_role(m.account_role))
   order by 3;
end $$;
comment on function public.trz_fleet_candidate_logins(uuid) is
  'AT-OPS-015 · the seats on this account whose platform role projects to the `driver` persona, with whether each already has a driver record. Derived from dom062''s mapping; nobody types the list.';
revoke all on function public.trz_fleet_candidate_logins(uuid) from public;
grant execute on function public.trz_fleet_candidate_logins(uuid) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 2 · THE WRITES · security INVOKER, so the dom093 policy is what refuses
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.trz_create_driver(
  p_account uuid, p_full_name text, p_phone text, p_licence text default null)
returns public.drivers
language plpgsql
volatile
set search_path = ''
as $$
declare v public.drivers;
begin
  perform public.trz_require_any(p_account, public.trz_fleet_write_permissions(), 'add a driver');
  if coalesce(trim(p_full_name),'') = '' then
    raise exception using errcode = '23514', message = 'A driver needs a name: it is printed on every lorry receipt they carry.';
  end if;
  if coalesce(trim(p_phone),'') = '' then
    raise exception using errcode = '23514', message = 'A driver needs a phone number: the consignee is told it in the pre-alert, and the lorry receipt prints it.';
  end if;
  insert into public.drivers (account_id, full_name, phone, licence_number)
  values (p_account, trim(p_full_name), trim(p_phone), nullif(trim(coalesce(p_licence,'')), ''))
  returning * into v;
  return v;
end $$;
comment on function public.trz_create_driver(uuid, text, text, text) is
  'AT-OPS-015 · create a driver WITHOUT a login. That is the normal case and the reason drivers.user_id is nullable: most of Broekman''s drivers are subcontracted and will never hold an app account. Giving one a handset is a separate, explicit act (trz_link_driver_login), because it writes two more tables.';

create or replace function public.trz_update_driver(
  p_account uuid, p_driver uuid,
  p_full_name text default null, p_phone text default null, p_licence text default null)
returns public.drivers
language plpgsql
volatile
set search_path = ''
as $$
declare v public.drivers;
begin
  perform public.trz_require_any(p_account, public.trz_fleet_write_permissions(), 'change a driver''s details');
  update public.drivers
     set full_name      = coalesce(nullif(trim(coalesce(p_full_name,'')), ''), full_name),
         phone          = coalesce(nullif(trim(coalesce(p_phone,'')), ''), phone),
         licence_number = case when p_licence is null then licence_number
                               else nullif(trim(p_licence), '') end,
         last_modified  = now()
   where id = p_driver and account_id = p_account
  returning * into v;
  if v.id is null then
    raise exception using errcode = 'P0002', message = 'No such driver on this account.';
  end if;
  -- One human, one phone number. dom093's census (d) exists because these two columns were
  -- allowed to drift; changing the operational number and leaving the handset on the old one is
  -- how they drift, so the edit moves both or neither.
  if v.user_id is not null then
    perform public.trz_assert_handset_number_free(p_account, v.phone, v.user_id);
    update public.field_personas fp
       set phone = v.phone
     where fp.user_id = v.user_id and fp.account_id = p_account and fp.phone is distinct from v.phone;
  end if;
  return v;
end $$;
comment on function public.trz_update_driver(uuid, uuid, text, text, text) is
  'AT-OPS-015 · edit a driver. When the row carries a login it moves field_personas.phone with it, because the demo OTP sign-in resolves from that column and the lorry receipt prints this one — dom093''s census found exactly that pair disagreeing on the demo tenant.';

-- DEACTIVATION IS THE DELETE. There is no delete function in this file, on purpose: dom093's
-- trigger refuses to erase a driver who has worked, and this is the act that replaces it.
-- It moves BOTH surfaces in one statement pair. A driver whose operational row is retired but
-- whose handset still signs in is precisely the half-deleted human this lane exists to prevent.
create or replace function public.trz_set_driver_active(
  p_account uuid, p_driver uuid, p_active boolean)
returns table (
  driver_id uuid, full_name text, is_active boolean,
  persona_active boolean, handset_disabled boolean, history_total int)
language plpgsql
volatile
set search_path = ''
as $$
declare v public.drivers; n int;
begin
  perform public.trz_require_any(p_account, public.trz_fleet_write_permissions(),
                                 case when p_active then 'return a driver to service' else 'take a driver out of service' end);
  update public.drivers d set is_active = p_active, last_modified = now()
   where d.id = p_driver and d.account_id = p_account
  returning d.* into v;
  if v.id is null then
    raise exception using errcode = 'P0002', message = 'No such driver on this account.';
  end if;

  n := 0;
  if v.user_id is not null then
    update public.field_personas fp set is_active = p_active
     where fp.user_id = v.user_id and fp.account_id = p_account and fp.is_active is distinct from p_active;
    get diagnostics n = row_count;
  end if;

  return query
    select v.id, v.full_name::text, v.is_active,
           (select fp.is_active from public.field_personas fp
             where fp.user_id = v.user_id and fp.account_id = p_account),
           (n > 0),
           (public.trz_driver_history(v.id)).total;
end $$;
comment on function public.trz_set_driver_active(uuid, uuid, boolean) is
  'AT-OPS-015 · the act that replaces deletion. Retires the operational row AND the handset identity together; the history keeps the name. /ops/pickers already filters on is_active, so an inactive driver stops receiving assignments the moment this returns.';

create or replace function public.trz_create_vehicle(
  p_account uuid, p_vehicle_number text, p_vehicle_type text default null)
returns public.vehicles
language plpgsql
volatile
set search_path = ''
as $$
declare v public.vehicles;
begin
  perform public.trz_require_any(p_account, public.trz_fleet_write_permissions(), 'add a vehicle');
  if coalesce(trim(p_vehicle_number),'') = '' then
    raise exception using errcode = '23514', message = 'A vehicle needs its registration number: it is what the airport gate reads.';
  end if;
  insert into public.vehicles (account_id, vehicle_number, vehicle_type)
  values (p_account, upper(trim(p_vehicle_number)), nullif(trim(coalesce(p_vehicle_type,'')), ''))
  returning * into v;
  return v;
end $$;
comment on function public.trz_create_vehicle(uuid, text, text) is
  'AT-OPS-015 · add a vehicle. Registration numbers are upper-cased on the way in because dom007 made (account_id, vehicle_number) unique and `tn 09 bx 4412` and `TN 09 BX 4412` are one lorry.';

create or replace function public.trz_update_vehicle(
  p_account uuid, p_vehicle uuid, p_vehicle_number text default null, p_vehicle_type text default null)
returns public.vehicles
language plpgsql
volatile
set search_path = ''
as $$
declare v public.vehicles;
begin
  perform public.trz_require_any(p_account, public.trz_fleet_write_permissions(), 'change a vehicle''s details');
  update public.vehicles
     set vehicle_number = coalesce(nullif(upper(trim(coalesce(p_vehicle_number,''))), ''), vehicle_number),
         vehicle_type   = case when p_vehicle_type is null then vehicle_type
                               else nullif(trim(p_vehicle_type), '') end,
         last_modified  = now()
   where id = p_vehicle and account_id = p_account
  returning * into v;
  if v.id is null then
    raise exception using errcode = 'P0002', message = 'No such vehicle on this account.';
  end if;
  return v;
end $$;

create or replace function public.trz_set_vehicle_active(
  p_account uuid, p_vehicle uuid, p_active boolean)
returns public.vehicles
language plpgsql
volatile
set search_path = ''
as $$
declare v public.vehicles;
begin
  perform public.trz_require_any(p_account, public.trz_fleet_write_permissions(),
                                 case when p_active then 'return a vehicle to service' else 'take a vehicle off the road' end);
  update public.vehicles set is_active = p_active, last_modified = now()
   where id = p_vehicle and account_id = p_account
  returning * into v;
  if v.id is null then
    raise exception using errcode = 'P0002', message = 'No such vehicle on this account.';
  end if;
  return v;
end $$;
comment on function public.trz_set_vehicle_active(uuid, uuid, boolean) is
  'AT-OPS-015 · take a vehicle off the road without erasing the LRs it carried. Same reason as the driver: /ops/pickers filters on is_active.';

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 3 · THE ONE TRANSACTION · a person, a handset and a seat, bound together or not at all
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- THIS IS THE FUNCTION THE LANE EXISTS FOR. Three tables describe one human and, until this file,
-- nothing wrote more than one of them at a time — which is how `Bala Subramanian` ended up seated
-- as lsp_driver with a handset persona and no driver record, and how `Ravi K` ended up with two
-- phone numbers (dom093's header has both measurements).
--
-- WHAT IT DOES NOT DO, DELIBERATELY: it does not create the auth.users row and it does not create
-- the membership. Seating a person is TRZ-ROL's surface (invite -> accept -> accounts_memberships),
-- it is gated on invites.manage, and duplicating it here would be a second answer to "who is on
-- this account". This function takes a person who is ALREADY seated and makes the operational row
-- and the handset identity agree with that seat, in one statement.
--
-- TWO GATES, NOT ONE. Writing field_personas decides what a handset session may do, so this asks
-- the MEMBERSHIP-ADMIN gate as well as the fleet one — and trz_require_membership_admin (dom080)
-- also refuses an outside party holding the permission, which the grant lists alone do not:
-- `shipper_account_manager` holds members.manage AND roles.manage on this platform.
-- The intersection of the two sets, measured: lsp_account_manager, lsp_management, lsp_owner,
-- owner. Non-empty, so `deepa` (lsp_management) can do this and Broekman can run their UAT.
create or replace function public.trz_link_driver_login(
  p_account uuid, p_driver uuid, p_user uuid,
  p_display_name text default null)
returns table (
  driver_id      uuid,
  full_name      text,
  user_id        uuid,
  account_role   text,
  persona        text,
  persona_created boolean,
  phone_aligned  boolean)
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_drv     public.drivers;
  v_role    text;
  v_ok      public.field_persona[];
  v_had     boolean;
  v_aligned boolean;
begin
  perform public.trz_require_any(p_account, public.trz_fleet_write_permissions(), 'give a driver an app login');
  perform public.trz_require_membership_admin(p_account, array['members.manage','roles.manage'],
                                              'bind a person''s login to a driver record');

  select * into v_drv from public.drivers where id = p_driver and account_id = p_account;
  if v_drv.id is null then
    raise exception using errcode = 'P0002', message = 'No such driver on this account.';
  end if;

  select m.account_role into v_role from public.accounts_memberships m
   where m.user_id = p_user and m.account_id = p_account;
  if v_role is null then
    raise exception using
      errcode = '42501',
      message = 'That person holds no seat on this account, so there is nothing for the handset to answer to.',
      hint    = 'Invite them into a driver role on the People screen first; a login without a membership is what dom062 calls a persona that answers to nothing.';
  end if;

  v_ok := public.trz_personas_for_role(v_role);
  if not ('driver'::public.field_persona = any (v_ok)) then
    raise exception using
      errcode = '42501',
      message = format('That person holds %L on this account, which does not present the `driver` persona (it presents: %s). A driver record bound to that login would make the handset and the lorry receipt disagree about who is driving.',
                       v_role, case when cardinality(v_ok) = 0 then 'no field persona at all'
                                    else array_to_string(v_ok, ', ') end),
      hint    = 'Change their role to lsp_driver on the People screen, then link.';
  end if;

  v_had := exists (select 1 from public.field_personas fp
                    where fp.user_id = p_user and fp.account_id = p_account);

  -- Before either write, not between them: the two statements below are one act, and a constraint
  -- discovered half way through is a rollback with an unreadable reason attached.
  perform public.trz_assert_handset_number_free(p_account, v_drv.phone, p_user);

  -- (1) the operational row. The dom093 unique index refuses a second driver record for one login
  -- and the dom093 trigger refuses an outside party, so both are enforced HERE by the database
  -- rather than by the two checks above being remembered.
  update public.drivers d set user_id = p_user, last_modified = now()
   where d.id = p_driver and d.account_id = p_account
  returning d.* into v_drv;

  -- (2) the handset identity. dom062's trigger validates the persona against the seat on the way
  -- in, so this cannot write a persona the role does not accept even if the check above changed.
  if v_had then
    update public.field_personas fp
       set persona      = 'driver'::public.field_persona,
           phone        = v_drv.phone,
           display_name = coalesce(nullif(trim(coalesce(p_display_name,'')), ''), fp.display_name),
           is_active    = v_drv.is_active
     where fp.user_id = p_user and fp.account_id = p_account;
  else
    insert into public.field_personas (account_id, user_id, persona, display_name, phone, is_active)
    values (p_account, p_user, 'driver'::public.field_persona,
            coalesce(nullif(trim(coalesce(p_display_name,'')), ''), v_drv.full_name),
            v_drv.phone, v_drv.is_active);
  end if;
  v_aligned := true;

  return query select v_drv.id, v_drv.full_name::text, v_drv.user_id, v_role::text, 'driver'::text,
                      (not v_had), v_aligned;
end $$;
comment on function public.trz_link_driver_login(uuid, uuid, uuid, text) is
  'AT-OPS-015 · the one transaction. Binds an already-seated person to a driver record and writes the handset identity to match, or does neither. Refuses a seat whose platform role does not project to `driver`, refuses an outside party (dom093 trigger), and refuses a login that already holds another driver record (dom093 unique index).';

create or replace function public.trz_unlink_driver_login(p_account uuid, p_driver uuid)
returns table (driver_id uuid, full_name text, persona_retired boolean)
language plpgsql
volatile
set search_path = ''
as $$
declare v_drv public.drivers; v_user uuid; n int;
begin
  perform public.trz_require_any(p_account, public.trz_fleet_write_permissions(), 'take an app login away from a driver');
  perform public.trz_require_membership_admin(p_account, array['members.manage','roles.manage'],
                                              'unbind a person''s login from a driver record');

  select * into v_drv from public.drivers where id = p_driver and account_id = p_account;
  if v_drv.id is null then
    raise exception using errcode = 'P0002', message = 'No such driver on this account.';
  end if;
  v_user := v_drv.user_id;

  update public.drivers d set user_id = null, last_modified = now()
   where d.id = p_driver and d.account_id = p_account
  returning d.* into v_drv;

  -- The persona is RETIRED, not deleted: field_personas is what a handset session resolves from,
  -- and deleting the row would cascade nothing but would silently make an operator wonder why the
  -- app still worked for the last cached token. The SEAT is untouched — removing somebody from
  -- the account is TRZ-ROL's surface and gated on members.manage, not on the fleet.
  n := 0;
  if v_user is not null then
    update public.field_personas fp set is_active = false
     where fp.user_id = v_user and fp.account_id = p_account and fp.is_active;
    get diagnostics n = row_count;
  end if;

  return query select v_drv.id, v_drv.full_name::text, (n > 0);
end $$;
comment on function public.trz_unlink_driver_login(uuid, uuid) is
  'AT-OPS-015 · take the handset away without erasing the person. Retires the persona rather than deleting it, and does not touch the platform membership — removing a seat is TRZ-ROL''s surface.';

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 4 · GRANTS · stated per function, because the clean-room's test harness grants EXECUTE on
--     everything in `public` and would hide their absence (rule 12: the thing doing the
--     verifying was not verifying). Every one was measured to be missing by calling it as
--     `deepa` and getting `permission denied for function trz_create_driver`.
-- ─────────────────────────────────────────────────────────────────────────────────────────────
revoke all on function public.trz_create_driver(uuid, text, text, text) from public;
revoke all on function public.trz_update_driver(uuid, uuid, text, text, text) from public;
revoke all on function public.trz_set_driver_active(uuid, uuid, boolean) from public;
revoke all on function public.trz_create_vehicle(uuid, text, text) from public;
revoke all on function public.trz_update_vehicle(uuid, uuid, text, text) from public;
revoke all on function public.trz_set_vehicle_active(uuid, uuid, boolean) from public;
revoke all on function public.trz_link_driver_login(uuid, uuid, uuid, text) from public;
revoke all on function public.trz_unlink_driver_login(uuid, uuid) from public;

grant execute on function public.trz_create_driver(uuid, text, text, text)          to authenticated, service_role;
grant execute on function public.trz_update_driver(uuid, uuid, text, text, text)    to authenticated, service_role;
grant execute on function public.trz_set_driver_active(uuid, uuid, boolean)         to authenticated, service_role;
grant execute on function public.trz_create_vehicle(uuid, text, text)               to authenticated, service_role;
grant execute on function public.trz_update_vehicle(uuid, uuid, text, text)         to authenticated, service_role;
grant execute on function public.trz_set_vehicle_active(uuid, uuid, boolean)        to authenticated, service_role;
grant execute on function public.trz_link_driver_login(uuid, uuid, uuid, text)      to authenticated, service_role;
grant execute on function public.trz_unlink_driver_login(uuid, uuid)                to authenticated, service_role;
