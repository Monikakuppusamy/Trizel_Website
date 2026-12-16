-- dom123 · TRZ-179 · 1A-IAM-015 / GAP-S11 · pricing: writes to rate cards, charge lines and cost lines are gated.
--
-- MEASURED BEFORE THIS FILE EXISTED (clean-room trizel_cleanroom_20261016153146, 16 Oct 2026, base
-- b54f197, seeded). Signed in as itself with RLS in force, a seat holding only read permissions (platform
-- role lsp_viewer) was not refused an UPDATE on customer_rate_cards (3 rows open to it) or lr_charge_lines
-- (225 rows), nor a DELETE on customer_rate_cards. customer_rate_lines was empty in that database and
-- lr_cost_lines is hidden from that seat by dom064, so the probe could not exercise either; an INSERT is
-- blind and was open the same way. Hiding a table from a seat (dom064) is not the same as refusing the
-- seat's writes, and these four were only hidden.
--
-- HOW, AND WHY THE SETS ARE THESE: see dom122. The same pattern, the same helper, and the same rule that the
-- database is the floor under the services, so each set is the union of what the services assert.
--
--   table                 insert                            update                              delete
--   customer_rate_cards   rate_cards.create|edit|manage     same                                same
--   customer_rate_lines   same                              same                                same
--   lr_charge_lines       shipments.view|manage,            rate_cards.edit|manage,             same as insert
--                         invoices.create|admin             invoices.admin|process
--   lr_cost_lines         shipments.view|manage,            shipments.manage,                   same as insert
--                         invoices.create|admin             invoices.create|admin
--
-- THE ONE PLACE THE FLOOR IS AS WIDE AS THE CEILING, AND IT IS SHIPMENTS.VIEW. rateCardService has three
-- tiers by design: APPLYING an approved rate (RATE_APPLY_PERMISSIONS) is the widest because it cannot
-- invent a number (DEC-22, as dom063 records it), SETTING a card or a vendor is narrower, OVERRIDING a priced
-- line is narrowest. Applying a rate INSERTs charge lines and, on a re-rate, DELETEs the auto-rated ones, and
-- the widest tier includes shipments.view. A policy cannot tell a line that came from an approved rate card
-- from one a person typed, so the INSERT and DELETE gates on lr_charge_lines and lr_cost_lines admit
-- shipments.view too. THAT MEANS A SEAT HOLDING shipments.view ALONE (the three field seats, lsp_viewer,
-- lsp_management, the platform `member` role) IS STILL ADMITTED TO INSERT AND DELETE THESE TWO TABLES
-- DIRECTLY. It is not new (it is exactly what the service admits) and it is the one exposure in this
-- change that is left open on purpose. Closing it is a decision about DEC-22, or a move of the apply into a
-- function that checks the rate card itself, not a policy edit; the change, if the answer is to narrow it,
-- is to delete 'shipments.view' from the two INSERT and two DELETE arrays below. UPDATE is not affected:
-- an override needs rate_cards.edit|manage or invoices.admin|process, none of which a view seat holds.
-- (dom064 already hides both tables from a field seat, so a field seat cannot SEE what it could insert.)
--
-- UPDATE ON lr_cost_lines HAS NO SERVICE BEHIND IT. Nothing edits a cost line after it is written (a late
-- cost is a new line, flagged is_late). The set is the manual-pricing tier (LINE_PERMISSIONS), the narrowest
-- permissions that may write cost lines at all.
--
-- WHAT THIS DOES NOT CLAIM. The charge lines of an invoiced LR are frozen by chargeLineService
-- (INVOICED_STATES), and that freeze is still only in the service: a seat that holds the permission can edit
-- them directly. The invoice that was issued is not affected (it holds its own copy of every line, sealed by
-- dom121). domestic_rate_weight_brackets and vendor_rates are gated already (dom064).
--
-- TO TAKE THESE GATES OFF BY HAND. The per-file reverse of a migration that only alters tables an earlier file
-- owns declares the policies it leaves and drops none (dom064's does the same). Every policy this file creates
-- is named <table>_write_gate_insert, _update or _delete, so
--     select format('drop policy %I on public.%I;', policyname, tablename) from pg_policies
--      where schemaname = 'public' and policyname like '%\_write\_gate\_%' and tablename in (<the tables above>);
-- generates the statements. Nothing else changes: the tables, their grants and their permissive policies stay.

-- ── customer_rate_cards ──
-- rateCardService.createRateCard (RATE_CARD_WRITE_PERMISSIONS).
drop policy if exists "customer_rate_cards_write_gate_insert" on public.customer_rate_cards;
create policy "customer_rate_cards_write_gate_insert" on public.customer_rate_cards
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['rate_cards.create','rate_cards.edit','rate_cards.manage'])));
drop policy if exists "customer_rate_cards_write_gate_update" on public.customer_rate_cards;
create policy "customer_rate_cards_write_gate_update" on public.customer_rate_cards
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['rate_cards.create','rate_cards.edit','rate_cards.manage'])))
  with check ((select public.trz_may_see(account_id, array['rate_cards.create','rate_cards.edit','rate_cards.manage'])));
