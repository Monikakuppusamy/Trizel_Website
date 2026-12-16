-- 064 · TRZ-PLT · AT-PLT-014 · permission-gated cost, GP and money visibility.
--
-- MEASURED BEFORE THIS FILE EXISTED (clean-room trizel_cleanroom_095557, 23 Aug): the driver
-- `ravi`, signed in as himself with RLS in force, could
--     select count(*) from public.vendor_rates      ->   4
--     select count(*) from public.lr_cost_lines     -> 122
--     select count(*) from public.customer_invoices ->   8
-- and public.has_permission(ravi, broekman, 'vendors.view') answered TRUE, because a field seat was
-- a platform `member` and the platform's `member` role carries vendors.view and rate_cards.view.
--
-- Every SVaaN table in this build carries the same four-policy template:
--     using (account_id = auth.uid() or public.has_role_on_account(account_id))
-- which is TENANT isolation and nothing else. Not one of them asked has_permission — verified by
-- query, zero rows: `select … from pg_policies where qual like '%has_permission%'`. So the reason
-- no cost has ever leaked to a handset is that no ROUTE serves one to a handset. That is a
-- coincidence of routing.
--
-- HOW THIS TIGHTENS WITHOUT REWRITING ANOTHER LANE'S POLICIES. Every policy below is
-- `as restrictive`, which ANDs onto the existing permissive ones rather than replacing them: the
-- tenant check still decides which account's rows are in scope, and this decides whether the caller
-- may see that KIND of row at all. Nothing another lane wrote is dropped, altered or reordered.
-- Scoped `to authenticated` because that is the only role the demo API ever runs as (`set local
-- role authenticated` in server.ts asUser); service_role and the table owner are untouched, which
-- is what keeps the SECURITY DEFINER projectors in migrations 035 and 041 working.
--
-- WHAT IT IS NOT. It is not an attempt to make the platform's own `member` role safe. `member`
-- carries analytics.view, purchase_orders.view, rate_cards.view and vendors.view by the platform's
-- decision, so a member still reads all of this. The claim here is narrower and checkable: the
-- three FIELD roles, which are what a handset holds, read none of the tables THIS FILE GATES.
--
-- CORRECTION, 13 Oct 2026 (dom113). The sentence above used to end "...reach no money at all."
-- That was false as written. This file gates the buy side and the sell-side invoice chain (fourteen
-- money tables, its sections 1 to 6) and no other money table, and its own test ("a field seat reads zero money rows") backed the longer claim by
-- reading four tables. A driver was measured reading credit_notes, credit_note_lines,
-- invoice_receipts, provision_entries, rpt_invoice_facts, rpt_invoice_lr_facts and rpt_po_facts, and
-- six report views through them. dom113 closes those seven. What backs the claim now is a census
-- that DERIVES the set of domestic relations carrying a money column from the migrations and the
-- live catalogue and fails when a field seat reads any of them
-- (packages/domain/tests/pltNegativePaths.integration.test.ts), not a list somebody typed. It has
-- two reasoned exceptions that are not billing money, named there, and ONE route it cannot see and
-- dom113 does not close: money inside domain_events PAYLOADS (three event types carry amounts or balances
-- such as amount_paise and balance_after_paise), which is recorded there as a known, tested hole. Read this file as "the tables
-- below are gated", and read dom113 for the rest of the sell side.

-- ── the permission sets, named once so a policy reads as a sentence ──────────────────────────
-- These are text[] literals inside each policy rather than a function returning them, because a
-- policy's expression must be inlinable for the planner to hoist it; a set-returning indirection
-- would be evaluated per row.

-- 1 · THE BUY SIDE. docs/01 §10 / CONF-07: "buy-side information is internal to Broekman and must
--     never be exposed to customers. This is a security requirement, not a UI preference."
alter table public.lr_cost_lines            enable row level security;
drop policy if exists "lr_cost_lines_cost_visibility" on public.lr_cost_lines;
create policy "lr_cost_lines_cost_visibility" on public.lr_cost_lines
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['costs.view','vendors.view','vendors.manage','partners.manage'])));

