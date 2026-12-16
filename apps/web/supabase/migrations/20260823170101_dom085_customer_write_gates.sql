-- 085 · AT-COM-002 (TRZ-CUS, wave 8) · who may change a customer, and the rule that one is never
-- erased.
--
-- Lane range 085-088 (nerv/SESSIONS.md rule 5). Rule 9: this file references only objects created
-- by LOWER ranges — `public.customer_relationships` (platform, 2025-07-19),
-- `public.customer_tax_identities` (dom070), `public.trz_may_see` / `public.trz_has_any` (dom061),
-- `public.customer_contacts` (dom020), and the invoice/booking/LR tables (dom009-dom018).
--
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- MEASURED FIRST, ON A BUILT DATABASE (trizel_cus_base, 23 Aug), because the two defects below
-- are not visible by reading either file that produced them.
--
-- 1 · A CUSTOMER CAN BE ERASED TODAY, AND ITS GST IDENTITY GOES WITH IT.
--     `customer_relationships` carries SEVEN permissive policies, from two migrations that never
--     saw each other: 20250719000001 gates writes on `settings.manage`, and 20250720000004 adds a
--     second set gating them on the literal ROLE NAME being one of owner/admin/member — including
--     `customer_relationships_lsp_delete`, the only DELETE policy on the table. Permissive policies
--     are OR-ed, so the effective rule is the UNION, not the stricter of the two.
--
--     Probe, as `demo_owner` (account_role `owner`), on a customer with no shipment against it:
--         delete from public.customer_relationships where id = <erasable customer>   ->  rows=1
--         customer_tax_identities for that customer                                 ->  1 then 0
--         customer_contacts       for that customer                                 ->  1 then 0
--     Six of the twelve foreign keys into this table are ON DELETE CASCADE
--     (customer_tax_identities, customer_contacts, customer_rate_cards, notification_configs,
--     spend_authorisations, customer_activities), so one DELETE takes the customer's GSTIN, its
--     PAN, its billing address, its contacts, its rate card and its blanket PO with it, silently.
--     Wave 7 spent a migration making that GSTIN legally load-bearing behind format CHECKs; this is
--     the statement that stops it being deletable by accident.
--
--     The other six are ON DELETE NO ACTION (house_records, customer_invoices, credit_notes,
--     bookings, provision_entries), so a customer that HAS traded is already refused — but by a raw
--     foreign-key error:
--         23503 · update or delete on table "customer_relationships" violates foreign key
--                 constraint "bookings_customer_id_fkey" on table "bookings"
--     which names a constraint, not a reason, and offers no next step. An operations person reading
--     that cannot tell whether the customer is protected or the system is broken.
--
-- 2 · A SEAT WITHOUT `customers.manage` CAN CHANGE A CUSTOMER TODAY.
--     Probed on the same database, per demo seat, insert / update / delete on a customer row:
--         demo_owner  owner                    insert=t update=t delete=t (dependency-free)
--         deepa       lsp_management           insert=t update=t
--         priya       lsp_operations_manager   insert=t update=t     <- holds NO customers.manage
--         kavitha     lsp_account_manager      insert=t update=t
--         raghav      lsp_accounts             insert=f update=f
--         meena       lsp_billing_specialist   insert=f update=f
--         ravi/anita/suresh  the three field roles   all f
--     `priya` passes on `settings.manage`, which ten roles hold — including `member`, `vendor`,
--     `subcontractor` and `shipper_account_manager` (TRZ-CFG's measurement, wave 7). So the gate on
--     the customer master is a permission whose grant list crosses the boundary its name implies.
--     dom060 added `customers.manage` for exactly this and nothing had used it yet.
--
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- HOW THIS FILE FIXES BOTH WITHOUT REWRITING THE PLATFORM'S POLICIES.
-- Same technique as dom064: every policy added here is `as restrictive`, which ANDs onto the
-- existing permissive ones rather than replacing them. Nothing the platform wrote is dropped,
-- altered or reordered; two migrations' worth of history stay diffable. Scoped `to authenticated`,
-- the only role the demo API ever runs as (`set local role authenticated` in server.ts asUser), so
-- service_role, the table owner and every SECURITY DEFINER projector are untouched — which is what
-- keeps dom071's `promote_customer_gst_identity`, the platform's vendor-sync trigger and the
-- portal's definer functions working.
--
-- RESTRICTIVE POLICIES ARE AND-ED, NOT OR-ED, so `for all` would also restrict SELECT. dom064 got
-- that wrong once and the cost was a charge catalogue the invoice chain could not read. Reading a
-- customer is ordinary work for most of this system, so there is no restrictive SELECT policy on
-- `customer_relationships` here at all — see the note at the bottom of this file for what that
-- leaves open and why closing it is not this lane's to do.

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 1 · THE WRITE GATE · `customers.manage`, and nothing wider
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- The restrictive half narrows: after it, no path reaches an INSERT or UPDATE without
-- `customers.manage`, however many permissive policies say yes.
drop policy if exists "customer_relationships_customers_manage_insert" on public.customer_relationships;
create policy "customer_relationships_customers_manage_insert" on public.customer_relationships
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(lsp_account_id, array['customers.manage'])));

