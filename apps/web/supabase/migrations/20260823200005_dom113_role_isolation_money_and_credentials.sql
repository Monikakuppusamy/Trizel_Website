-- 113 · TRZ-PLT · AT-PLT-014 follow-on · two role-isolation holes, closed at the database.
--
-- BOTH WERE MEASURED, not inferred, on a freshly built and seeded schema (every migration through
-- dom112, GRANT-BRIDGE, scripts/seed-demo.sql), RLS in force, signed in as the seeded driver `ravi`:
-- platform role lsp_driver, which holds exactly two permissions, shipments.view and
-- shipments.pickup. Both contradict a claim already made in writing, and this file fixes the claim
-- as well as the data path (see the CORRECTION block in dom064's header).
--
-- ── HOLE 1 · A DRIVER READ SELL-SIDE MONEY ───────────────────────────────────────────────────
--   credit_notes 1 of 1 · invoice_receipts 3 of 3 · rpt_invoice_facts 12 of 12 · rpt_po_facts 6 of 6
-- The same session correctly read ZERO from customer_invoices, vendor_rates and lr_cost_lines,
-- because dom064 gated them. dom064's header then said the three field roles "reach no money at
-- all". It had gated fourteen money tables (its sections 1 to 6) and said nothing about the others,
-- so the sentence was true of the tables it named and false as written. The test that backed it was titled "a field seat reads
-- zero money rows" and read four tables (one of which was not money).
--
-- THE FOUR TABLES FIRST REPORTED WERE A LOWER BOUND. Run as the driver over every relation in
-- `public`, with the money-looking columns of each, the census found SEVEN tables, not four:
--   credit_notes 1 · credit_note_lines 3 · invoice_receipts 3 · provision_entries 10 ·
--   rpt_invoice_facts 12 · rpt_invoice_lr_facts 18 · rpt_po_facts 6
-- and, through them, SIX report views the driver also read (rpt_consolidated_invoice_report,
-- rpt_customer_billing_report, rpt_customer_revenue_report, rpt_invoice_submission_report,
-- rpt_outstanding_report, rpt_po_utilisation_report). Those six are security_invoker (checked in
-- pg_class.reloptions, not assumed), so they read the facts tables under the CALLER's policies and
-- close with them. A view that was not security_invoker would have needed its own fix, and
-- pltNegativePaths.integration.test.ts now fails if one ever appears without a gated base.
--
-- provision_entries holds no amount. It is the receivables submission register (submitted,
-- couriered, credit days, due date) of the same invoice, so it takes the invoice chain's gate:
-- a driver has no more business with when an invoice was couriered than with what it totals.
--
-- ── HOLE 2 · ANY TENANT MEMBER READ EVERY COLLEAGUE'S CREDENTIALS ───────────────────────────
--   field_personas: 12 rows visible, 12 password hashes, 12 phone numbers, 12 usernames
-- dom010 gave the table four PERMISSIVE policies that ask only "is this caller a member of the
-- account" and a table-level `grant select, insert, update, delete ... to authenticated`.
-- demo_secret_hash is an UNSALTED SHA-256 of a single dictionary word, and the words are committed
-- in scripts/seed-demo*.sql, so reading the column IS the credential, offline and in seconds. The
-- phone number is worse than it was: DEC-19 made it the only sign-in credential on the handset.
--
-- THE SECOND PATH, found while closing the first, and not in the original report: trz_fleet_identity_drift
-- (dom093) is SECURITY DEFINER, granted to authenticated, and had no gate at all. Called with a
-- NULL account it returns the identity census of EVERY tenant, and its `detail` text embeds both
-- phone numbers ("the handset signs in on '+91...'"). Demonstrated with a driver of one tenant
-- reading another tenant's handset number from a planted row (rolled back). Closing the table and
-- leaving that door open would have changed the column grants and nothing else.
--
-- ── WHAT THIS DOES ───────────────────────────────────────────────────────────────────────────
-- PART 1 · the sell side, in the shape dom064 established: one RESTRICTIVE select policy per table,
-- `to authenticated`, asking trz_may_see with the same permission set the neighbouring table in the
-- chain already uses, so an invoice and its credit note are readable by the same people:
--   credit_notes, credit_note_lines, invoice_receipts, provision_entries,
--   rpt_invoice_facts, rpt_invoice_lr_facts   -> the customer_invoices set
--   rpt_po_facts                              -> the spend_authorisations set
-- Restrictive policies AND onto dom007's template, so nothing another lane wrote is dropped, and
-- they are scoped to `authenticated`, so the SECURITY DEFINER projectors and service_role are
-- untouched. Every one of these tables already has RLS enabled by its own domestic migration
-- (read from the migration source, not off a clean-room database).
--
-- PART 2 · field_personas, three layers, each of which narrows and none of which widens:
--   (a) COLUMN PRIVILEGES, the pattern dom106 used for ai_provider_api_keys. `authenticated`
--       keeps SELECT on the seven columns an ordinary screen needs (the timelines name colleagues
--       through display_name) and loses it on phone, demo_username and demo_secret_hash. Nobody
--       can write the two demo credential columns through the API either, so no session can plant
--       a hash it knows, and DELETE is withdrawn outright (nothing deletes a persona; see below).
--       The demo API signs in on the OWNER pool, where none of this applies.
--       The administrator's way to the handset number is unchanged: trz_fleet_drivers, a gated
--       SECURITY DEFINER read that returns persona_phone and demo_username to the eight roles
--       holding reference_data.view or manage, and never the hash.
--   (b) A RESTRICTIVE write gate on INSERT, UPDATE and DELETE asking
--       trz_membership_admin_permissions() (members.manage | roles.manage). That is the
--       permission dom080 says governs people management, and dom094 says it governs writing this
--       table: "Writing field_personas decides what a handset session may do". It is the helper
--       dom080 named "once so a route, a policy and a test cannot drift apart"; this is the
--       policy it was named for.
--   (c) THREE FUNCTIONS READ THE NARROWED COLUMNS AS THE CALLER and would have broken, found by
--       reading every reader before revoking anything:
--         trz_assert_handset_number_free  (dom094, invoker) read phone and demo_username
--         trz_update_driver               (dom094, invoker) read phone in an UPDATE's WHERE
--         trz_fleet_identity_drift        (dom093, definer) had no gate (the second path above)
--       Each is re-defined below with the smallest change that keeps its behaviour.
--
-- THE ASSUMPTION THAT THE BROAD WRITE POLICIES CARRY NO LOAD WAS CHECKED, and it holds for the
-- grants as they stand but not by construction. Four of the five permission-checked writers
-- (trz_update_driver, trz_set_driver_active, trz_link_driver_login, trz_unlink_driver_login) are
-- security INVOKER, so their UPDATE and INSERT run through these policies as the caller. They pass
-- only because every role holding reference_data.manage (lsp_account_manager, lsp_management,
-- lsp_owner, owner) also holds members.manage and roles.manage, measured on the live matrix. The
-- fifth, trz_set_member_role, is definer and unaffected. If a role is ever granted
-- reference_data.manage without a membership-admin permission, trz_update_driver and
-- trz_set_driver_active would stop moving the handset row and report success, which is exactly the
-- silent half-write dom094 warned about. plt_role_isolation.test.sql pins that coupling by name, so
-- the day the grants change it fails, rather than a driver record and a handset drifting apart.
--
-- ── WHAT THIS DELIBERATELY DOES NOT DO ───────────────────────────────────────────────────────
-- * domain_events carries money in its PAYLOAD (PO_CONSUMED and PO_CREDIT_RESTORED carry
--   amount_paise, and those two and SPEND_THRESHOLD_REACHED all carry balance_after_paise), and a
--   field seat reads every row. The handset's own feed selects four columns and never the payload, so this is a
--   direct-database exposure and not an API one; but it is real. Closing it means deciding which
--   event types are money across a loosely typed catalogue, which is a design decision and not a
--   gate, so it is recorded as a KNOWN, TESTED hole in the negative-path suite (it fails the day
--   somebody closes it) in the manner dom064 recorded public.locations.
-- * It does not narrow the permission sets dom064 chose. `analytics.view` is held by the platform's
--   `member`, `customer` and `partner` roles, so those still read what the new gates guard, exactly
--   as they already read customer_invoices. The claim is the narrow one: the three FIELD roles.
-- * The write gate on field_personas asks the permission and not "is the caller inside the
--   operator": shipper_account_manager holds members.manage and roles.manage on this platform
--   (dom080). No such seat exists on the operator's account (ADR-013) and cannot be created through
--   dom080-dom083; and since (a) removes the credentials from every caller's reach, the residual
--   exposure of a hypothetical seat is editing display_name, phone and is_active, not reading a hash.
--
-- ── ROLLING IT BACK BY HAND ──────────────────────────────────────────────────────────────────
-- This file only ALTERS objects earlier migrations own, so the generated per-file reverse is a
-- declared no-op (the same as dom064's and dom093's). The combined REVERSE.sql drops the tables and
-- takes all of this with them. To undo this file alone:
--   drop the ten policies named below (seven *_money_visibility, three field_personas_admin_*);
--   revoke select, insert, update on public.field_personas from authenticated, then
--   grant select, insert, update, delete on public.field_personas to authenticated;
--   re-create trz_assert_handset_number_free and trz_update_driver from dom094 and
--   trz_fleet_identity_drift from dom093.
-- Over-restoring the grant re-opens hole 2, so do that last and on purpose.

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- PART 1 · THE SELL SIDE
-- ═════════════════════════════════════════════════════════════════════════════════════════════

-- 1 · RECEIVABLES. The same set as customer_invoices (dom064 §3).
drop policy if exists "credit_notes_money_visibility" on public.credit_notes;
create policy "credit_notes_money_visibility" on public.credit_notes
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.view','invoices.create','invoices.process','invoices.admin','costs.view','analytics.view','reports.view'])));

drop policy if exists "credit_note_lines_money_visibility" on public.credit_note_lines;
create policy "credit_note_lines_money_visibility" on public.credit_note_lines
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.view','invoices.create','invoices.process','invoices.admin','costs.view','analytics.view','reports.view'])));

drop policy if exists "invoice_receipts_money_visibility" on public.invoice_receipts;
create policy "invoice_receipts_money_visibility" on public.invoice_receipts
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.view','invoices.create','invoices.process','invoices.admin','costs.view','analytics.view','reports.view'])));

drop policy if exists "provision_entries_money_visibility" on public.provision_entries;
create policy "provision_entries_money_visibility" on public.provision_entries
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.view','invoices.create','invoices.process','invoices.admin','costs.view','analytics.view','reports.view'])));

-- 2 · THE REPORTING PROJECTION. Invoice grain and invoice-line grain take the invoice set; the PO
--     grain takes the spend_authorisations set. The report views read these under the caller.
drop policy if exists "rpt_invoice_facts_money_visibility" on public.rpt_invoice_facts;
create policy "rpt_invoice_facts_money_visibility" on public.rpt_invoice_facts
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.view','invoices.create','invoices.process','invoices.admin','costs.view','analytics.view','reports.view'])));

drop policy if exists "rpt_invoice_lr_facts_money_visibility" on public.rpt_invoice_lr_facts;
create policy "rpt_invoice_lr_facts_money_visibility" on public.rpt_invoice_lr_facts
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.view','invoices.create','invoices.process','invoices.admin','costs.view','analytics.view','reports.view'])));

drop policy if exists "rpt_po_facts_money_visibility" on public.rpt_po_facts;
create policy "rpt_po_facts_money_visibility" on public.rpt_po_facts
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['purchase_orders.view','purchase_orders.manage','invoices.view','invoices.create','invoices.admin','analytics.view','reports.view'])));