drop policy if exists "vendor_rates_cost_visibility" on public.vendor_rates;
create policy "vendor_rates_cost_visibility" on public.vendor_rates
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['costs.view','vendors.view','vendors.manage','partners.manage'])));

drop policy if exists "partner_vendors_cost_visibility" on public.partner_vendors;
create policy "partner_vendors_cost_visibility" on public.partner_vendors
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['costs.view','vendors.view','vendors.manage','partners.manage'])));

-- 2 · GROSS PROFIT. rpt_shipment_facts carries cost_paise and gross_profit_paise at LR grain;
--     rpt_cost_facts is the buy side at cost-line grain (both named in TRZ-COM's census).
drop policy if exists "rpt_shipment_facts_gp_visibility" on public.rpt_shipment_facts;
create policy "rpt_shipment_facts_gp_visibility" on public.rpt_shipment_facts
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['costs.view','analytics.view','reports.view'])));

drop policy if exists "rpt_cost_facts_cost_visibility" on public.rpt_cost_facts;
create policy "rpt_cost_facts_cost_visibility" on public.rpt_cost_facts
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['costs.view','vendors.view','vendors.manage','partners.manage','analytics.view','reports.view'])));

-- 3 · THE SELL SIDE AND THE INVOICE CHAIN. A driver has no business reading what the customer is
--     billed either; the reason is weaker than CONF-07 but the answer is the same.
drop policy if exists "lr_charge_lines_money_visibility" on public.lr_charge_lines;
create policy "lr_charge_lines_money_visibility" on public.lr_charge_lines
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.view','invoices.create','invoices.process','invoices.admin','costs.view','analytics.view','reports.view','rate_cards.view','rate_cards.manage'])));

drop policy if exists "customer_invoices_money_visibility" on public.customer_invoices;
create policy "customer_invoices_money_visibility" on public.customer_invoices
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.view','invoices.create','invoices.process','invoices.admin','costs.view','analytics.view','reports.view'])));

drop policy if exists "customer_invoice_lines_money_visibility" on public.customer_invoice_lines;
create policy "customer_invoice_lines_money_visibility" on public.customer_invoice_lines
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.view','invoices.create','invoices.process','invoices.admin','costs.view','analytics.view','reports.view'])));

drop policy if exists "invoice_lr_links_money_visibility" on public.invoice_lr_links;
create policy "invoice_lr_links_money_visibility" on public.invoice_lr_links
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.view','invoices.create','invoices.process','invoices.admin','costs.view','analytics.view','reports.view'])));

-- 4 · THE PO AND ITS BALANCE.
drop policy if exists "spend_authorisations_money_visibility" on public.spend_authorisations;
create policy "spend_authorisations_money_visibility" on public.spend_authorisations
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['purchase_orders.view','purchase_orders.manage','invoices.view','invoices.create','invoices.admin','analytics.view','reports.view'])));

drop policy if exists "spend_drawdown_ledger_money_visibility" on public.spend_drawdown_ledger;
create policy "spend_drawdown_ledger_money_visibility" on public.spend_drawdown_ledger
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['purchase_orders.view','purchase_orders.manage','invoices.view','invoices.create','invoices.admin','analytics.view','reports.view'])));

-- 5 · THE SELL-SIDE CATALOGUE. A rate card is a price list; the field never needs one.
drop policy if exists "customer_rate_cards_visibility" on public.customer_rate_cards;
create policy "customer_rate_cards_visibility" on public.customer_rate_cards
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['rate_cards.view','rate_cards.create','rate_cards.edit','rate_cards.manage','rate_cards.approve','costs.view'])));

drop policy if exists "customer_rate_lines_visibility" on public.customer_rate_lines;
create policy "customer_rate_lines_visibility" on public.customer_rate_lines
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['rate_cards.view','rate_cards.create','rate_cards.edit','rate_cards.manage','rate_cards.approve','costs.view'])));

