-- 088 · AT-COM-002 (TRZ-CUS, wave 8) · creating, correcting and deactivating a customer, and the
-- registration of the routes that do it.
--
-- Lane range 085-088, the last file of it. Rule 9: references only LOWER ranges —
-- `customer_relationships` (platform), `customer_tax_identities` (dom070), `trz_require_any`
-- (dom080), `trz_write_paths` (dom063), `trz_customer_dependents` (dom085),
-- `trz_customer_detail` (dom087).
--
-- WHAT DID NOT EXIST BEFORE THIS FILE. Nothing in this product creates a customer. The seven demo
-- customers were written by seed scripts; `public.generate_customer_code` and the vendor-sync
-- trigger create relationships as a side effect of the PLATFORM's own vendor flow, which is a
-- different act with a different starting point. Wave 7 made a customer's GSTIN real, constrained
-- and legally load-bearing, and there has been no way to type one in.
--
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- THE SPLIT, AND WHY IT IS THE SHAPE IT IS.
--
-- Creating a customer needs ONE elevated act and no more: a counterparty needs an ACCOUNT of its
-- own, because `customer_relationships.customer_account_id` is NOT NULL and unique per LSP, and
-- `public.create_team_account` is granted to service_role only while the only INSERT policy on
-- `public.accounts` (`create_lsp_account_policy`) admits `account_type = 'lsp'` — which a customer
-- is not. So exactly that act is a SECURITY DEFINER function, and it is the smallest one that can
-- be written: it checks `customers.manage`, it creates one shell account, it returns the id.
--
-- Everything else — the relationship row, the GST identity, the status change — runs SECURITY
-- INVOKER, so dom085's restrictive policies decide, and a seat without `customers.manage` is
-- refused by Postgres and not merely by this code. That is the difference TRZ-CFG named in
-- routes/cfg.ts: a definer function is a way around RLS, so it must cover only what cannot be done
-- without it. Wrapping the whole create in a definer function would have made the pgTAP claim
-- "RLS refuses this seat" untestable, because nothing would ever have reached RLS.
--
-- NO MEMBERSHIP IS CREATED ON THE COUNTERPARTY ACCOUNT, and that is a deliberate departure from
-- `public.create_team_account`, which inserts one for the caller. ADR-013 §2.1: a customer
-- principal holds `owner` on its OWN account and no membership on the operator's. Handing the
-- operator `owner` on the customer's account is the mirror of the seat dom080 spent a migration
-- refusing to grant. The shell account is readable to the operator through
-- `accounts_read_via_relationships` and through `primary_owner_user_id`, which is all the customer
-- screen needs; the customer's own portal seat is created by the platform's invitation path when
-- and if the customer is invited.

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- THE ONE ELEVATED ACT
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.trz_provision_counterparty_account(p_account uuid, p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  -- Checked HERE and not only in the caller: this function can create an account, so it must not be
  -- usable as a general account factory by anything that can reach EXECUTE on it.
  perform public.trz_require_any(p_account, array['customers.manage'], 'create a customer');
  if p_name is null or length(btrim(p_name)) = 0 then
    raise exception using errcode = '23514', message = 'A customer needs a name.';
  end if;

  -- account_type 'shipper' is the default and it is the correct one: the customer of a logistics
  -- operator IS the shipper. `slug` is left null so kit.set_slug_from_account_name generates and
  -- de-duplicates it, exactly as it does for every other team account on the platform.
  insert into public.accounts (name, is_personal_account, primary_owner_user_id)
  values (btrim(p_name), false, (select auth.uid()))
  returning id into v_id;
  return v_id;
end $$;
comment on function public.trz_provision_counterparty_account(uuid, text) is
  'AT-COM-002 · the ONE elevated act in the customer create path: a shell account for the counterparty, because customer_account_id is NOT NULL and public.accounts admits no non-LSP INSERT from an authenticated session. Demands customers.manage. Creates no membership (ADR-013 §2.1).';
revoke all on function public.trz_provision_counterparty_account(uuid, text) from public;
grant execute on function public.trz_provision_counterparty_account(uuid, text) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- CREATE
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- `p_identity` is optional. An unregistered customer, or one whose GST papers have not arrived, is
-- a real customer and is created without one; the list marks it as not invoiceable and the invoice
-- generator refuses it, which is dom070's design and not a gap this function should paper over by
-- inventing a placeholder GSTIN.
create or replace function public.trz_create_customer(
  p_account       uuid,
  p_code          text,
  p_name          text,
  p_contact_name  text default null,
  p_contact_email text default null,
  p_contact_phone text default null,
  p_identity      jsonb default null)
returns jsonb
language plpgsql
security invoker
set search_path = public, extensions
as $$
declare
  v_acct uuid;
  v_id   uuid;
  v_code text := nullif(btrim(coalesce(p_code, '')), '');
begin
  perform public.trz_require_any(p_account, array['customers.manage'], 'create a customer');

  -- The platform will generate a code (`public.set_customer_code` trigger, prefix + sequence) if
  -- none is given. It is offered rather than forced because Broekman's codes are theirs: DEMO-C1
  -- and OTH-C1 in this build are hand-assigned, and a system that renames a customer's code on
  -- creation is one an operations team has to work around on day one.
  v_acct := public.trz_provision_counterparty_account(p_account, p_name);

  -- SECURITY INVOKER from here down: dom085's restrictive policy is what admits or refuses this.
  insert into public.customer_relationships
    (lsp_account_id, customer_account_id, customer_name, customer_code,
     primary_contact_name, primary_contact_email, primary_contact_phone)
  values (p_account, v_acct, btrim(p_name), v_code,
          nullif(btrim(coalesce(p_contact_name, '')), ''),
          nullif(btrim(coalesce(p_contact_email, '')), ''),
          nullif(btrim(coalesce(p_contact_phone, '')), ''))
  returning id into v_id;

  if p_identity is not null then
    perform public.trz_upsert_customer_identity(p_account, v_id, p_identity);
  end if;

  return public.trz_customer_detail(p_account, v_id);
end $$;
comment on function public.trz_create_customer(uuid, text, text, text, text, text, jsonb) is
  'AT-COM-002 · create a customer: a shell counterparty account, the relationship row, and optionally the GST identity. SECURITY INVOKER apart from the account, so dom085''s customers.manage policy is what admits the write.';
revoke all on function public.trz_create_customer(uuid, text, text, text, text, text, jsonb) from public;
grant execute on function public.trz_create_customer(uuid, text, text, text, text, text, jsonb) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- THE GST IDENTITY · one writer, used by create and by update
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- Every value goes to the column UNCHANGED except for trimming and upper-casing the two
-- identifiers, which is a transcription convenience and not a correction: 33aaacp1234p1zl and
-- 33AAACP1234P1ZL are the same registration written by two people, whereas 33AAACP1234P1ZM is a
-- different string and this function must not turn it into a valid one. Everything else is dom070's
-- CHECKs to decide, and their refusals are translated by dom086 rather than pre-empted here.
create or replace function public.trz_upsert_customer_identity(
  p_account uuid, p_customer uuid, p_identity jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public, extensions
as $$
declare v_row public.customer_tax_identities;
begin
  perform public.trz_require_any(p_account, array['customers.manage'], 'change a customer''s GST identity');

  insert into public.customer_tax_identities
    (account_id, customer_id, legal_name, gstin, pan, billing_address, billing_city, billing_pin,
     state_of_supply, registration_type, invoice_format)
  values (
    p_account, p_customer,
    nullif(btrim(coalesce(p_identity->>'legal_name', '')), ''),
    nullif(btrim(upper(coalesce(p_identity->>'gstin', ''))), ''),
    nullif(btrim(upper(coalesce(p_identity->>'pan', ''))), ''),
    btrim(coalesce(p_identity->>'billing_address', '')),
    nullif(btrim(coalesce(p_identity->>'billing_city', '')), ''),
    nullif(btrim(coalesce(p_identity->>'billing_pin', '')), ''),
    btrim(coalesce(p_identity->>'state_of_supply', '')),
    coalesce(nullif(btrim(coalesce(p_identity->>'registration_type', '')), ''), 'regular'),
    coalesce(nullif(btrim(coalesce(p_identity->>'invoice_format', '')), ''), 'individual'))
  on conflict (account_id, customer_id) do update set
    legal_name        = excluded.legal_name,
    gstin             = excluded.gstin,
    pan               = excluded.pan,
    billing_address   = excluded.billing_address,
    billing_city      = excluded.billing_city,
    billing_pin       = excluded.billing_pin,
    state_of_supply   = excluded.state_of_supply,
    registration_type = excluded.registration_type,
    invoice_format    = excluded.invoice_format,
    last_modified     = now()
  returning * into v_row;

  return to_jsonb(v_row);
end $$;
comment on function public.trz_upsert_customer_identity(uuid, uuid, jsonb) is
  'AT-COM-002 · the ONE writer of public.customer_tax_identities from a screen. Trims and upper-cases the two identifiers; validates nothing, because dom070''s CHECKs are the only authority on whether a value is a GSTIN and dom086 is the only translation of their refusals.';
revoke all on function public.trz_upsert_customer_identity(uuid, uuid, jsonb) from public;
grant execute on function public.trz_upsert_customer_identity(uuid, uuid, jsonb) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- UPDATE
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- THE CUSTOMER CODE IS NOT IN THE PATCH, ON PURPOSE. It is printed on every lorry receipt and tax
-- invoice already issued to this customer and it is the join key in the reporting projection, so
-- changing it silently re-labels history. Correcting a code is a migration with a decision behind
-- it, not a form field. A caller that sends `customer_code` is told so rather than having it
-- ignored, because a field that looks editable and is not is the same defect as a green test that
-- never fails.
create or replace function public.trz_update_customer(
  p_account uuid, p_customer uuid, p_patch jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public, extensions
as $$
declare v_n int;
begin
  perform public.trz_require_any(p_account, array['customers.manage'], 'change a customer');

  if p_patch ? 'customer_code' then
    raise exception using errcode = '0A000',   -- feature_not_supported
      message = 'A customer code cannot be changed here.',
      hint    = 'The code is printed on every document already issued to this customer and is the join key in the reports. Changing it would re-label that history.';
  end if;
  if p_patch ? 'customer_status' then
    raise exception using errcode = '0A000',
      message = 'Use the activate / deactivate action to change a customer''s status.',
      hint    = 'Deactivation is recorded as its own act so that "stopped trading" is distinguishable from "someone edited a field".';
  end if;

  update public.customer_relationships set
    customer_name         = coalesce(nullif(btrim(coalesce(p_patch->>'customer_name', '')), ''), customer_name),
    -- The three contact columns accept an EXPLICIT null (json null) as "clear this", and absence as
    -- "leave it". `?` distinguishes the two; coalesce alone cannot, and a contact that cannot be
    -- removed is how a departed person keeps receiving a customer's invoices.
    primary_contact_name  = case when p_patch ? 'primary_contact_name'  then nullif(btrim(coalesce(p_patch->>'primary_contact_name','')),'')  else primary_contact_name end,
    primary_contact_email = case when p_patch ? 'primary_contact_email' then nullif(btrim(coalesce(p_patch->>'primary_contact_email','')),'') else primary_contact_email end,
    primary_contact_phone = case when p_patch ? 'primary_contact_phone' then nullif(btrim(coalesce(p_patch->>'primary_contact_phone','')),'') else primary_contact_phone end,
    updated_at            = now()
  where id = p_customer and lsp_account_id = p_account;
  get diagnostics v_n = row_count;

  -- ZERO ROWS IS NOT SUCCESS. RLS makes a refused UPDATE silent — it matches no rows and raises
  -- nothing — which is the failure mode the pgTAP suites in this build assert against everywhere
  -- else. Turning it into an error here is what makes the API able to say 403 instead of 200.
  if v_n = 0 then
    if exists (select 1 from public.customer_relationships where id = p_customer and lsp_account_id = p_account) then
      raise exception using errcode = '42501',
        message = 'You need customers.manage on this account to change a customer.';
    end if;
    raise exception using errcode = 'P0002', message = 'There is no such customer on this account.';
  end if;

  if p_patch ? 'tax_identity' and jsonb_typeof(p_patch->'tax_identity') = 'object' then
    perform public.trz_upsert_customer_identity(p_account, p_customer, p_patch->'tax_identity');
  end if;

  return public.trz_customer_detail(p_account, p_customer);
end $$;
comment on function public.trz_update_customer(uuid, uuid, jsonb) is
  'AT-COM-002 · correct a customer: name, primary contact, and the GST identity. Refuses customer_code and customer_status with a reason rather than ignoring them. Turns RLS''s silent zero-row refusal into a 42501 so a route can answer 403.';
revoke all on function public.trz_update_customer(uuid, uuid, jsonb) from public;
grant execute on function public.trz_update_customer(uuid, uuid, jsonb) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- DEACTIVATE · the thing that exists INSTEAD of deletion
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- `customer_status` already exists on the platform table with four values, and nothing in this
-- build has ever set it. That is the whole answer to "what do we do instead of deleting": the
-- column was there, and the erase path was the only one wired up.
create or replace function public.trz_set_customer_status(
  p_account uuid, p_customer uuid, p_status text)
returns jsonb
language plpgsql
security invoker
set search_path = public, extensions
as $$
declare v_n int; v_before text;
begin
  perform public.trz_require_any(p_account, array['customers.manage'], 'activate or deactivate a customer');
  if p_status is null or p_status not in ('active','inactive','pending','suspended') then
    raise exception using errcode = '23514',
      message = format('%L is not a customer status. Use active, inactive, pending or suspended.', p_status);
  end if;

  select customer_status into v_before from public.customer_relationships
   where id = p_customer and lsp_account_id = p_account;

  update public.customer_relationships
     set customer_status = p_status, updated_at = now()
   where id = p_customer and lsp_account_id = p_account;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    if v_before is not null then
      raise exception using errcode = '42501',
        message = 'You need customers.manage on this account to activate or deactivate a customer.';
    end if;
    raise exception using errcode = 'P0002', message = 'There is no such customer on this account.';
  end if;

  return jsonb_build_object(
    'customer_id', p_customer,
    'from', v_before,
    'to', p_status,
    -- Said explicitly, because it is the reason deactivation is an acceptable answer to "remove
    -- this customer": nothing already issued disappears.
    'kept', public.trz_customer_dependents(p_account, p_customer));
end $$;
comment on function public.trz_set_customer_status(uuid, uuid, text) is
  'AT-COM-002 · deactivate instead of erase. Sets customer_relationships.customer_status, which the platform has carried since 2025 and nothing has ever written, and returns what is KEPT so the caller can say that rather than imply it.';
revoke all on function public.trz_set_customer_status(uuid, uuid, text) from public;
grant execute on function public.trz_set_customer_status(uuid, uuid, text) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- THE WRITE-PATH REGISTRY · dom063
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- packages/domain/tests/pltNegativePaths.integration.test.ts derives every HTTP path from
-- packages/demo-api/**.ts and fails when one is not registered here — in BOTH directions, so a row
-- for a route nobody serves fails it too. These are the seven this lane adds.
--
-- `re:/cus/customers/(` is the key the census emits for a route matched with
-- ``new RegExp(`^/cus/customers/(${UUID})$`)``: its scanner captures up to the first `$`, so the
-- detail, the patch and the delete share one path_key and are told apart by `method`. That is the
-- same shape `re:/plt/vendors/(` already has.
insert into public.trz_write_paths (path_key, method, command, surface, audience, is_write, required_permissions, personas_today, note) values

('/cus/*',            'GET',    '', 'admin', 'staff', false, '{}', '{}',
  'Prefix guard. The rows below are the routes it covers.'),
('/cus/reference',    'GET',    '', 'admin', 'staff', false, '{customers.view,customers.manage}', '{}',
  'AT-COM-003 · what the customer form may offer: the GST state list, the registration types and the invoice formats, plus dom086''s constraint-to-message table. Served from ONE source (packages/domain/src/gstStateCodes.ts) and asserted against public.gst_state_code, so the form and the CHECK cannot disagree about what a state is.'),
('/cus/customers',    'GET',    '', 'admin', 'staff', false, '{customers.view,customers.manage}', '{}',
  'AT-COM-003 · the customer list, searchable by code, trading name, legal name or GSTIN, with whether each one can be issued a tax invoice at all.'),
('/cus/customers',    'POST',   '', 'admin', 'staff', true,  '{customers.manage}', '{}',
  'AT-COM-002 · create a customer. Creates the counterparty ACCOUNT too, because customer_account_id is NOT NULL and unique per LSP.'),
('re:/cus/customers/(', 'GET',  '', 'admin', 'staff', false, '{customers.view,customers.manage}', '{}',
  'AT-COM-003 · one customer: GST identity, PAN, state of supply, billing address, contacts, and what stands against erasing it. An id from another tenant answers 404, not 403.'),
('re:/cus/customers/(', 'PATCH','', 'admin', 'staff', true,  '{customers.manage}', '{}',
  'AT-COM-002 · correct a customer and its GST identity. Refuses customer_code and customer_status with a reason.'),
('re:/cus/customers/(', 'DELETE','','admin', 'staff', true,  '{customers.manage}', '{}',
  'AT-COM-002 · ALWAYS REFUSES, 409, naming what exists against the customer and pointing at deactivation. Registered as a write path even though it never writes: it is the act an operator will try, and answering it with a sentence is the whole point. dom085''s policy and trigger refuse it independently of this route.'),
('/cus/customers/status', 'POST','', 'admin', 'staff', true, '{customers.manage}', '{}',
  'AT-COM-002 · activate or deactivate. The thing that exists instead of deletion.')

on conflict do nothing;