drop policy if exists "customer_relationships_customers_manage_update" on public.customer_relationships;
create policy "customer_relationships_customers_manage_update" on public.customer_relationships
  as restrictive for update to authenticated
  using ((select public.trz_may_see(lsp_account_id, array['customers.manage'])))
  with check ((select public.trz_may_see(lsp_account_id, array['customers.manage'])));

-- The permissive half widens, and today it widens by NOTHING — measured:
--     customers.manage  ->  lsp_account_manager · lsp_management · lsp_owner · owner   (4 roles)
--     settings.manage   ->  those four, plus invoice_admin, lsp_operations_manager, member,
--                           shipper_account_manager, subcontractor, vendor              (10 roles)
-- so `customers.manage` is a strict subset of `settings.manage` and every holder already passed.
-- It is here so the effective rule EQUALS `customers.manage` rather than merely implying it: the
-- day the platform grants `customers.manage` to a role that does not hold `settings.manage` and is
-- not called owner/admin/member, the customer screen keeps working instead of silently refusing a
-- seat that holds the permission the screen is named after. The containment is asserted in
-- migrations/tests/cus_customer_master.test.sql, so if it stops holding, that is stated rather than
-- discovered.
drop policy if exists "customer_relationships_customers_manage_insert_allow" on public.customer_relationships;
create policy "customer_relationships_customers_manage_insert_allow" on public.customer_relationships
  for insert to authenticated
  with check ((select public.trz_may_see(lsp_account_id, array['customers.manage'])));

drop policy if exists "customer_relationships_customers_manage_update_allow" on public.customer_relationships;
create policy "customer_relationships_customers_manage_update_allow" on public.customer_relationships
  for update to authenticated
  using ((select public.trz_may_see(lsp_account_id, array['customers.manage'])))
  with check ((select public.trz_may_see(lsp_account_id, array['customers.manage'])));

-- The GST identity is the same master record in a second table, so it takes the same gate.
-- dom070 gave it the four-verb isolation template and nothing else, which means any seat inside the
-- tenant could rewrite a GSTIN. These three narrow it to `customers.manage` without touching the
-- tenant check underneath.
drop policy if exists "customer_tax_identities_customers_manage_insert" on public.customer_tax_identities;
create policy "customer_tax_identities_customers_manage_insert" on public.customer_tax_identities
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['customers.manage'])));

drop policy if exists "customer_tax_identities_customers_manage_update" on public.customer_tax_identities;
create policy "customer_tax_identities_customers_manage_update" on public.customer_tax_identities
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['customers.manage'])))
  with check ((select public.trz_may_see(account_id, array['customers.manage'])));

