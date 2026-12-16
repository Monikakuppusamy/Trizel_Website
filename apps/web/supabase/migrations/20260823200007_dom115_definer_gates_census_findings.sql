-- 115 · TRZ-PLT · the four SECURITY DEFINER functions the CENSUS found, gated.
--
-- dom113 gated one of these by accident, dom114 gated three more by reading all 125 domestic
-- function bodies by hand, and PR #65 then turned that reading into a gate:
-- scripts/rls-coverage-audit.sql check f, UNGATED_DEFINER, run at cleanroom-verify.sh step 4b.
-- Its FIRST measurement was seven, and four of the seven were findings nobody had looked at.
-- This file closes those four. dom114 closed the other three, and with both merged the ceiling in
-- cleanroom-verify.sh step 4b goes to ZERO: an assertion rather than a ratchet over debt, which is
-- the second of that step's six checks to get there.
--
--   1 public.promote_customer_gst_identity(p_account_id uuid default null)   dom071
--   2 public.trz_driver_history(p_driver uuid)                              dom093
--   3 public.trz_vehicle_history(p_vehicle uuid)                            dom093
--   4 public.trz_notification_settings_owner(p_account uuid)                dom065
--     and, because of 4, public.trz_set_notification_config(...)            dom065
--
-- THE GATE IS dom113's AND dom114's, to the letter, because the discrimination it draws has been
-- argued twice already and nothing here is a new case. An END-USER session must hold a permission
-- on the account in question; a session with NO end user (the owner of the database, a migration,
-- a seed, service_role) is not asked. "End user" is NOT merely "auth.uid() is not null": PostgREST
-- serves an ANONYMOUS request with a role claim and no sub, so a session also counts as one when
-- the database role it arrived under is anon or authenticated. current_setting('role') is what
-- SET ROLE leaves behind and, unlike current_user, it is not replaced inside a definer body.
--
-- ── 1 · promote_customer_gst_identity · A CROSS-TENANT WRITE, AND THE WORST OF THE SEVEN ─────
-- The only one of the seven that WRITES, and the census found it rather than a person. It is
-- VOLATILE, granted to `authenticated`, and ITS ONE ARGUMENT DEFAULTS TO NULL, which its body
-- reads as "every tenant": `where (p_account_id is null or cr.lsp_account_id = p_account_id)`.
-- The upsert is `on conflict (account_id, customer_id) do update set`, so a signed-in session of
-- any tenant could OVERWRITE every other tenant's stored legal_name, gstin, pan, billing_address,
-- state_of_supply, registration_type and invoice_format, re-derived from that tenant's own
-- customer_relationships.customer_data. Those are the values printed at the top of a tax invoice.
-- It also inserts customer_contacts rows.
--
-- THE PERMISSION IS customers.manage, the write bar, not the view-or-manage pair dom114 chose for
-- trz_customer_dependents. That function is a READ the customer detail screen depends on; this one
-- writes statutory identity rows, and dom061 gives customers.manage to exactly the four roles that
-- may change customer master data (lsp_management, lsp_account_manager, lsp_owner, owner).
--
-- A SIGNED-IN SESSION MAY NOT PASS NULL AT ALL, for the same reason dom114 refused the all-tenant
-- persona census: "promote every tenant" is not a request any seat can be entitled to, and
-- silently narrowing it to the caller's own account would be a different function wearing this
-- one's name. It raises and says which account to name.
--
-- THE EXCEPTION MESSAGES ARE DELIBERATELY LEFT ALONE, and that is a change from what
-- docs/SEC-finding-ungated-definer-functions.md proposed. Two of them interpolate another
-- tenant's customer_code and, on a check_violation, `r.d - 'notes'` - that customer's whole
-- customer_data minus one key, GSTIN, PAN and billing address included. The finding called that a
-- second defect needing its own fix. It is not: it was only a disclosure BECAUSE the caller could
-- aim the function at a tenant that was not theirs. With the gate above, every row the loop can
-- reach belongs to an account the caller holds customers.manage on, so the message quotes the
-- caller their own data. The no-end-user path still iterates every tenant and can still raise with
-- any tenant's data in the text, and that caller is the owner of the database, who can read all of
-- it anyway. Rewriting the messages would cost the diagnostic ("naming the customer, instead of
-- reaching an invoice", dom071's own words, which gst_customer_tax_identity PRM-08 asserts) and
-- buy nothing.
--
-- ITS CALLERS, READ BEFORE THE GATE WAS WRITTEN, and both keep working UNCHANGED:
--   scripts/seed-demo-gst.sql       calls it with NULL ON PURPOSE - `select * into v_result from
--                                   public.promote_customer_gst_identity(null)` - and its header
--                                   says why: "the second LSP's customers are promoted by the same
--                                   call, which is what makes the isolation test's two sides real
--                                   data rather than one tenant plus an empty table." It runs
--                                   under psql as the owner, so there is no end user, so the NULL
--                                   refusal above does not apply to it. That is the whole reason
--                                   the gate is shaped around the end user and not around NULL.
--   migrations/tests/gst_customer_tax_identity.test.sql   PRM-01..09 call it with an explicit
--                                   account, after `set local role postgres` at line 28 and
--                                   BEFORE the file's first authenticate_as at line 194. So
--                                   auth.uid() is null and current_setting('role') is 'postgres':
--                                   no end user, unchanged. Checked by reading the file's auth
--                                   state line by line rather than assumed, because dom114's own
--                                   header records the case where that assumption was wrong
--                                   (rol_membership_authority PSN-03, where `set local role` did
--                                   not clear the claims and the call WAS an end-user call).
--   dom085                          mentions it only in a comment, explaining that its restrictive
--                                   policies are scoped `to authenticated` and therefore leave
--                                   this definer function working.
--
-- ── 2 and 3 · trz_driver_history, trz_vehicle_history · COUNTS FOR ANY ENTITY ID ──────────────
-- Both take an entity id from the caller and constrain it to nothing. trz_driver_history resolves
-- the driver's OWN account_id out of the row to count lr_documents and domain_events against it,
-- so it reaches another tenant's data by design once the id is in hand; trz_vehicle_history does
-- not read account_id at all, counting house_records and transport_legs straight off vehicle_id.
-- Same family as dom114's trz_customer_dependents, which is the precedent for the fix.
--
-- THE ACCOUNT IS RESOLVED FROM THE ROW, SO NEITHER SIGNATURE CHANGES. public.drivers and
-- public.vehicles both carry `account_id uuid not null` (dom007), which is what makes this
-- possible without adding a parameter - and adding one would start a second overload beside the
-- existing function rather than replacing it, the defect check-stale-redefinition.py section 3
-- exists to catch and dom114 section 1 had to handle with an explicit drop. `create or replace`
-- here replaces, because name and argument types are both unchanged.
--
-- THE PERMISSION IS trz_fleet_read_permissions() (reference_data.view | reference_data.manage),
-- which is not a judgement call: dom094's trz_fleet_drivers and trz_fleet_vehicles already demand
-- exactly that pair and then call these two through `cross join lateral`, so this denies nothing
-- that works today and dom113 used the same pair's write half in the same lane.
--
-- AN UNKNOWN ID IS REFUSED, NOT ANSWERED WITH ZEROS, and that falls out of the gate rather than
-- needing a branch: the account sub-select returns NULL, trz_has_any(NULL, …) matches no
-- membership row, and trz_require_any raises. It is also the right answer. Refusing another
-- tenant's driver while returning zeros for an unknown uuid would make this function an existence
-- oracle - "is this uuid a driver somewhere" - answerable by the difference between the two
-- replies. One reply for both, so there is no difference to read.
--
-- BOTH BECOME plpgsql, because a `language sql` function cannot raise, which is the same reason
-- dom114 moved trz_config_actor and trz_customer_dependents. The bodies below are dom093's,
-- unchanged, wrapped in `return query`. No cast was needed: dom093 already writes `count(*)::int`
-- against a declared `int`, and the cast is what dom114's header records going wrong when
-- RETURN QUERY stopped coercing what the SQL function's result type used to coerce.
--
-- THEIR CALLERS:
--   dom094 trz_fleet_drivers(p_account)    gates on trz_fleet_read_permissions() first, then
--                                          `cross join lateral trz_driver_history(d.id)` over the
--                                          account's own drivers: a no-op. Note this runs the
--                                          permission check once per driver row now, which is a
--                                          cost and not a defect; dom113 accepted the same when it
--                                          gated trz_fleet_identity_drift, called from this very
--                                          function.
--   dom094 trz_fleet_vehicles(p_account)   the same, for vehicles.
--   dom094 trz_set_driver_active(...)      gates on trz_fleet_write_permissions() - a strict
--                                          superset of the read pair - and then reads
--                                          `(trz_driver_history(v.id)).total` for the row it just
--                                          updated: a no-op.
--   migrations/tests/flt_fleet_management.test.sql   ERA-02, ERA-03, ERA-04 and DCT-05 call
--                                          trz_driver_history DIRECTLY, and they are the one place
--                                          in the repository where it is called WITH an end user:
--                                          line 298 is `authenticate_as('flt_mgmt')`. They keep
--                                          working, and that is measured rather than hoped for -
--                                          line 178 of the same file has flt_mgmt reading
--                                          trz_fleet_drivers, which demands the same pair, so the
--                                          seat provably holds it. The drivers they name are on
--                                          fltteam, the account flt_mgmt is a member of.
--
-- ── 4 · trz_notification_settings_owner · ONE CONFIG VALUE, AND A WRITE PATH IN THE WAY ──────
-- Returns tenant_config's notifications.settings_owner for any account, or the literal
-- 'ops_managed'. The smallest disclosure of the seven and the one
-- docs/SEC-finding-ungated-definer-functions.md proposed PINNING AS DEBT rather than gating,
-- because gating it needs a decision rather than a reflex. The founder's instruction was to gate
-- all four, and the decision the finding asked for is below.
--
-- THE PERMISSION IS THE NOTIFICATIONS TRIPLE (notifications.view | notifications.manage |
-- notifications.dispatch), which is the bar its two READ callers already set: dom066's and
-- dom108's trz_notification_settings(p_account, p_customer) both raise 42501 on exactly that
-- triple before they reach this function.
--
-- AND THAT BAR BREAKS THE WRITE PATH, WHICH IS WHY THIS FILE TOUCHES A FIFTH FUNCTION.
-- dom065's trz_set_notification_config is SECURITY DEFINER *for the express purpose* of serving a
-- caller who holds nothing at all on the LSP account - its own header says so: "the
-- customer_editable branch must be able to act for a caller who holds NO membership on the LSP
-- account at all; the branch it takes is decided by the tenant_config key". Its FIRST statement is
--
--     v_owner := public.trz_notification_settings_owner(p_account);
--
-- read BEFORE any permission check, because v_owner is what decides WHICH permission applies. Gate
-- the helper on the triple and a customer acting on its own relationship - who holds a role on the
-- CUSTOMER's account and nothing on the operator's - is refused by the nested read before it can
-- reach the customer_editable branch it is entitled to. That path is live (demo-api
-- routes/plt.ts:210-215, packages/domain/src/settingsConfig.ts, the admin Notifications screen)
-- and HAS NO pgTAP COVERAGE AT ALL, so the breakage would have been silent. It was found by
-- reading the caller, which is the step dom114's header is a worked example of.
--
-- THE FIX IS TO STOP LAUNDERING AN AUTHORISATION DECISION THROUGH A DISCLOSURE FUNCTION. What the
-- write path needs is not "tell the caller who owns these settings", it is "tell ME, so I can
-- choose which rule to enforce" - an internal decision input, consumed by a definer function that
-- then makes its own authorisation decision and never returns the value. So
-- trz_set_notification_config reads tenant_config DIRECTLY, with the same coalesce and the same
-- default, and the shared helper carries the strict bar for the read surfaces that actually hand
-- the value to a caller. The alternative - widening the helper's bar to also accept any customer
-- of the account - would have made the disclosure function the union of two unrelated entitlements
-- in order to keep one caller working, and the next reader could not tell which half was load
-- bearing.
--
-- The re-definition is based on dom065's body, which is the ONLY definition of this function in
-- the set (checked: dom108 re-defines trz_notification_settings, the read, and not this). Nothing
-- in it changes except that one assignment. check-stale-redefinition.py would catch it if that
-- were not true, which is the point of running it before this file was written rather than after.
--
-- NEW pgTAP COVERAGE, in migrations/tests/plt_definer_gates_dom115.test.sql, because this file
-- changes a shipped path that nothing tested. The customer_editable branch gets the assertion it
-- never had, from the seat that has no membership on the operator's account.
--
-- ── WHAT THIS DELIBERATELY DOES NOT DO ───────────────────────────────────────────────────────
-- * It does not touch dom114's three. That file replaces different functions, so the two never
--   conflicted, and the census reads 0 with both applied. Measured, not assumed: 7 before either,
--   3 with this file alone on a tree without dom114, 0 with both.
-- * It does not touch the platform layer. 91 platform functions have this exact shape and the
--   census reports them as context for the reason check-stale-redefinition.py gives: Malvin's
--   history is immutable and already applied, and a domestic migration changing one of its
--   functions is how a merge becomes a production incident.
-- * It does not change promote_customer_gst_identity's `set search_path = public, extensions` to
--   the empty string the rest of the lane uses. Every object its body names is already
--   schema-qualified, so the change would probably be inert - and "probably inert" is not a reason
--   to make an unrelated edit inside the one function here that writes to five tables. It is
--   pinned, so it is not a search-path hijack risk; the census reports unpinned definer functions
--   separately (DEFINER_SEARCH_PATH_UNPINNED, 30, all platform) and this is not one of them.
-- * It does not change what any of the five functions returns to a caller that is entitled to it.
--
-- ── ROLLING IT BACK BY HAND ──────────────────────────────────────────────────────────────────
-- This file only re-defines functions earlier migrations own, so scripts/generate-reverse.py gives
-- it a declared no-op per-file reverse, exactly as dom097's, dom113's and dom114's. The combined
-- REVERSE.sql covers it, because it drops these functions along with the rest. To take this file
-- back ALONE, re-run dom071's create for promote_customer_gst_identity(uuid), dom093's for
-- trz_driver_history(uuid) and trz_vehicle_history(uuid), and dom065's for
-- trz_notification_settings_owner(uuid) and trz_set_notification_config(uuid, uuid, text,
-- notification_channel, boolean, uuid[]). No signature changes, so there is nothing to drop first
-- and no window in which a call is ambiguous.

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- 1 · public.promote_customer_gst_identity
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- Same signature, same search_path, same body. A gate in front, and nothing else.
create or replace function public.promote_customer_gst_identity(p_account_id uuid default null)
returns table (promoted integer, skipped integer)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_promoted integer := 0;
  v_skipped  integer := 0;
  r          record;
begin
  if (select auth.uid()) is not null
     or coalesce(current_setting('role', true), '') in ('anon', 'authenticated') then
    if p_account_id is null then
      raise exception using
        errcode = '42501',
        message = 'Name an account: promoting every tenant''s customer GST identities is not available to a signed-in session.';
    end if;
    perform public.trz_require_any(p_account_id, array['customers.manage'],
                                   'promote customer GST identities onto the tax-identity columns');
  end if;

  -- dom071's body from here down, unchanged.
  for r in
    select cr.id, cr.lsp_account_id, cr.customer_code, cr.customer_name,
           coalesce(cr.customer_data, '{}'::jsonb) as d
      from public.customer_relationships cr
     where (p_account_id is null or cr.lsp_account_id = p_account_id)
     order by cr.lsp_account_id, cr.customer_code
  loop
    -- No GST identity on file at all is the ORDINARY case, not an error: a customer may be
    -- unregistered, or simply not yet have had its identity collected. Counted and skipped.
    if r.d->>'gstin' is null and r.d->>'billing_address' is null then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    -- A GSTIN with no address cannot produce a compliant invoice recipient block.
    if r.d->>'billing_address' is null or btrim(r.d->>'billing_address') = '' then
      raise notice 'promote_customer_gst_identity: % has a GSTIN but no billing_address; skipped', r.customer_code;
      v_skipped := v_skipped + 1;
      continue;
    end if;
    if public.gst_state_code(r.d->>'state') is null then
      raise exception 'promote_customer_gst_identity: customer % has state "%" which is not a GST state',
        r.customer_code, coalesce(r.d->>'state', '<null>');
    end if;

    -- The table's own CHECK constraints are the authority on what a GSTIN and a PAN are. A value
    -- that is not a GSTIN raises HERE, naming the customer, instead of reaching an invoice.
    begin
      insert into public.customer_tax_identities
        (account_id, customer_id, legal_name, gstin, pan, billing_address, billing_city, billing_pin,
         state_of_supply, registration_type, invoice_format)
      values (
        r.lsp_account_id, r.id,
        nullif(btrim(coalesce(r.d->>'legal_name', r.customer_name)), ''),
        nullif(btrim(upper(coalesce(r.d->>'gstin',''))), ''),
        nullif(btrim(upper(coalesce(r.d->>'pan',''))), ''),
        btrim(r.d->>'billing_address'),
        nullif(btrim(coalesce(r.d->>'city','')), ''),
        nullif(btrim(coalesce(r.d->>'pin','')), ''),
        btrim(r.d->>'state'),
        case when nullif(btrim(coalesce(r.d->>'gstin','')), '') is null then 'unregistered' else 'regular' end,
        coalesce(nullif(btrim(coalesce(r.d->>'invoice_format','')), ''), 'individual'))
      on conflict (account_id, customer_id) do update set
        legal_name      = excluded.legal_name,
        gstin           = excluded.gstin,
        pan             = excluded.pan,
        billing_address = excluded.billing_address,
        billing_city    = excluded.billing_city,
        billing_pin     = excluded.billing_pin,
        state_of_supply = excluded.state_of_supply,
        registration_type = excluded.registration_type,
        invoice_format  = excluded.invoice_format,
        last_modified   = now();
    exception when check_violation then
      raise exception 'promote_customer_gst_identity: customer % carries an invalid GST identity in customer_data (%): %',
        r.customer_code, r.d - 'notes', sqlerrm;
    end;
    v_promoted := v_promoted + 1;

    -- The finance contact rides along, into dom020's customer_contacts and not into a second
    -- contacts table. Only when the customer has none of that kind already, so re-running this is
    -- an upsert of the identity and a no-op for the contact.
    if nullif(btrim(coalesce(r.d->>'finance_contact_email','')), '') is not null
       and not exists (select 1 from public.customer_contacts c
                        where c.account_id = r.lsp_account_id and c.customer_id = r.id and c.kind = 'finance') then
      insert into public.customer_contacts (account_id, customer_id, kind, name, email, is_default, is_active)
      values (r.lsp_account_id, r.id, 'finance', 'Accounts · ' || r.customer_name,
              btrim(r.d->>'finance_contact_email'), true, true);
    end if;
  end loop;

  promoted := v_promoted;
  skipped  := v_skipped;
  return next;
end;
$$;
comment on function public.promote_customer_gst_identity(uuid) is
  'AT-GST-002 · moves a customer GST identity from customer_relationships.customer_data onto public.customer_tax_identities, and the finance contact into customer_contacts. Idempotent: an upsert of the identity, a no-op for the contact. dom115: a signed-in session must name an account and hold customers.manage on it; before this, its argument defaulting to NULL meant any authenticated caller could overwrite every tenant''s stored GSTIN, PAN and billing address. A session with no end user (a seed, a migration, the owner) may still promote across all tenants, which is what scripts/seed-demo-gst.sql does on purpose.';
revoke all on function public.promote_customer_gst_identity(uuid) from public;
grant execute on function public.promote_customer_gst_identity(uuid) to authenticated, service_role;

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- 2 · public.trz_driver_history
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- plpgsql now, only because a SQL function cannot raise. Same signature, so this REPLACES dom093's
-- and starts no overload.
create or replace function public.trz_driver_history(p_driver uuid)
returns table (
  lorry_receipts   int,
  transport_legs   int,
  documents_signed int,
  events_recorded  int,
  total            int
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     or coalesce(current_setting('role', true), '') in ('anon', 'authenticated') then
    -- The account comes off the driver's own row, so the signature does not change. An unknown
    -- id resolves to NULL, which matches no membership, so trz_require_any raises - the same
    -- refusal another tenant's driver gets, deliberately, so the two cannot be told apart.
    perform public.trz_require_any(
      (select d.account_id from public.drivers d where d.id = p_driver),
      public.trz_fleet_read_permissions(), 'read a driver''s history');
  end if;
  -- dom093's body, unchanged.
  return query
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
end $$;
comment on function public.trz_driver_history(uuid) is
  'AT-OPS-015 · what a driver would orphan if deleted: lorry receipts, transport legs, documents they signed and events they caused. dom115: a signed-in session must hold reference_data.view or reference_data.manage on the account the DRIVER belongs to, resolved from the row; before this it counted any driver uuid on the database for any authenticated caller. dom094''s trz_fleet_drivers already demands the same pair before calling this, so no shipped caller changes.';
revoke all on function public.trz_driver_history(uuid) from public;
grant execute on function public.trz_driver_history(uuid) to authenticated, service_role;

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- 3 · public.trz_vehicle_history
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- plpgsql for the same reason as section 2. Same signature, so this REPLACES dom093's.
create or replace function public.trz_vehicle_history(p_vehicle uuid)
returns table (lorry_receipts int, transport_legs int, total int)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     or coalesce(current_setting('role', true), '') in ('anon', 'authenticated') then
    -- dom093's body never read account_id at all, counting straight off vehicle_id. public.vehicles
    -- carries it (dom007), so the gate can resolve the tenant the body did not need.
    perform public.trz_require_any(
      (select v.account_id from public.vehicles v where v.id = p_vehicle),
      public.trz_fleet_read_permissions(), 'read a vehicle''s history');
  end if;
  -- dom093's body, unchanged.
  return query
  select (select count(*)::int from public.house_records h where h.vehicle_id = p_vehicle),
         (select count(*)::int from public.transport_legs t where t.vehicle_id = p_vehicle),
         (select count(*)::int from public.house_records h where h.vehicle_id = p_vehicle)
       + (select count(*)::int from public.transport_legs t where t.vehicle_id = p_vehicle);
end $$;
comment on function public.trz_vehicle_history(uuid) is
  'AT-OPS-015 · what a vehicle would orphan if deleted: lorry receipts and transport legs. dom115: a signed-in session must hold reference_data.view or reference_data.manage on the account the VEHICLE belongs to, resolved from the row; before this it counted any vehicle uuid on the database, and its body carried no tenant term at all.';
revoke all on function public.trz_vehicle_history(uuid) from public;
grant execute on function public.trz_vehicle_history(uuid) to authenticated, service_role;

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- 4 · public.trz_notification_settings_owner
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- plpgsql for the same reason. Same signature, so this REPLACES dom065's.
create or replace function public.trz_notification_settings_owner(p_account uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     or coalesce(current_setting('role', true), '') in ('anon', 'authenticated') then
    perform public.trz_require_any(p_account,
      array['notifications.view', 'notifications.manage', 'notifications.dispatch'],
      'read who owns this account''s notification settings');
  end if;
  -- dom065's body, unchanged.
  return coalesce((select value #>> '{}' from public.tenant_config
                    where account_id = p_account and key = 'notifications.settings_owner'),
                  'ops_managed');
end $$;
comment on function public.trz_notification_settings_owner(uuid) is
  'AT-SVC-010 · which side owns this account''s notification settings: the tenant_config key notifications.settings_owner, defaulting to ops_managed. dom115: a signed-in session must hold one of notifications.view / .manage / .dispatch on the account, the same triple dom066''s and dom108''s trz_notification_settings already demand before calling this. trz_set_notification_config no longer reads it: it needs the value as an authorisation INPUT, not as a disclosure, and reads tenant_config directly so the customer_editable branch still serves a caller with no membership on the operator''s account.';
revoke all on function public.trz_notification_settings_owner(uuid) from public;
grant execute on function public.trz_notification_settings_owner(uuid) to authenticated, service_role;

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- 5 · public.trz_set_notification_config · the write path section 4 would otherwise have broken
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- dom065's body, with ONE statement changed: `v_owner := public.trz_notification_settings_owner
-- (p_account)` becomes the tenant_config read that function performs. Everything else, including
-- every branch of the authorisation decision and every message, is dom065's.
--
-- WHY THE DIRECT READ IS CORRECT HERE AND NOT A BYPASS. This function is the one that decides who
-- may act; it needs the key to know WHICH rule to apply, and it never returns the value to the
-- caller. A gate on the helper would therefore be asking the caller to prove an entitlement to
-- information they are not being given, in order to be told whether they are allowed to write -
-- and for the customer_editable branch, whose whole purpose is to serve a caller with nothing on
-- this account, that entitlement does not exist and cannot be made to.
create or replace function public.trz_set_notification_config(
  p_account uuid, p_customer uuid, p_event text, p_channel public.notification_channel,
  p_enabled boolean, p_contact_ids uuid[] default null)
returns public.notification_configs
language plpgsql
security definer
set search_path = ''
as $$
declare v_owner text; v_ok boolean := false; v_row public.notification_configs;
begin
  -- dom115: was `v_owner := public.trz_notification_settings_owner(p_account);`. Same value, same
  -- default, read directly because it is this function's authorisation input and not an answer to
  -- the caller. See section 4 and section 5's headers.
  v_owner := coalesce((select value #>> '{}' from public.tenant_config
                        where account_id = p_account and key = 'notifications.settings_owner'),
                      'ops_managed');

  -- ops-managed (the decision): the caller must hold notifications.manage on the LSP account.
  if public.trz_has_any(p_account, array['notifications.manage']) then
    v_ok := true;

  -- customer_editable (the reversal): the caller must hold a role on the CUSTOMER's own account,
  -- for this exact relationship. Same shape as the relationship check in migration 035.
  elsif v_owner = 'customer_editable' then
    v_ok := exists (select 1 from public.customer_relationships cr
                     where cr.id = p_customer and cr.lsp_account_id = p_account
                       and public.has_role_on_account(cr.customer_account_id));
  end if;

  if not v_ok then
    raise exception using errcode = '42501',
      message = case when v_owner = 'ops_managed'
        then 'Notification settings for this account are ops-managed: you need notifications.manage to change them. (tenant_config key notifications.settings_owner)'
        else 'You are not the customer this configuration belongs to.' end;
  end if;

  if not exists (select 1 from public.customer_relationships cr where cr.id = p_customer and cr.lsp_account_id = p_account) then
    raise exception using errcode = 'P0002', message = 'That customer is not on this account.';
  end if;

  -- A contact that belongs to another customer is a mis-route, not a preference.
  if p_contact_ids is not null and exists (
       select 1 from unnest(p_contact_ids) cid
        where not exists (select 1 from public.customer_contacts cc
                           where cc.id = cid and cc.account_id = p_account and cc.customer_id = p_customer)) then
    raise exception using errcode = '23514',
      message = 'One of those contacts does not belong to this customer on this account.';
  end if;

  insert into public.notification_configs (account_id, customer_id, event_type, channel, enabled, contact_ids)
  values (p_account, p_customer, p_event, p_channel, coalesce(p_enabled, true), coalesce(p_contact_ids, '{}'::uuid[]))
  on conflict (account_id, customer_id, event_type, channel) do update
     set enabled = excluded.enabled,
         contact_ids = case when p_contact_ids is null then public.notification_configs.contact_ids else excluded.contact_ids end,
         last_modified = now()
  returning * into v_row;
  return v_row;
end $$;
comment on function public.trz_set_notification_config(uuid, uuid, text, public.notification_channel, boolean, uuid[]) is
  'AT-SVC-010 · toggle one event x channel for one customer. Honours tenant_config notifications.settings_owner: ops_managed demands notifications.manage; customer_editable also accepts the customer acting on its own relationship. Reversing the decision is that one row. dom115: reads that key directly instead of through trz_notification_settings_owner, which is now gated - the value is this function''s authorisation input, and the customer_editable branch exists precisely to serve a caller who holds nothing on the operator''s account.';
revoke all on function public.trz_set_notification_config(uuid, uuid, text, public.notification_channel, boolean, uuid[]) from public;
grant execute on function public.trz_set_notification_config(uuid, uuid, text, public.notification_channel, boolean, uuid[]) to authenticated, service_role;
