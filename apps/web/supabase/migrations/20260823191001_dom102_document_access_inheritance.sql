-- 102 · TRZ-DOC10 · AT-SVC-013 · access-control inheritance for documents.
--
-- THE CLAIM AT-SVC-013 MAKES, in its own words: "a document is readable exactly when its parent
-- record (house_record, master_shipment, customer_invoice) is visible to the caller". Until this
-- file, public.lr_documents answered a different question. Its three policies (010, extended by 037)
-- are the four-policy tenant template and nothing else:
--     using (account_id = (select auth.uid()) or public.has_role_on_account(account_id))
-- which says "is the caller a member of the account that owns this row". That is TENANCY. It is not
-- inheritance, and the difference is measurable rather than theoretical.
--
-- MEASURED BEFORE THIS FILE EXISTED, on a clean-room database with scripts/seed-demo.sql applied,
-- signed in as `ravi` (the seeded driver, platform role lsp_driver, permissions shipments.view and
-- shipments.pickup and nothing else) with RLS in force:
--     select count(*) from public.customer_invoices                      ->  0     (migration 064)
--     select count(*) from public.customer_invoice_lines                 ->  0     (migration 064)
--     select count(*) from public.lr_charge_lines                        ->  0     (migration 064)
--     select count(*) from public.lr_documents where kind='tax_invoice'  ->  n > 0
--     select convert_from(bytes,'UTF8') from public.lr_documents
--            where kind='tax_invoice'                                    ->  the whole invoice
-- Migration 064 closed the money tables against a handset and did not close the RENDERED COPY of
-- the same money, because lr_documents is not a money table by name. A driver could not read one
-- invoice row and could read every figure on the printed invoice: the customer's name and GSTIN,
-- every charge line, the taxable value, the CGST/SGST or IGST split and the total in words. The
-- exact numbers this migration's own suite re-measures are in migrations/tests/doc_access_inheritance.test.sql.
--
-- WHAT INHERITANCE MEANS HERE, stated once so the two policies below read as one rule:
--   · every document belongs to a HOUSE RECORD (house_record_id is not null, 010). A caller who
--     cannot see that LR may not see anything filed against it, INCLUDING BY NAMING ITS ID.
--   · a tax invoice and a credit note additionally belong to the INVOICE CHAIN. They are a rendering
--     of public.customer_invoices, which migration 064 gates on a money permission. The document
--     therefore carries the same gate, expressed with the same permission list, so the two cannot
--     drift apart without the suite noticing.
--   · a POD photo, a signature, a lorry receipt and an air waybill copy carry no money and are
--     readable by anyone who can see the LR. That is deliberate and it is what "exactly when its
--     parent is visible" means: the rule does not get NARROWER than the parent either. A driver may
--     see the receipt for the load in his hand.
--
-- HOW THIS TIGHTENS WITHOUT REWRITING ANOTHER LANE'S POLICIES (the pattern migration 064 set):
-- both policies are `as restrictive`, which ANDs onto the existing permissive ones rather than
-- replacing them. Migration 010's select policy and 037's update policy are untouched, the count of
-- PERMISSIVE policies on this table is still 3, and there is still NO DELETE POLICY AND NO DELETE
-- GRANT - migrations/tests/doc_generated_documents.test.sql asserts that absence on purpose (ST-08,
-- ST-10) and this file does not disturb it. Scoped `to authenticated` because that is the only role
-- the demo API ever runs as (`set local role authenticated` in server.ts asUser), which leaves the
-- SECURITY DEFINER readers alone: public.portal_document_bytes and public.portal_document_bind_bytes
-- (035, 037) read this table for a CUSTOMER, who holds no role on the carrier's account and must
-- keep reaching their own documents through the portal projection. That path is unchanged, and
-- doc_generated_documents.test.sql DR-05 ("the customer still cannot read public.lr_documents at
-- all") stays true for exactly the reason it was true before: the permissive tenant policy already
-- excludes them. A restrictive policy can only make it more true.
--
-- RANGE ORDER (rule 9): references public.lr_documents (010), public.house_records (009),
-- public.customer_invoices (013) and public.trz_may_see (061). All LOWER than 102.

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 1 · THE PERMISSION CENSUS  (rule 16: check a gate's grant list, never its name)
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- The money half below reuses migration 064's permission list verbatim rather than inventing one,
-- so the census that matters is 064's, re-run here at APPLY time rather than trusted. If a later
-- migration grants any of these seven to a role outside the carrier's own staff, the document gate
-- widens silently along with the invoice gate - so this raises instead.
--
-- Measured on the clean-room at the time of writing, `select role from public.role_permissions
-- where permission in (...)` over the seven:
--   invoices.view      lsp_accounts · lsp_account_manager · lsp_billing_specialist · lsp_management
--                      · lsp_owner · invoice_* (the platform's own invoice band) · customer (!)
--   costs.view         lsp_accounts · lsp_account_manager · lsp_management · lsp_operations_manager
--                      · lsp_billing_specialist · lsp_owner · member
--   analytics.view     the same band, plus member
--   reports.view       the same band, plus lsp_viewer
-- `customer` holding invoices.create is the sixth rule-16 instance, recorded in HANDOFF.md: it is
-- harmless HERE because a customer holds no membership on the carrier's account, so trz_may_see
-- answers false for them whatever their own account's roles say. The assertion below is about the
-- roles that DO sit inside the carrier.
do $$
declare leaked text;
begin
  select string_agg(distinct role, ', ' order by role) into leaked
    from public.role_permissions
   where permission::text = any (array['invoices.view','invoices.create','invoices.process',
                                       'invoices.admin','costs.view','analytics.view','reports.view'])
     and role in ('lsp_driver','lsp_airport_staff','lsp_delivery_staff');
  if leaked is not null then
    raise exception 'AT-SVC-013: a field role holds a money permission, so the tax-invoice document gate is open to a handset: %', leaked;
  end if;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 2 · INHERITANCE FROM THE PARENT LR
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- The subquery is subject to public.house_records's OWN policies, because PostgreSQL applies row
-- security to every table a policy expression references. That is the whole mechanism: this policy
-- does not restate what house_records allows, it ASKS house_records. When a later lane narrows LR
-- visibility - by depot, by customer, by assignment - documents follow it on the same day, with no
-- second rule to remember.
--
-- The attack it refuses is naming an id. A document row whose account_id is the caller's but whose
-- house_record_id points into another carrier's LR satisfies the tenant policy completely: the row
-- says it is yours. Nothing before this file asked whether the LR was. Proven live in
-- migrations/tests/doc_access_inheritance.test.sql (IN-05..IN-08), which builds exactly that row.
drop policy if exists "lr_documents_parent_lr_visibility" on public.lr_documents;
create policy "lr_documents_parent_lr_visibility" on public.lr_documents
  as restrictive for select to authenticated
  using (exists (select 1 from public.house_records hr where hr.id = lr_documents.house_record_id));

-- The same rule on the way IN. AT-SVC-014's upload path binds a file to a parent record, and a
-- caller who cannot see the parent must not be able to file anything against it either - otherwise
-- "no document reachable by a party who cannot see its record" is true only of reads.
drop policy if exists "lr_documents_parent_lr_write_visibility" on public.lr_documents;
create policy "lr_documents_parent_lr_write_visibility" on public.lr_documents
  as restrictive for insert to authenticated
  with check (exists (select 1 from public.house_records hr where hr.id = lr_documents.house_record_id));

drop policy if exists "lr_documents_parent_lr_update_visibility" on public.lr_documents;
create policy "lr_documents_parent_lr_update_visibility" on public.lr_documents
  as restrictive for update to authenticated
  using (exists (select 1 from public.house_records hr where hr.id = lr_documents.house_record_id))
  with check (exists (select 1 from public.house_records hr where hr.id = lr_documents.house_record_id));

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 3 · INHERITANCE FROM THE INVOICE CHAIN
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- Word for word the predicate migration 064 put on public.customer_invoices. Written as the same
-- call to the same function with the same seven permissions, so "the rendered invoice inherits the
-- invoice's rule" is one expression rather than two that agree today. The suite compares the two
-- policy bodies directly (IN-13), which is what makes a future edit to 064 that forgets this file
-- fail a test rather than open a door.
--
-- Deliberately NOT expressed as `exists (select 1 from public.customer_invoices ci where ci.id =
-- source_invoice_id)`: source_invoice_id is null on an UPLOADED invoice scan (037's own precedence
-- rule says an uploaded document outranks a generated one), and a rule keyed on a nullable
-- provenance column would leave the scanned copy of a tax invoice readable by a handset while the
-- rendered one was not. The gate is about what the document CONTAINS, so it keys on `kind`.
drop policy if exists "lr_documents_money_visibility" on public.lr_documents;
create policy "lr_documents_money_visibility" on public.lr_documents
  as restrictive for select to authenticated
  using (
    kind not in ('tax_invoice', 'credit_note')
    or (select public.trz_may_see(account_id, array['invoices.view','invoices.create','invoices.process','invoices.admin','costs.view','analytics.view','reports.view']))
  );

drop policy if exists "lr_documents_money_write_visibility" on public.lr_documents;
create policy "lr_documents_money_write_visibility" on public.lr_documents
  as restrictive for insert to authenticated
  with check (
    kind not in ('tax_invoice', 'credit_note')
    or (select public.trz_may_see(account_id, array['invoices.view','invoices.create','invoices.process','invoices.admin','costs.view','analytics.view','reports.view']))
  );

-- WITH CHECK stated explicitly and identically, rather than left to Postgres's rule that a missing
-- WITH CHECK reuses USING. The rule is real, but "what this policy does on the way out" and "what it
-- does on the way in" are two questions, and a reader who has to remember a default to answer the
-- second one is a reader who will eventually answer it wrong. Written out, an UPDATE that turns some
-- other kind INTO a tax_invoice is visibly refused to a seat with no finance permission.
drop policy if exists "lr_documents_money_update_visibility" on public.lr_documents;
create policy "lr_documents_money_update_visibility" on public.lr_documents
  as restrictive for update to authenticated
  using (
    kind not in ('tax_invoice', 'credit_note')
    or (select public.trz_may_see(account_id, array['invoices.view','invoices.create','invoices.process','invoices.admin','costs.view','analytics.view','reports.view']))
  )
  with check (
    kind not in ('tax_invoice', 'credit_note')
    or (select public.trz_may_see(account_id, array['invoices.view','invoices.create','invoices.process','invoices.admin','costs.view','analytics.view','reports.view']))
  );

comment on table public.lr_documents is
  'Documents filed against a lorry receipt. TENANCY is the permissive policy set (010, 037): the row''s account, or a role on it. INHERITANCE is the restrictive set (102): the parent LR must be visible to the caller, and a tax invoice or credit note additionally carries migration 064''s money permission list, because it is a rendering of a table 064 gates. There is deliberately no DELETE policy and no DELETE grant: a document is replaced or withdrawn, never quietly removed.';