-- READ, on this table only. A recipient's GSTIN, PAN and billing address is the invoice's
-- addressee block, and the three field roles have no use for it. The set is the one that has to
-- read it for the product to work, measured against dom061 rather than guessed:
--   customers.view / customers.manage   the customer screen this lane builds
--   invoices.*                          packages/domain/src/invoiceService.ts printModel() LEFT
--                                       JOINs this table as the CALLING session, so the finance
--                                       seats must keep reading it or no invoice can be generated
--   documents.generate                  documentService renders the same recipient block
-- lsp_driver, lsp_airport_staff and lsp_delivery_staff hold none of these; that is the claim, and
-- it is asserted behaviourally rather than left to inspection.
drop policy if exists "customer_tax_identities_read_gated" on public.customer_tax_identities;
create policy "customer_tax_identities_read_gated" on public.customer_tax_identities
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array[
    'customers.view','customers.manage',
    'invoices.view','invoices.create','invoices.process','invoices.admin',
    'documents.generate'])));

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 2 · WHAT STANDS AGAINST ERASING A CUSTOMER, AS A SENTENCE RATHER THAN A CONSTRAINT NAME
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- One function, three callers: the trigger below refuses with it, the API answers a DELETE with it,
-- and the detail screen shows it before anyone tries. Three readings of one count is how a screen
-- and a database come to disagree, so there is one.
--
-- SECURITY DEFINER because it is asked in a BEFORE DELETE trigger and by a screen, and both must
-- get the TRUE count: a caller whose RLS hides invoices from it would otherwise be told the
-- customer is erasable when it is not. It is scoped to one (account, customer) pair and returns
-- integers, so it leaks no money and no row.
create or replace function public.trz_customer_dependents(p_account uuid, p_customer uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'shipments',    (select count(*)::int from public.house_records        where account_id = p_account and billing_customer_id = p_customer),
    'invoices',     (select count(*)::int from public.customer_invoices    where account_id = p_account and billing_customer_id = p_customer),
    'credit_notes', (select count(*)::int from public.credit_notes         where account_id = p_account and billing_customer_id = p_customer),
    'bookings',     (select count(*)::int from public.bookings             where account_id = p_account and customer_id = p_customer),
    'provisions',   (select count(*)::int from public.provision_entries    where account_id = p_account and billing_customer_id = p_customer),
    -- The six that CASCADE. They do not refuse a delete; they disappear into one, which is why they
    -- are counted separately and shown separately: "this would also erase" is a different sentence
    -- from "this cannot be erased".
    'would_cascade', jsonb_build_object(
      'tax_identity',         (select count(*)::int from public.customer_tax_identities where account_id = p_account and customer_id = p_customer),
      'contacts',             (select count(*)::int from public.customer_contacts       where account_id = p_account and customer_id = p_customer),
      'rate_cards',           (select count(*)::int from public.customer_rate_cards     where account_id = p_account and customer_id = p_customer),
      'notification_configs', (select count(*)::int from public.notification_configs    where account_id = p_account and customer_id = p_customer),
      'spend_authorisations', (select count(*)::int from public.spend_authorisations    where account_id = p_account and customer_id = p_customer))
  );
$$;
comment on function public.trz_customer_dependents(uuid, uuid) is
  'AT-COM-002 · what stands against erasing one customer: the five relations whose foreign keys are ON DELETE NO ACTION and would refuse, and the five that are ON DELETE CASCADE and would vanish. One implementation, read by the no-hard-delete trigger, by the API''s DELETE answer and by the detail screen.';
revoke all on function public.trz_customer_dependents(uuid, uuid) from public;
grant execute on function public.trz_customer_dependents(uuid, uuid) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 3 · NO HARD DELETE
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- TWO LAYERS, WITH DIFFERENT REACH, AND THE DIFFERENCE IS THE POINT.
--
-- (a) The policy. `as restrictive for delete using (false)` ANDs onto
--     `customer_relationships_lsp_delete`, so the union that let an owner/admin seat erase a
--     dependency-free customer becomes `... and false`. No authenticated session deletes a customer
--     row again, whatever its role, whatever the customer's history. A policy cannot be argued with
--     and cannot be forgotten by a new route.
--     It does NOT reach a superuser, the table owner, or `service_role` — and it deliberately does
--     not reach PostgreSQL's referential-integrity actions either, which run as the table owner and
--     bypass row security. That is what keeps `delete from public.accounts` working: the cascade
--     from a deleted tenant still removes its customer rows, because deleting the operator is a
--     different act from erasing one of its customers.
--
-- (b) The trigger. It runs for EVERY delete, including one from service_role or a migration, and
--     refuses when the customer has traded — with a sentence naming what stands in the way and what
--     to do instead. This is the layer the policy cannot provide and the reason the raw 23503 above
--     is not left as the product's answer.
drop policy if exists "customer_relationships_no_hard_delete" on public.customer_relationships;
create policy "customer_relationships_no_hard_delete" on public.customer_relationships
  as restrictive for delete to authenticated
  using (false);
comment on policy "customer_relationships_no_hard_delete" on public.customer_relationships is
  'AT-COM-002 · a customer is deactivated, never erased. ANDs onto customer_relationships_lsp_delete (20250720000004), which let an owner/admin seat delete a dependency-free customer and cascade away its GST identity, contacts, rate cards, notification configs and blanket PO.';

-- The GST identity does not get deleted on its own either: an unregistered customer is
-- `registration_type = 'unregistered'` with a null GSTIN, which is a STATED fact, not a missing
-- row. Removing the row would put the customer back in the state dom070 exists to end.
drop policy if exists "customer_tax_identities_no_hard_delete" on public.customer_tax_identities;
create policy "customer_tax_identities_no_hard_delete" on public.customer_tax_identities
  as restrictive for delete to authenticated
  using (false);
comment on policy "customer_tax_identities_no_hard_delete" on public.customer_tax_identities is
  'AT-COM-002 · a GST identity is CORRECTED, never deleted. A customer that stops being registered is registration_type=unregistered with a null gstin - a stated fact rather than an absent row.';