-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- PART 2 · field_personas
-- ═════════════════════════════════════════════════════════════════════════════════════════════

-- (a) COLUMN PRIVILEGES. A column revoke does nothing while a table-level grant covers the column,
--     so the table-level privilege goes first and the columns that stay are granted back by name.
--     The same shape dom106 gave ai_provider_api_keys, and GRANT-BRIDGE.sql already reads a table
--     with a column-level SELECT as granted, so the bridge will not widen it back.
revoke select, insert, update, delete on table public.field_personas from authenticated;
grant select (id, account_id, user_id, persona, display_name, is_active, created_at)
  on table public.field_personas to authenticated;
grant insert (account_id, user_id, persona, display_name, phone, is_active)
  on table public.field_personas to authenticated;
grant update (persona, display_name, phone, is_active)
  on table public.field_personas to authenticated;
-- DELETE goes too, and is not granted back. Nothing in the repository deletes a persona row: dom081
-- and dom094 both RETIRE one (is_active = false) and say why, because deleting loses the demo
-- credential and leaves an operator wondering why the app still worked. The restrictive delete
-- policy below stays as the floor under any future re-grant. service_role keeps everything.

comment on column public.field_personas.demo_secret_hash is
  'DEMO ONLY · unsalted sha256 of the demo password. dom113: no role in the API can select, insert or update it (the demo sign-in reads it on the owner pool). Replaced by Supabase Auth on landing.';