drop policy if exists "customer_rate_cards_write_gate_delete" on public.customer_rate_cards;
create policy "customer_rate_cards_write_gate_delete" on public.customer_rate_cards
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['rate_cards.create','rate_cards.edit','rate_cards.manage'])));

-- ── customer_rate_lines ──
-- rateCardService.addRateLine (RATE_CARD_WRITE_PERMISSIONS). Weight brackets are already gated by dom064.
drop policy if exists "customer_rate_lines_write_gate_insert" on public.customer_rate_lines;
create policy "customer_rate_lines_write_gate_insert" on public.customer_rate_lines
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['rate_cards.create','rate_cards.edit','rate_cards.manage'])));
drop policy if exists "customer_rate_lines_write_gate_update" on public.customer_rate_lines;
create policy "customer_rate_lines_write_gate_update" on public.customer_rate_lines
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['rate_cards.create','rate_cards.edit','rate_cards.manage'])))
  with check ((select public.trz_may_see(account_id, array['rate_cards.create','rate_cards.edit','rate_cards.manage'])));
drop policy if exists "customer_rate_lines_write_gate_delete" on public.customer_rate_lines;
create policy "customer_rate_lines_write_gate_delete" on public.customer_rate_lines
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['rate_cards.create','rate_cards.edit','rate_cards.manage'])));

-- ── lr_charge_lines ──
-- INSERT and DELETE: chargeLineService.addChargeLine (LINE_PERMISSIONS) and rateCardService.applyRateCard, whose widest tier RATE_APPLY_PERMISSIONS admits shipments.view (DEC-22). UPDATE: rateCardService.overrideChargeLine (OVERRIDE_PERMISSIONS).
drop policy if exists "lr_charge_lines_write_gate_insert" on public.lr_charge_lines;
create policy "lr_charge_lines_write_gate_insert" on public.lr_charge_lines
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['shipments.view','shipments.manage','invoices.create','invoices.admin'])));
drop policy if exists "lr_charge_lines_write_gate_update" on public.lr_charge_lines;
create policy "lr_charge_lines_write_gate_update" on public.lr_charge_lines
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['rate_cards.edit','rate_cards.manage','invoices.admin','invoices.process'])))
  with check ((select public.trz_may_see(account_id, array['rate_cards.edit','rate_cards.manage','invoices.admin','invoices.process'])));
drop policy if exists "lr_charge_lines_write_gate_delete" on public.lr_charge_lines;
create policy "lr_charge_lines_write_gate_delete" on public.lr_charge_lines
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.view','shipments.manage','invoices.create','invoices.admin'])));

-- ── lr_cost_lines ──
-- INSERT and DELETE: chargeLineService.addCostLine (LINE_PERMISSIONS) and applyVendorRates (RATE_APPLY_PERMISSIONS, shipments.view included). No service updates a cost line; UPDATE takes LINE_PERMISSIONS.
drop policy if exists "lr_cost_lines_write_gate_insert" on public.lr_cost_lines;
create policy "lr_cost_lines_write_gate_insert" on public.lr_cost_lines
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['shipments.view','shipments.manage','invoices.create','invoices.admin'])));
drop policy if exists "lr_cost_lines_write_gate_update" on public.lr_cost_lines;
create policy "lr_cost_lines_write_gate_update" on public.lr_cost_lines
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.manage','invoices.create','invoices.admin'])))
  with check ((select public.trz_may_see(account_id, array['shipments.manage','invoices.create','invoices.admin'])));
drop policy if exists "lr_cost_lines_write_gate_delete" on public.lr_cost_lines;
create policy "lr_cost_lines_write_gate_delete" on public.lr_cost_lines
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.view','shipments.manage','invoices.create','invoices.admin'])));