create or replace function public.trz_customer_no_hard_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dep      jsonb;
  v_blockers text[] := '{}';
begin
  -- THE CASCADE FROM A DELETED TENANT IS NOT AN ERASE, AND IS LET THROUGH.
  -- When `delete from public.accounts where id = X` runs, the referential action on
  -- customer_relationships.lsp_account_id fires after the parent row is gone, so the parent is no
  -- longer visible to this trigger's own query. That is the discriminator, and it is asserted in
  -- both directions in migrations/tests/cus_customer_master.test.sql: deleting the account still
  -- succeeds, deleting one customer of a live account still fails.
  if not exists (select 1 from public.accounts a where a.id = old.lsp_account_id) then
    return old;
  end if;

  v_dep := public.trz_customer_dependents(old.lsp_account_id, old.id);
  if (v_dep->>'shipments')::int    > 0 then v_blockers := v_blockers || format('%s shipment(s)',    v_dep->>'shipments'); end if;
  if (v_dep->>'invoices')::int     > 0 then v_blockers := v_blockers || format('%s invoice(s)',     v_dep->>'invoices'); end if;
  if (v_dep->>'credit_notes')::int > 0 then v_blockers := v_blockers || format('%s credit note(s)', v_dep->>'credit_notes'); end if;
  if (v_dep->>'bookings')::int     > 0 then v_blockers := v_blockers || format('%s booking(s)',     v_dep->>'bookings'); end if;
  if (v_dep->>'provisions')::int   > 0 then v_blockers := v_blockers || format('%s provision entr(ies)', v_dep->>'provisions'); end if;

  if array_length(v_blockers, 1) > 0 then
    raise exception using
      errcode = '2BP01',   -- dependent_objects_still_exist
      message = format('%s (%s) cannot be deleted: %s already exist against it.',
                       old.customer_name, old.customer_code, array_to_string(v_blockers, ', ')),
      hint    = 'Deactivate the customer instead: it stops appearing on new work and every document already issued to it stays readable.';
  end if;

  -- Nothing has been billed to this customer yet, so no foreign key would refuse — and that is
  -- exactly the case the measurement found erasable, taking a GSTIN and a rate card with it.
  raise exception using
    errcode = '2BP01',
    message = format('%s (%s) cannot be deleted. A customer is deactivated, never erased.',
                     old.customer_name, old.customer_code),
    hint    = 'Deleting it would also erase its GST identity, its contacts, its rate cards, its notification settings and its blanket purchase orders, because those cascade. Deactivate it instead.';
end $$;
comment on function public.trz_customer_no_hard_delete() is
  'AT-COM-002 · the no-hard-delete rule for the paths RLS does not reach (service_role, the table owner, a migration). Lets the referential cascade from a deleted ACCOUNT through, because removing the operator is not erasing one of its customers.';

drop trigger if exists trz_customer_no_hard_delete_trg on public.customer_relationships;
create trigger trz_customer_no_hard_delete_trg
  before delete on public.customer_relationships
  for each row execute function public.trz_customer_no_hard_delete();

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- WHAT THIS FILE DELIBERATELY DOES NOT DO, RECORDED SO IT IS NOT MISTAKEN FOR AN OVERSIGHT.
--
-- There is NO restrictive SELECT policy on `public.customer_relationships`. Its permissive rule
-- stays `has_role_on_account(lsp_account_id) or has_role_on_account(customer_account_id)`, so any
-- seat inside the tenant — including the three field roles — still reads the customer list.
--
-- Two reasons, both checkable. First, that table is joined by the ops board, the DSR view, the
-- reporting projector, the notification renderer and the portal's own definer functions; a
-- restrictive read gate on it applies to every one of those on every tenant of this platform, and
-- this build has no way to measure that blast radius. Second, the customer SIDE reads its own row
-- through the same policy (ADR-013), so any gate stated in terms of the LSP's permissions has to
-- carry an exception for it, and an exception is where a read gate stops being a gate.
--
-- What is closed instead is the surface this lane builds: `/cus/*` demands `customers.view`, the
-- directory function in dom086 demands it again, and the GST identity — the part of a customer
-- record that is nobody else's business — is gated above. The open half is asserted as a KNOWN,
-- TESTED fact in migrations/tests/cus_customer_master.test.sql (a driver reads the customer NAME
-- and reads NO GSTIN), so the assertion fails the day someone closes it, and whoever closes it
-- deletes the assertion and says so. Same disposition dom064 took to `public.locations`.