-- 6 · THE WEIGHT BRACKETS. One table holds the brackets for BOTH sides (the check constraint
--     domestic_rate_weight_brackets_one_parent makes each row belong to exactly one of a customer
--     rate line or a vendor rate), so it is buy-side-bearing and COM's census counts it as one of
--     the four. reference_data.view is in the set because maintaining brackets is an admin act.
create policy "weight_brackets_visibility" on public.domestic_rate_weight_brackets
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['rate_cards.view','rate_cards.create','rate_cards.edit','rate_cards.manage','rate_cards.approve','vendors.view','vendors.manage','partners.manage','costs.view','reference_data.view'])));

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- WRITE GATES ON THE SURFACES THIS LANE ADDS AN ADMIN SCREEN FOR.
-- A screen that says "only an admin may change this" and a database that lets anyone change it is
-- the same defect as a green test that never fails. These make the screen's claim true one layer
-- down, where no route can bypass it.
--
-- The domain services already assert most of these in TypeScript (rateCardService's three tiers,
-- chargeLineService.LINE_PERMISSIONS, invoiceService.CREATE_PERMISSIONS). These policies are the
-- floor under those assertions, not a replacement for them: a service can be called wrongly, a new
-- route can forget, and neither can get past a policy.
-- RESTRICTIVE POLICIES ARE AND-ED, NOT OR-ED (PostgreSQL combines permissive with OR and
-- restrictive with AND). So `for all` would ALSO restrict SELECT, and adding a second `for select`
-- restrictive policy returning true would not re-open it — the two would AND to the write rule.
-- The way to say "everyone in the tenant reads, only an admin writes" is therefore three policies
-- naming their command, and no policy on SELECT at all where reading is ordinary work.
-- This was written the wrong way first; the difference is a charge catalogue the invoice chain
-- could not read.
drop policy if exists "charge_tax_attributes_admin_insert" on public.charge_tax_attributes;
create policy "charge_tax_attributes_admin_insert" on public.charge_tax_attributes
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['reference_data.manage'])));
drop policy if exists "charge_tax_attributes_admin_update" on public.charge_tax_attributes;
create policy "charge_tax_attributes_admin_update" on public.charge_tax_attributes
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['reference_data.manage'])))
  with check ((select public.trz_may_see(account_id, array['reference_data.manage'])));
drop policy if exists "charge_tax_attributes_admin_delete" on public.charge_tax_attributes;
create policy "charge_tax_attributes_admin_delete" on public.charge_tax_attributes
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['reference_data.manage'])));

drop policy if exists "weight_brackets_admin_insert" on public.domestic_rate_weight_brackets;
create policy "weight_brackets_admin_insert" on public.domestic_rate_weight_brackets
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['reference_data.manage','rate_cards.create','rate_cards.edit','rate_cards.manage','vendors.manage','partners.manage'])));
drop policy if exists "weight_brackets_admin_update" on public.domestic_rate_weight_brackets;
create policy "weight_brackets_admin_update" on public.domestic_rate_weight_brackets
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['reference_data.manage','rate_cards.create','rate_cards.edit','rate_cards.manage','vendors.manage','partners.manage'])))
  with check ((select public.trz_may_see(account_id, array['reference_data.manage','rate_cards.create','rate_cards.edit','rate_cards.manage','vendors.manage','partners.manage'])));
drop policy if exists "weight_brackets_admin_delete" on public.domestic_rate_weight_brackets;
create policy "weight_brackets_admin_delete" on public.domestic_rate_weight_brackets
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['reference_data.manage','rate_cards.create','rate_cards.edit','rate_cards.manage','vendors.manage','partners.manage'])));

drop policy if exists "notification_configs_admin_insert" on public.notification_configs;
create policy "notification_configs_admin_insert" on public.notification_configs
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['notifications.manage'])));
drop policy if exists "notification_configs_admin_update" on public.notification_configs;
create policy "notification_configs_admin_update" on public.notification_configs
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['notifications.manage'])))
  with check ((select public.trz_may_see(account_id, array['notifications.manage'])));
drop policy if exists "notification_configs_admin_delete" on public.notification_configs;
create policy "notification_configs_admin_delete" on public.notification_configs
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['notifications.manage'])));
drop policy if exists "notification_configs_read_gated" on public.notification_configs;
-- analytics.view and settings.manage are in these two READ gates for one reason, stated so it is
-- not mistaken for sloppiness: the platform's ordinary `member` role carries both, and narrowing
-- what a member may read is the PLATFORM's decision, not this module's. The claim this gate makes
-- is the narrow one it can defend: the three FIELD roles hold neither, so a handset reads no
-- customer's contact list and no customer's notification configuration.
create policy "notification_configs_read_gated" on public.notification_configs
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['notifications.view','notifications.manage','notifications.dispatch','analytics.view','settings.manage'])));

