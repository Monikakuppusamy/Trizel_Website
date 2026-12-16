-- =====================================================================
-- 47-uat-seed.sql — Phase 47 Path A UAT seed fixture
-- =====================================================================
-- Paste into Supabase Studio SQL Editor (Dev) before running the 5 UAT
-- scenarios documented in 47-UAT.md.
--
-- IDEMPOTENT — safe to re-run. POs use ON CONFLICT (account_id, po_number)
-- DO NOTHING; the Unmatched shipment is left without a unique key on
-- raw_po_reference so re-runs append a duplicate row (prune manually if
-- you re-run multiple times during UAT).
--
-- BEFORE PASTING: replace ':account_id' below with your local team-account
-- UUID. Find it in Supabase Studio:
--   select id, name, slug from public.accounts
--    where is_personal_account = false and slug = 'lovisa';
-- (or whichever team slug you use locally — ACME Logistics is fine for
-- generic testing).
--
-- Local seed data reference (from seed.sql):
--   Lovisa Corp account_id  = b4000000-0000-0000-0000-000000000004  (slug: lovisa)
--   ACME Logistics          = b1000000-0000-0000-0000-000000000001  (slug: acme-logistics)
--
-- Example: to use Lovisa Corp, replace :account_id with
--   'b4000000-0000-0000-0000-000000000004'
-- =====================================================================

\set account_id '''00000000-0000-0000-0000-000000000000'''  -- REPLACE before running

-- ---------------------------------------------------------------------
-- Two POs: 'LOV-EXIST' (used by Scenario a) and 'LOV-PRESEED' (sanity).
-- Scenario (e) does NOT pre-seed its PO — that's the auto-link target.
-- ---------------------------------------------------------------------
insert into public.purchase_orders (account_id, po_number)
values
  (:account_id::uuid, 'LOV-EXIST'),
  (:account_id::uuid, 'LOV-PRESEED')
on conflict (account_id, po_number) do nothing;

-- ---------------------------------------------------------------------
-- One Unmatched shipment with raw_po_reference='LOV-XTEST2' for Scenario (e).
-- This row is what auto-links when the user uploads PO 'LOV-XTEST2' in (e).
-- (Scenario b creates its own Unmatched row via UI upload.)
-- ---------------------------------------------------------------------
insert into public.shipments
  (account_id, po_number, order_placement_date, status, phase, is_at_risk,
   po_link_status, raw_po_reference)
values
  (:account_id::uuid, null, current_date, 'created', 'origin', false,
   'unmatched'::public.shipment_po_link_status, 'LOV-XTEST2');

-- ---------------------------------------------------------------------
-- Verification — paste this AFTER the inserts to confirm the seed worked.
-- ---------------------------------------------------------------------
-- select po_number, account_id from public.purchase_orders
--  where account_id = :account_id::uuid
--    and po_number in ('LOV-EXIST', 'LOV-PRESEED');
--
-- select id, raw_po_reference, po_link_status from public.shipments
--  where account_id = :account_id::uuid
--    and raw_po_reference = 'LOV-XTEST2';
