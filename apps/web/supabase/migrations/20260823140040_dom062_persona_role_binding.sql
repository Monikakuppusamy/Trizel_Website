-- 062 · TRZ-PLT · field_personas stops being an authority and becomes a projection.
--
-- THE PROBLEM. public.field_personas (migration 010) is labelled DEMO ONLY and is replaced by
-- Supabase Auth on landing (T-1602). Until this file, its `persona` column was nonetheless the ONLY
-- thing deciding what a session could do: the demo API resolves it at sign-in and every route gates
-- on the string. Two independent facts about the same person — `field_personas.persona` and
-- `accounts_memberships.account_role` — could disagree with nothing to notice, and the one that won
-- was the demo one.
--
-- WHAT THIS DOES. It makes the demo value a DERIVED view of the platform value:
--   · trz_personas_for_role states, once, which personas a platform role may legitimately present;
--   · a BEFORE INSERT OR UPDATE trigger on field_personas REFUSES a row outside that set;
--   · trz_persona_role_drift() is the census for the other direction — a membership changed after
--     the persona row was written — and pgTAP asserts it is empty for the demo tenant.
--
-- IT FOUND ONE ON ITS FIRST RUN, on the real seed rather than on a fixture: `kavitha`, the
-- commercial desk, was seeded with persona `operations` while holding the platform role
-- `lsp_account_manager`. Nothing in the build noticed, because nothing had ever compared the two.
-- The resolution is in the SET below, not in a special case: an account manager may legitimately
-- present as `supervisor` OR `operations`, because the demo API grants those two personas
-- byte-identical command lists (server.ts ALLOWED, ops.ts OPS_ALLOWED). A single canonical value
-- would have forced a rename of another lane's fixture to satisfy a distinction the running code
-- does not make.
--
-- WHAT T-1602 THEN HAS TO DO. Delete this file's trigger, delete field_personas, and change ONE
-- resolution in packages/demo-api/server.ts: today it reads `persona` from the demo table; after
-- the swap it reads `account_role` from accounts_memberships (or the JWT's app_metadata) and calls
-- trz_persona_for_role. The mapping, the matrix and every policy in migration 064 are unchanged by
-- the swap, because none of them mentions field_personas. That is the point of doing this now.
--
-- NOTHING HERE DROPS field_personas. The demo depends on it and no Supabase credentials exist yet.

-- ── the mapping, stated once ─────────────────────────────────────────────────────────────────
-- Which personas a platform role may present. FIRST element is canonical (what a new seat gets).
-- An empty array means "not a domestic operational seat" — the platform defaults (member, owner,
-- lsp_viewer, every shipper_*, customer, partner, vendor, subcontractor, invoice_*) all land here,
-- and that is reported by the drift census rather than silently accepted.
create or replace function public.trz_personas_for_role(p_role text)
returns public.field_persona[]
language sql
immutable
set search_path = ''
as $$
  select case p_role
    when 'lsp_driver'             then array['driver']::public.field_persona[]
    when 'lsp_airport_staff'      then array['airport']::public.field_persona[]
    when 'lsp_delivery_staff'     then array['delivery']::public.field_persona[]
    when 'lsp_accounts'           then array['finance']::public.field_persona[]
    when 'lsp_billing_specialist' then array['finance']::public.field_persona[]
    when 'lsp_operations_manager' then array['operations']::public.field_persona[]
    when 'lsp_management'         then array['management']::public.field_persona[]
    -- the supervisor seats. Two accepted values, not one: `supervisor` and `operations` carry
    -- IDENTICAL command lists in both catalogues, so insisting on one of them would be a rule the
    -- running code cannot justify. Canonical is `supervisor`; `operations` is accepted because the
    -- commercial desk is genuinely an ops-side seat that happens to need elevated permissions.
    when 'lsp_account_manager'    then array['supervisor','operations']::public.field_persona[]
    when 'lsp_owner'              then array['supervisor','operations']::public.field_persona[]
    else array[]::public.field_persona[]
  end;
$$;
comment on function public.trz_personas_for_role(text) is
  'The demo personas a platform role may legitimately present, canonical first. Empty means the role is not a domestic operational seat, which the drift census reports rather than hides.';

/** The canonical one, for anything that needs a single answer (trz_session_authority, invites). */
create or replace function public.trz_persona_for_role(p_role text)
returns public.field_persona
language sql
immutable
set search_path = ''
as $$
  select (public.trz_personas_for_role(p_role))[1];
$$;
comment on function public.trz_persona_for_role(text) is
  'The canonical persona for a platform role: the first of trz_personas_for_role. Null when the role is not a domestic operational seat.';

-- persona -> the CANONICAL platform role. The inverse, for "what role should a new seat of this
-- kind be given". Not injective in the other direction (finance is held by two roles), so this
-- names the one migration 061 defines rather than the legacy platform ancestor.
create or replace function public.trz_role_for_persona(p_persona public.field_persona)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_persona
    when 'driver'     then 'lsp_driver'
    when 'airport'    then 'lsp_airport_staff'
    when 'delivery'   then 'lsp_delivery_staff'
    when 'finance'    then 'lsp_accounts'
    when 'operations' then 'lsp_operations_manager'
    when 'supervisor' then 'lsp_account_manager'
    when 'management' then 'lsp_management'
    -- 'customer' has no LSP role on purpose: a customer principal is the customer side of a
    -- customer_relationships row and holds `owner` on its OWN account (ADR-013 / DEC-23). It must
    -- never hold a membership on the LSP's account at all.
    else null
  end;
$$;
comment on function public.trz_role_for_persona(public.field_persona) is
  'The platform role a new seat of this persona should be given. Used by the admin surface; the authority direction is trz_personas_for_role.';

-- ── the trigger · a persona may not contradict the role ──────────────────────────────────────
create or replace function public.trz_field_persona_matches_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role     text;
  v_accepted public.field_persona[];
begin
  select m.account_role into v_role
    from public.accounts_memberships m
   where m.user_id = new.user_id and m.account_id = new.account_id;

  -- No membership yet: the persona row may be written first (the demo seed does exactly that, and
  -- so will any invite flow). The drift census below is what catches a membership that never
  -- arrives or arrives contradicting.
  if v_role is null then
    return new;
  end if;

  v_accepted := public.trz_personas_for_role(v_role);

  -- The role is not a domestic operational seat. Nothing to contradict; the census reports it as
  -- UNMAPPED so it is visible rather than silently accepted.
  if cardinality(v_accepted) = 0 then
    return new;
  end if;

  if not (new.persona = any (v_accepted)) then
    raise exception using
      errcode = '42501',
      message = format('field_personas.persona %L contradicts the platform role %L held by this user on this account (accepted: %s).',
                       new.persona, v_role, array_to_string(v_accepted, ', ')),
      hint    = 'The platform role decides. Change accounts_memberships.account_role, or give this person a persona their role projects to (public.trz_personas_for_role).';
  end if;
  return new;
end $$;
comment on function public.trz_field_persona_matches_role() is
  'AT-PLT-015 · refuses a demo persona that disagrees with the platform role. The demo table may cache the answer; it may not invent a different one.';

drop trigger if exists trz_field_persona_matches_role_trg on public.field_personas;
create trigger trz_field_persona_matches_role_trg
  before insert or update of persona, user_id, account_id on public.field_personas
  for each row execute function public.trz_field_persona_matches_role();

-- ── the census · the direction a trigger on our own table cannot see ─────────────────────────
-- A membership can be changed after the persona row exists, and accounts_memberships is a PLATFORM
-- table this build does not put triggers on (BLK-05: platform objects are not altered). So the
-- disagreement is reported instead, and asserted empty by
-- migrations/tests/plt_persona_role_binding.test.sql for the demo tenant.
create or replace function public.trz_persona_role_drift()
returns table (
  account_id   uuid,
  user_id      uuid,
  display_name text,
  persona      public.field_persona,
  account_role text,
  accepted     public.field_persona[],
  problem      text
)
language sql
stable
security definer
set search_path = ''
as $$
  select fp.account_id, fp.user_id, fp.display_name, fp.persona,
         m.account_role,
         public.trz_personas_for_role(m.account_role) as accepted,
         case
           when m.account_role is null then 'no platform membership: this persona answers to nothing'
           when cardinality(public.trz_personas_for_role(m.account_role)) = 0
             then 'platform role is not a domestic operational seat: authorisation still rests on the demo persona'
           else 'persona contradicts the platform role'
         end as problem
    from public.field_personas fp
    left join public.accounts_memberships m
      on m.user_id = fp.user_id and m.account_id = fp.account_id
   where fp.is_active
     and (m.account_role is null
          or cardinality(public.trz_personas_for_role(m.account_role)) = 0
          or not (fp.persona = any (public.trz_personas_for_role(m.account_role))))
     -- A customer principal is deliberately not an LSP seat: it holds `owner` on its own account
     -- and no membership on the LSP's (ADR-013). That is the design, not drift.
     and fp.persona <> 'customer'::public.field_persona;
$$;
comment on function public.trz_persona_role_drift() is
  'AT-PLT-015 · every active field persona whose authorisation does NOT rest on a platform role. Empty is the claim; anything listed here is a seat the Supabase Auth swap (T-1602) would silently break.';
revoke all on function public.trz_persona_role_drift() from public;
grant execute on function public.trz_persona_role_drift() to authenticated, service_role;

-- ── what a session actually is, resolved from the platform and nothing else ──────────────────
-- The demo API resolves a persona at sign-in from field_personas. This function answers the same
-- question from accounts_memberships + role_permissions, which is what production will have, and it
-- is what routes/plt.ts and the negative suite ask. When T-1602 lands, this is already the answer.
create or replace function public.trz_session_authority(p_account uuid)
returns table (
  account_role      text,
  persona           public.field_persona,
  accepted_personas public.field_persona[],
  permissions       text[]
)
language sql
stable
security definer
set search_path = ''
as $$
  select m.account_role,
         public.trz_persona_for_role(m.account_role),
         public.trz_personas_for_role(m.account_role),
         coalesce((select array_agg(rp.permission::text order by rp.permission::text)
                     from public.role_permissions rp where rp.role = m.account_role), array[]::text[])
    from public.accounts_memberships m
   where m.user_id = (select auth.uid()) and m.account_id = p_account;
$$;
comment on function public.trz_session_authority(uuid) is
  'AT-PLT-011 made honest · the caller''s role, projected persona and full permission set, resolved from the PLATFORM tables. The client never asserts any of it; field_personas is not consulted.';
revoke all on function public.trz_session_authority(uuid) from public;
grant execute on function public.trz_session_authority(uuid) to authenticated, service_role;