comment on column public.field_personas.phone is
  'E.164 mobile number for the demo OTP sign-in (DEC-19). Production uses Supabase phone auth. It is a sign-in CREDENTIAL, so dom113 withdrew it from authenticated: administrators read it through the gated trz_fleet_drivers.';
comment on column public.field_personas.demo_username is
  'DEMO ONLY · the demo sign-in username. dom113: not selectable by authenticated, for the same reason as demo_secret_hash.';

-- (b) THE WRITE GATE. Restrictive, so it ANDs onto dom010's four permissive policies, and three
--     policies each naming their command, because a restrictive `for all` would also restrict
--     SELECT (the lesson dom064 records above its own write gates). SELECT is deliberately not
--     gated by row: colleagues' names are ordinary reading, and the credential columns are
--     withheld by (a) for every caller, administrators included.
drop policy if exists "field_personas_admin_insert" on public.field_personas;
create policy "field_personas_admin_insert" on public.field_personas
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, public.trz_membership_admin_permissions())));

drop policy if exists "field_personas_admin_update" on public.field_personas;
create policy "field_personas_admin_update" on public.field_personas
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, public.trz_membership_admin_permissions())))
  with check ((select public.trz_may_see(account_id, public.trz_membership_admin_permissions())));

drop policy if exists "field_personas_admin_delete" on public.field_personas;
create policy "field_personas_admin_delete" on public.field_personas
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, public.trz_membership_admin_permissions())));

