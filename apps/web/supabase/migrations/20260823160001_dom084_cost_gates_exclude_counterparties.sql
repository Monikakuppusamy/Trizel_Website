-- dom084 · the cost gates stop accepting permissions that outside parties hold.
--
-- Wave 7 found the same defect three times, from three lanes that were not looking for it:
-- a permission whose NAME implies a boundary its GRANT LIST does not enforce. TRZ-VEN measured
-- a platform `customer` seat reading 4 vendors, 4 rate cards, 122 cost lines and 60 shipment
-- facts carrying gross profit at 45.06%. TRZ-ROL handed back the root fix with a blast radius.
--
-- Measured on a built database before writing this, and it corrects the handoff. Of the six
-- permissions gating a cost or GP surface, THREE are held by parties on the other side of the
-- transaction from the LSP whose cost it is:
--
--   costs.view        6 roles   internal only              <- a real cost gate
--   partners.manage   2 roles   internal only              <- a real cost gate
--   reports.view     12 roles   internal only              <- acceptable
--   analytics.view   11 roles   customer, member, partner, shipper_account_manager,
--                               shipper_auditor, shipper_finance_controller
--   vendors.view     10 roles   customer, member, shipper_account_manager,
--                               shipper_operations_coordinator, shipper_procurement_manager
--   vendors.manage    5 roles   shipper_account_manager, shipper_procurement_manager
--
-- Dropping `vendors.view` alone - the fix as handed over - would NOT have closed it. A customer
-- holds `analytics.view` as well, which gates `rpt_cost_facts` and is the ONLY gate on
-- `rpt_shipment_facts`, the surface carrying revenue, cost and margin. The customer would have
-- kept the gross profit and lost only the vendor list. Removing one of two doors is not a fix.
--
-- After this migration, measured the same way:
--   cost surfaces  12 roles -> 7   lsp_account_manager, lsp_accounts, lsp_billing_specialist,
--                                  lsp_management, lsp_operations_manager, lsp_owner, owner
--   GP surface     18 roles -> 12  those seven plus the four invoice_* seats and lsp_viewer
--   loses          customer, member, partner, and all five shipper_* seats
--
-- Every role that loses is an outside party or the platform's generic `member`. No LSP seat
-- loses anything. That is what a cost gate should have been from the start, and it is why
-- AT-PLT-014's arrays were too wide rather than wrong in kind.
--
-- NOT touched, deliberately: `domestic_rate_weight_brackets` also lists `vendors.view`, but
-- removing it changes nothing there (19 roles before, 19 after) because `reference_data.view`
-- and the five rate_cards.* permissions already admit everyone it would exclude. Narrowing that
-- surface is a separate question about whether buy-side weight slabs belong behind a cost gate
-- at all, and it is not this migration's to answer.

-- Each policy is dropped and recreated rather than altered, because postgres has no
-- ALTER POLICY ... USING that reads well next to the original, and the original is what a
-- reviewer will diff against.

drop policy if exists "lr_cost_lines_cost_visibility" on public.lr_cost_lines;
create policy "lr_cost_lines_cost_visibility" on public.lr_cost_lines
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['costs.view','partners.manage'])));

drop policy if exists "vendor_rates_cost_visibility" on public.vendor_rates;
create policy "vendor_rates_cost_visibility" on public.vendor_rates
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['costs.view','partners.manage'])));

drop policy if exists "partner_vendors_cost_visibility" on public.partner_vendors;
create policy "partner_vendors_cost_visibility" on public.partner_vendors
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['costs.view','partners.manage'])));

-- reports.view stays: 12 roles hold it and every one of them is internal. An LSP reporting seat
-- that could not read the cost facts could not produce the reports the proposal names.
drop policy if exists "rpt_cost_facts_cost_visibility" on public.rpt_cost_facts;
create policy "rpt_cost_facts_cost_visibility" on public.rpt_cost_facts
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['costs.view','partners.manage','reports.view'])));

-- The GP surface. This one never listed vendors.view at all, which is why the handed-over fix
-- would have left it open: analytics.view was doing the work, and six outside parties hold it.
drop policy if exists "rpt_shipment_facts_gp_visibility" on public.rpt_shipment_facts;
create policy "rpt_shipment_facts_gp_visibility" on public.rpt_shipment_facts
  as restrictive for select to authenticated
  using ((select public.trz_may_see(account_id, array['costs.view','reports.view'])));

comment on policy "rpt_shipment_facts_gp_visibility" on public.rpt_shipment_facts is
  'dom084 - revenue, cost and margin. Gated on costs.view or reports.view, both internal-only. analytics.view was removed because customer, member, partner and three shipper_* seats hold it.';