drop policy if exists "customer_contacts_admin_insert" on public.customer_contacts;
create policy "customer_contacts_admin_insert" on public.customer_contacts
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['notifications.manage','customers.manage'])));
drop policy if exists "customer_contacts_admin_update" on public.customer_contacts;
create policy "customer_contacts_admin_update" on public.customer_contacts
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['notifications.manage','customers.manage'])))
  with check ((select public.trz_may_see(account_id, array['notifications.manage','customers.manage'])));
drop policy if exists "customer_contacts_admin_delete" on public.customer_contacts;
create policy "customer_contacts_admin_delete" on public.customer_contacts
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['notifications.manage','customers.manage'])));
drop policy if exists "customer_contacts_read_gated" on public.customer_contacts;
create policy "customer_contacts_read_gated" on public.customer_contacts
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['notifications.view','notifications.manage','notifications.dispatch','customers.view','customers.manage','analytics.view','settings.manage'])));

drop policy if exists "partner_vendors_admin_insert" on public.partner_vendors;
create policy "partner_vendors_admin_insert" on public.partner_vendors
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['vendors.manage','partners.manage'])));
drop policy if exists "partner_vendors_admin_update" on public.partner_vendors;
create policy "partner_vendors_admin_update" on public.partner_vendors
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['vendors.manage','partners.manage'])))
  with check ((select public.trz_may_see(account_id, array['vendors.manage','partners.manage'])));
drop policy if exists "partner_vendors_admin_delete" on public.partner_vendors;
create policy "partner_vendors_admin_delete" on public.partner_vendors
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['vendors.manage','partners.manage'])));

drop policy if exists "vendor_rates_admin_insert" on public.vendor_rates;
create policy "vendor_rates_admin_insert" on public.vendor_rates
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['vendors.manage','partners.manage'])));
drop policy if exists "vendor_rates_admin_update" on public.vendor_rates;
create policy "vendor_rates_admin_update" on public.vendor_rates
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['vendors.manage','partners.manage'])))
  with check ((select public.trz_may_see(account_id, array['vendors.manage','partners.manage'])));
drop policy if exists "vendor_rates_admin_delete" on public.vendor_rates;
create policy "vendor_rates_admin_delete" on public.vendor_rates
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['vendors.manage','partners.manage'])));

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- ONE THING THIS FILE DELIBERATELY DOES NOT DO, RECORDED SO IT IS NOT MISTAKEN FOR AN OVERSIGHT.
--
-- public.locations — the domestic airports the whole module picks from — is a PLATFORM GLOBAL
-- table, and its four policies are:
--     locations_select_global  USING (true)
--     locations_insert_global  WITH CHECK (true)
--     locations_update_global  USING (true)
--     locations_delete_global  USING (true)
-- all `to authenticated`, all unconditional. Any authenticated user on ANY tenant of the Trizel
-- platform can insert, rename or delete an airport today, including a driver's handset session.
--
-- This module does not fix it, for one reason: a restrictive policy on `locations` would apply to
-- every other feature of the platform that writes a location, on every other tenant, and this build
-- has no way to test that blast radius. It is a Trizel-repo change and therefore D-GIT-gated.
-- What this module does instead is (1) route the admin screen's writes through
-- public.trz_upsert_domestic_airport (migration 065), which demands reference_data.manage, and
-- (2) assert the hole in migrations/tests/plt_cost_visibility.test.sql so it is a KNOWN, tested
-- fact rather than an assumption — the assertion fails the day someone closes it, and whoever
-- closes it deletes the assertion and says so.
comment on table public.trz_write_paths is
  'AT-PLT-015 · every route and command this system serves, what permission it requires, and which demo personas the running code lets through today. The vitest census derives the same set from source and fails when the two disagree. See migration 064 for the public.locations exception.';