-- (c-1) trz_assert_handset_number_free. Was security INVOKER and read phone and demo_username as
--       the caller; with (a) it would raise "permission denied for column phone" for the very
--       people it serves. It now runs as its owner, which makes it a lookup anyone could use to
--       learn "who holds this number on that account", so it carries its OWN gate (dom080: a
--       definer function that forgets its own gate is a hole with a nice name). The gate is the
--       fleet write set its two callers already demand, so no legitimate call is refused, and the
--       lookup is still confined to p_account.
create or replace function public.trz_assert_handset_number_free(
  p_account uuid, p_phone text, p_user uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_who text;
begin
  perform public.trz_require_any(p_account, public.trz_fleet_write_permissions(), 'check a handset number');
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
  'AT-OPS-015 · dom051 made field_personas.phone unique per account and public.drivers has no such rule, so the write that keeps the two together can violate a constraint the operator has never heard of. This turns that into a sentence. dom113: SECURITY DEFINER with its own fleet-write gate, because the phone column is no longer selectable by the caller.';
revoke all on function public.trz_assert_handset_number_free(uuid, text, uuid) from public;
grant execute on function public.trz_assert_handset_number_free(uuid, text, uuid) to authenticated, service_role;

-- (c-2) trz_update_driver. Identical to dom094's except for ONE predicate. Its UPDATE of
--       field_personas filtered on `fp.phone is distinct from v.phone`, which reads the phone
--       column as the caller, and an UPDATE's WHERE clause needs SELECT on every column it
--       mentions. The filter only skipped rewriting an unchanged value; (account_id, user_id) is
--       unique, so the statement still touches at most the one row it always did.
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
     where fp.user_id = v.user_id and fp.account_id = p_account;
  end if;
  return v;
end $$;
comment on function public.trz_update_driver(uuid, uuid, text, text, text) is
  'AT-OPS-015 · edit a driver. When the row carries a login it moves field_personas.phone with it, because the demo OTP sign-in resolves from that column and the lorry receipt prints this one - dom093''s census found exactly that pair disagreeing on the demo tenant. dom113: no longer reads the phone column in its WHERE, which the caller can no longer select.';
revoke all on function public.trz_update_driver(uuid, uuid, text, text, text) from public;
grant execute on function public.trz_update_driver(uuid, uuid, text, text, text) to authenticated, service_role;

-- (c-3) trz_fleet_identity_drift. The census body is dom093's, unchanged, behind a gate.
--       An END-USER session must name an account and hold the fleet READ permission on it, the
--       same pair routes/plt.ts REFERENCE_READ and trz_fleet_drivers use. A session with no end
--       user (the owner, a migration, a seed, service_role) is not asked: that is the repository's
--       own reading of a NULL auth.uid() (dom075), it is how seed-demo-flt.sql counts the census,
--       and the census across all tenants is a legitimate thing for the operator of the database
--       to ask.
--       "End user" is NOT just "auth.uid() is not null". PostgREST serves an ANONYMOUS request with
--       a role claim and no sub, so auth.uid() is NULL for it too, and hosted Supabase's default
--       privileges can leave anon with EXECUTE on a function after `revoke ... from public`
--       (this build's harness happens to give anon no USAGE on schema public, which hides it). So
--       a session also counts as an end user when the database role it arrived under is anon or
--       authenticated: current_setting('role') is what SET ROLE leaves behind, and unlike
--       current_user it is not replaced inside a SECURITY DEFINER body. plpgsql now only because a
--       SQL function cannot raise.
create or replace function public.trz_fleet_identity_drift(p_account uuid default null)
returns table (
  account_id   uuid,
  driver_id    uuid,
  user_id      uuid,
  who          text,
  problem      text,
  detail       text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     or coalesce(current_setting('role', true), '') in ('anon', 'authenticated') then
    if p_account is null then
      raise exception using
        errcode = '42501',
        message = 'Name an account: the identity census across every tenant is not available to a signed-in session.';
    end if;
    perform public.trz_require_any(p_account, public.trz_fleet_read_permissions(), 'read the fleet identity census');
  end if;
  return query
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
end $$;
comment on function public.trz_fleet_identity_drift(uuid) is
  'AT-OPS-015 · every place the three rows describing one driver disagree. Found two on the demo tenant on its first run: a seated lsp_driver with no drivers row (unassignable), and a driver whose lorry receipt and handset carry different phone numbers. dom113: a signed-in session must name an account and hold reference_data.view or manage on it; before this it returned every tenant''s census, phone numbers included, to any authenticated caller.';
revoke all on function public.trz_fleet_identity_drift(uuid) from public;
grant execute on function public.trz_fleet_identity_drift(uuid) to authenticated, service_role;
