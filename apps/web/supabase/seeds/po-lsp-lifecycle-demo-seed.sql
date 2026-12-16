-- =============================================================
-- Seed: PO -> LSP assignment & cross-account shipment LIFECYCLE demo
--
-- Gives a client-ready walkthrough of EVERY scenario of the feature:
--
--   S1  Pending assignment           — assigned to Seko, awaiting response
--   S2  Accepted (active)            — Seko accepted -> shared draft shipment
--   S3  Declined                     — Seko declined (shipper may re-assign)
--   S4  Withdrawn (pending->cancel)  — DP World assignment cancelled pre-accept
--   S5  Voided (cancel-after-accept) — Seko accepted then cancelled ->
--                                      shipment VOIDED (read-only for everyone)
--   S6  Re-assigned to DIFFERENT LSP — old Seko shipment voided, new DP World
--                                      shipment (in transit) shared with DP World
--   S7  Re-assigned to SAME LSP      — old Seko shipment voided, fresh Seko draft
--   S8  Cancel BLOCKED (in transit)  — Seko accepted, shipment already started;
--                                      shipper cancel is rejected by the rule
--
-- All shipments use the Model 2 cross-account model: owned by Lovisa (shipper)
-- and shared with the named LSP via vendor_relationship_id. Both parties see &
-- (for non-cancelled) edit them.
--
-- Idempotent: every insert uses fixed UUIDs + ON CONFLICT (id) DO NOTHING, so
-- re-running is safe. Reuses accounts / relationships / rate cards / lanes
-- created by the base + po-assignment seeds. Apply with:
--   psql "$LOCAL_DB" -f apps/web/supabase/seeds/po-lsp-lifecycle-demo-seed.sql
-- =============================================================

-- ---- Reference IDs (from base + po-assignment seeds) --------
--   Shipper Lovisa Corp     b4000000-0000-0000-0000-000000000004  owner a6000000-…0006
--   LSP Seko Logistics      b5000000-0000-0000-0000-000000000005  owner a7000000-…0007
--                           rel  fa14992d-8e02-4bf7-a048-21375e0c9366
--                           rate_card 0a55ca5d-…0001  lane 0a551a0e-…0001 (CNSHA->AUSYD)
--   LSP DP World            b7000000-0000-0000-0000-000000000007  owner a9000000-…0009
--                           rel  289bf3a5-d1a6-43ab-938d-f2b1076437e4
--                           rate_card 0a55ca5d-…0002  lane 0a551a0e-…0002 (CNSHA->AUSYD)
--
-- Demo UUID scheme:  PO d0a0…00SS , line d0a1…SSNN , assignment d0a5…SST ,
--                    shipment d0a9…SST , container d0ac…SST , link d0a11…SST
--                    (SS = scenario, T = old/new where applicable)


-- =============================================================
-- PURCHASE ORDERS (one per scenario, China -> Australia)
-- =============================================================
insert into public.purchase_orders
  (id, account_id, po_number, revision_number, store_name, store_number, country, po_type, status, currency, order_date)
values
  ('d0a00000-0000-0000-0000-000000000001', 'b4000000-0000-0000-0000-000000000004', 'LOV-CN-2601', 1, 'Brisbane Flagship',   'AU-300', 'Australia', 'ex_china', 'active', 'AUD', '2026-05-18'),
  ('d0a00000-0000-0000-0000-000000000002', 'b4000000-0000-0000-0000-000000000004', 'LOV-CN-2602', 1, 'Perth Flagship',      'AU-400', 'Australia', 'ex_china', 'active', 'AUD', '2026-05-12'),
  ('d0a00000-0000-0000-0000-000000000003', 'b4000000-0000-0000-0000-000000000004', 'LOV-CN-2603', 1, 'Adelaide Flagship',   'AU-500', 'Australia', 'ex_china', 'active', 'AUD', '2026-05-20'),
  ('d0a00000-0000-0000-0000-000000000004', 'b4000000-0000-0000-0000-000000000004', 'LOV-CN-2604', 1, 'Gold Coast Flagship', 'AU-600', 'Australia', 'ex_china', 'active', 'AUD', '2026-05-22'),
  ('d0a00000-0000-0000-0000-000000000005', 'b4000000-0000-0000-0000-000000000004', 'LOV-CN-2605', 1, 'Canberra Flagship',   'AU-700', 'Australia', 'ex_china', 'active', 'AUD', '2026-05-08'),
  ('d0a00000-0000-0000-0000-000000000006', 'b4000000-0000-0000-0000-000000000004', 'LOV-CN-2606', 1, 'Hobart Flagship',     'AU-800', 'Australia', 'ex_china', 'active', 'AUD', '2026-04-28'),
  ('d0a00000-0000-0000-0000-000000000007', 'b4000000-0000-0000-0000-000000000004', 'LOV-CN-2607', 1, 'Darwin Flagship',     'AU-900', 'Australia', 'ex_china', 'active', 'AUD', '2026-05-02'),
  ('d0a00000-0000-0000-0000-000000000008', 'b4000000-0000-0000-0000-000000000004', 'LOV-CN-2608', 1, 'Newcastle Flagship',  'AU-110', 'Australia', 'ex_china', 'active', 'AUD', '2026-04-30')
on conflict (id) do nothing;

-- A couple of realistic line items per PO (enough to show the PO detail/compare).
insert into public.purchase_order_line_items
  (id, purchase_order_id, account_id, lovisa_item_no, supplier_item_no, description, qty, pick_warehouse, supplier, price_per_unit, total_price, section, sort_order)
values
  ('d0a10000-0000-0000-0000-000000000101', 'd0a00000-0000-0000-0000-000000000001', 'b4000000-0000-0000-0000-000000000004', 'LOV-201', 'LOV-201', 'Acrylic riser set',        120, 'Schenker China', 'Chan Iang',  6.40,  768.00,  'Joinery',    1),
  ('d0a10000-0000-0000-0000-000000000102', 'd0a00000-0000-0000-0000-000000000001', 'b4000000-0000-0000-0000-000000000004', 'LOV-202', 'LOV-202', 'LED strip 1.2m',            60,  'Schenker China', 'Guangzhou',  9.10,  546.00,  'Electrical', 2),
  ('d0a10000-0000-0000-0000-000000000201', 'd0a00000-0000-0000-0000-000000000002', 'b4000000-0000-0000-0000-000000000004', 'S40220', 'S40220',   'Glass shelf 600mm',         40,  'Schenker China', 'Chan Iang', 22.50,  900.00,  'Joinery',    1),
  ('d0a10000-0000-0000-0000-000000000301', 'd0a00000-0000-0000-0000-000000000003', 'b4000000-0000-0000-0000-000000000004', 'LOV-233', 'LOV-233',  'Velvet ring tray',          200, 'Schenker China', 'Chan Iang',  3.75,  750.00,  'Display',    1),
  ('d0a10000-0000-0000-0000-000000000401', 'd0a00000-0000-0000-0000-000000000004', 'b4000000-0000-0000-0000-000000000004', 'LOV-241', 'LOV-241',  'Counter mat (branded)',     150, 'Schenker China', 'Guangzhou',  2.20,  330.00,  'Display',    1),
  ('d0a10000-0000-0000-0000-000000000501', 'd0a00000-0000-0000-0000-000000000005', 'b4000000-0000-0000-0000-000000000004', 'S40251', 'S40251',   'Mirror end panel',          8,   'Schenker China', 'Chan Iang', 78.00,  624.00,  'Joinery',    1),
  ('d0a10000-0000-0000-0000-000000000601', 'd0a00000-0000-0000-0000-000000000006', 'b4000000-0000-0000-0000-000000000004', 'LOV-262', 'LOV-262',  'Pendant speaker',           12,  'Schenker China', 'Guangzhou', 15.00,  180.00,  'Electrical', 1),
  ('d0a10000-0000-0000-0000-000000000701', 'd0a00000-0000-0000-0000-000000000007', 'b4000000-0000-0000-0000-000000000004', 'LOV-271', 'LOV-271',  'Gondola bracket kit',       30,  'Schenker China', 'Chan Iang', 11.40,  342.00,  'Joinery',    1),
  ('d0a10000-0000-0000-0000-000000000801', 'd0a00000-0000-0000-0000-000000000008', 'b4000000-0000-0000-0000-000000000004', 'S40281', 'S40281',   'POS acrylic display',       24,  'Schenker China', 'Chan Iang', 18.16,  435.84, 'Joinery',    1),
  ('d0a10000-0000-0000-0000-000000000802', 'd0a00000-0000-0000-0000-000000000008', 'b4000000-0000-0000-0000-000000000004', '34000',  '34000',    'Plastic dustbin',           20,  'Schenker China', 'Chan Iang',  2.00,   40.00,  'Equipment',  2)
on conflict (id) do nothing;


-- =============================================================
-- SHIPMENTS (Model 2 — owned by Lovisa, shared via vendor_relationship_id)
-- Inserted before assignments so po_lsp_assignments.shipment_id can point here.
-- =============================================================
insert into public.shipments
  (id, account_id, po_number, shipment_number, container_number, vendor_relationship_id, destination_location,
   order_placement_date, booking_date, empty_pickup_date, container_loading_date, gate_in_date,
   etd, atd, eta, ata, customs_clearance_date, target_delivery_date, actual_delivery_date, empty_return_date,
   status, phase, is_at_risk, risk_reason, notes, created_by, po_link_status)
values
  -- S2: accepted -> fresh draft, shared with Seko (status created)
  ('d0a90000-0000-0000-0000-000000000002', 'b4000000-0000-0000-0000-000000000004', 'LOV-CN-2602', 'DRAFT-LOV-CN-2602', null,
   'fa14992d-8e02-4bf7-a048-21375e0c9366', 'Perth DC',
   '2026-05-12', null, null, null, null, null, null, null, null, null, null, null, null,
   'created', 'origin', false, null, 'Auto-created from accepted PO assignment (Seko).', 'a7000000-0000-0000-0000-000000000007', 'matched'),

  -- S5: voided shipment (cancel-after-accept), still shared with Seko (read-only history)
  ('d0a90000-0000-0000-0000-000000000005', 'b4000000-0000-0000-0000-000000000004', 'LOV-CN-2605', 'DRAFT-LOV-CN-2605', 'SEGU1182640',
   'fa14992d-8e02-4bf7-a048-21375e0c9366', 'Canberra DC',
   '2026-05-08', null, null, null, null, null, null, null, null, null, null, null, null,
   'cancelled', 'origin', false, null, 'Assignment cancelled after acceptance — shipment voided (read-only).', 'a7000000-0000-0000-0000-000000000007', 'matched'),

  -- S6 old: Seko shipment voided after re-assignment to DP World
  ('d0a90000-0000-0000-0000-000000000061', 'b4000000-0000-0000-0000-000000000004', 'LOV-CN-2606', 'DRAFT-LOV-CN-2606', null,
   'fa14992d-8e02-4bf7-a048-21375e0c9366', 'Hobart DC',
   '2026-04-28', null, null, null, null, null, null, null, null, null, null, null, null,
   'cancelled', 'origin', false, null, 'Re-assigned away from Seko — shipment voided.', 'a7000000-0000-0000-0000-000000000007', 'matched'),

  -- S6 new: DP World shipment, in transit (the live one after re-assignment)
  ('d0a90000-0000-0000-0000-000000000062', 'b4000000-0000-0000-0000-000000000004', 'LOV-CN-2606', 'DPWSYD26-0146', 'TCLU4567890',
   '289bf3a5-d1a6-43ab-938d-f2b1076437e4', 'Hobart DC',
   '2026-04-28', '2026-05-10', '2026-05-12', '2026-05-15', '2026-05-18',
   '2026-05-22', '2026-05-23', '2026-06-19', null, null, '2026-06-24', null, null,
   'in_transit', 'in_transit', false, null, 'Re-assigned to DP World after Seko shipment was voided.', 'a9000000-0000-0000-0000-000000000009', 'matched'),

  -- S7 old: Seko shipment voided (same-LSP re-assignment)
  ('d0a90000-0000-0000-0000-000000000071', 'b4000000-0000-0000-0000-000000000004', 'LOV-CN-2607', 'DRAFT-LOV-CN-2607', null,
   'fa14992d-8e02-4bf7-a048-21375e0c9366', 'Darwin DC',
   '2026-05-02', null, null, null, null, null, null, null, null, null, null, null, null,
   'cancelled', 'origin', false, null, 'Earlier Seko shipment voided; re-assigned to Seko again.', 'a7000000-0000-0000-0000-000000000007', 'matched'),

  -- S7 new: fresh Seko draft after same-LSP re-assignment
  ('d0a90000-0000-0000-0000-000000000072', 'b4000000-0000-0000-0000-000000000004', 'LOV-CN-2607', 'DRAFT-LOV-CN-2607-R2', null,
   'fa14992d-8e02-4bf7-a048-21375e0c9366', 'Darwin DC',
   '2026-05-02', null, null, null, null, null, null, null, null, null, null, null, null,
   'created', 'origin', false, null, 'Fresh shipment created on the second Seko acceptance.', 'a7000000-0000-0000-0000-000000000007', 'matched'),

  -- S8: in-transit Seko shipment (cancel will be BLOCKED — already started)
  ('d0a90000-0000-0000-0000-000000000008', 'b4000000-0000-0000-0000-000000000004', 'LOV-CN-2608', 'SEKOSYD26-0091', 'MSKU7821345',
   'fa14992d-8e02-4bf7-a048-21375e0c9366', 'Newcastle DC',
   '2026-04-30', '2026-05-06', '2026-05-08', '2026-05-11', '2026-05-14',
   '2026-05-18', '2026-05-19', '2026-06-16', null, null, '2026-06-20', null, null,
   'in_transit', 'in_transit', true, 'ETA within 4 days of target delivery', 'Live shipment — already departed; cannot be cancelled.', 'a7000000-0000-0000-0000-000000000007', 'matched')
on conflict (id) do nothing;

-- Containers for the richer in-transit shipments (read-only when parent voided).
insert into public.shipment_containers
  (id, account_id, shipment_id, container_number, seal_number, container_type, empty_pickup_date, container_loading_date, gate_in_date)
values
  ('d0ac0000-0000-0000-0000-000000000062', 'b4000000-0000-0000-0000-000000000004', 'd0a90000-0000-0000-0000-000000000062', 'TCLU4567890', 'SL5582140', '40HC', '2026-05-12', '2026-05-15', '2026-05-18'),
  ('d0ac0000-0000-0000-0000-000000000081', 'b4000000-0000-0000-0000-000000000004', 'd0a90000-0000-0000-0000-000000000008', 'MSKU7821345', 'SL4471203', '40HC', '2026-05-08', '2026-05-11', '2026-05-14'),
  ('d0ac0000-0000-0000-0000-000000000082', 'b4000000-0000-0000-0000-000000000004', 'd0a90000-0000-0000-0000-000000000008', 'HLXU9923471', 'SL4471204', '20GP', '2026-05-08', '2026-05-11', '2026-05-14'),
  -- container on the voided S5 shipment to demonstrate read-only child rows
  ('d0ac0000-0000-0000-0000-000000000051', 'b4000000-0000-0000-0000-000000000004', 'd0a90000-0000-0000-0000-000000000005', 'SEGU1182640', 'SL3310099', '40HC', null, null, null)
on conflict (id) do nothing;

-- PO <-> shipment junction links.
insert into public.po_shipment_links
  (id, account_id, purchase_order_id, shipment_id, created_by)
values
  ('d0a11000-0000-0000-0000-000000000002', 'b4000000-0000-0000-0000-000000000004', 'd0a00000-0000-0000-0000-000000000002', 'd0a90000-0000-0000-0000-000000000002', 'a7000000-0000-0000-0000-000000000007'),
  ('d0a11000-0000-0000-0000-000000000005', 'b4000000-0000-0000-0000-000000000004', 'd0a00000-0000-0000-0000-000000000005', 'd0a90000-0000-0000-0000-000000000005', 'a7000000-0000-0000-0000-000000000007'),
  ('d0a11000-0000-0000-0000-000000000061', 'b4000000-0000-0000-0000-000000000004', 'd0a00000-0000-0000-0000-000000000006', 'd0a90000-0000-0000-0000-000000000061', 'a7000000-0000-0000-0000-000000000007'),
  ('d0a11000-0000-0000-0000-000000000062', 'b4000000-0000-0000-0000-000000000004', 'd0a00000-0000-0000-0000-000000000006', 'd0a90000-0000-0000-0000-000000000062', 'a9000000-0000-0000-0000-000000000009'),
  ('d0a11000-0000-0000-0000-000000000071', 'b4000000-0000-0000-0000-000000000004', 'd0a00000-0000-0000-0000-000000000007', 'd0a90000-0000-0000-0000-000000000071', 'a7000000-0000-0000-0000-000000000007'),
  ('d0a11000-0000-0000-0000-000000000072', 'b4000000-0000-0000-0000-000000000004', 'd0a00000-0000-0000-0000-000000000007', 'd0a90000-0000-0000-0000-000000000072', 'a7000000-0000-0000-0000-000000000007'),
  ('d0a11000-0000-0000-0000-000000000008', 'b4000000-0000-0000-0000-000000000004', 'd0a00000-0000-0000-0000-000000000008', 'd0a90000-0000-0000-0000-000000000008', 'a7000000-0000-0000-0000-000000000007')
on conflict (id) do nothing;


-- =============================================================
-- PO -> LSP ASSIGNMENTS (the lifecycle states)
-- rate_card/lane provenance: Seko 0a55ca5d…0001 / 0a551a0e…0001,
--                            DP World 0a55ca5d…0002 / 0a551a0e…0002
-- =============================================================
insert into public.po_lsp_assignments
  (id, purchase_order_id, shipper_account_id, lsp_account_id, vendor_relationship_id, rate_card_id, lane_pair_id,
   status, decline_reason, notes, assigned_by, assigned_at, responded_by, responded_at, shipment_id)
values
  -- S1 PENDING — Seko, awaiting response
  ('d0a50000-0000-0000-0000-000000000001', 'd0a00000-0000-0000-0000-000000000001', 'b4000000-0000-0000-0000-000000000004',
   'b5000000-0000-0000-0000-000000000005', 'fa14992d-8e02-4bf7-a048-21375e0c9366', '0a55ca5d-0000-0000-0000-000000000001', '0a551a0e-0000-0000-0000-000000000001',
   'pending', null, 'Please confirm capacity for the Shanghai sailing.', 'a6000000-0000-0000-0000-000000000006', '2026-06-10 09:15:00+00', null, null, null),

  -- S2 ACCEPTED — Seko, shipment auto-created
  ('d0a50000-0000-0000-0000-000000000002', 'd0a00000-0000-0000-0000-000000000002', 'b4000000-0000-0000-0000-000000000004',
   'b5000000-0000-0000-0000-000000000005', 'fa14992d-8e02-4bf7-a048-21375e0c9366', '0a55ca5d-0000-0000-0000-000000000001', '0a551a0e-0000-0000-0000-000000000001',
   'accepted', null, 'Accepted — booking in progress.', 'a6000000-0000-0000-0000-000000000006', '2026-06-05 10:00:00+00', 'a7000000-0000-0000-0000-000000000007', '2026-06-06 03:20:00+00', 'd0a90000-0000-0000-0000-000000000002'),

  -- S3 DECLINED — Seko declined
  ('d0a50000-0000-0000-0000-000000000003', 'd0a00000-0000-0000-0000-000000000003', 'b4000000-0000-0000-0000-000000000004',
   'b5000000-0000-0000-0000-000000000005', 'fa14992d-8e02-4bf7-a048-21375e0c9366', '0a55ca5d-0000-0000-0000-000000000001', '0a551a0e-0000-0000-0000-000000000001',
   'declined', 'No vessel space on the requested ETD week.', 'Declined by Seko.', 'a6000000-0000-0000-0000-000000000006', '2026-06-07 08:30:00+00', 'a7000000-0000-0000-0000-000000000007', '2026-06-07 22:05:00+00', null),

  -- S4 WITHDRAWN — DP World assignment cancelled while still pending
  ('d0a50000-0000-0000-0000-000000000004', 'd0a00000-0000-0000-0000-000000000004', 'b4000000-0000-0000-0000-000000000004',
   'b7000000-0000-0000-0000-000000000007', '289bf3a5-d1a6-43ab-938d-f2b1076437e4', '0a55ca5d-0000-0000-0000-000000000002', '0a551a0e-0000-0000-0000-000000000002',
   'cancelled', null, 'Withdrawn by shipper before LSP responded.', 'a6000000-0000-0000-0000-000000000006', '2026-06-08 11:00:00+00', 'a6000000-0000-0000-0000-000000000006', '2026-06-08 15:45:00+00', null),

  -- S5 VOIDED — Seko accepted then cancelled-after-accept -> shipment voided
  ('d0a50000-0000-0000-0000-000000000005', 'd0a00000-0000-0000-0000-000000000005', 'b4000000-0000-0000-0000-000000000004',
   'b5000000-0000-0000-0000-000000000005', 'fa14992d-8e02-4bf7-a048-21375e0c9366', '0a55ca5d-0000-0000-0000-000000000001', '0a551a0e-0000-0000-0000-000000000001',
   'cancelled', null, 'Cancelled after acceptance — shipment voided, read-only for both parties.', 'a6000000-0000-0000-0000-000000000006', '2026-06-01 09:00:00+00', 'a6000000-0000-0000-0000-000000000006', '2026-06-04 14:10:00+00', 'd0a90000-0000-0000-0000-000000000005'),

  -- S6 RE-ASSIGNED to a DIFFERENT LSP: old Seko (cancelled) + new DP World (accepted)
  ('d0a50000-0000-0000-0000-000000000061', 'd0a00000-0000-0000-0000-000000000006', 'b4000000-0000-0000-0000-000000000004',
   'b5000000-0000-0000-0000-000000000005', 'fa14992d-8e02-4bf7-a048-21375e0c9366', '0a55ca5d-0000-0000-0000-000000000001', '0a551a0e-0000-0000-0000-000000000001',
   'cancelled', null, 'Original Seko assignment cancelled to re-assign to DP World.', 'a6000000-0000-0000-0000-000000000006', '2026-05-20 09:00:00+00', 'a6000000-0000-0000-0000-000000000006', '2026-05-26 16:00:00+00', 'd0a90000-0000-0000-0000-000000000061'),
  ('d0a50000-0000-0000-0000-000000000062', 'd0a00000-0000-0000-0000-000000000006', 'b4000000-0000-0000-0000-000000000004',
   'b7000000-0000-0000-0000-000000000007', '289bf3a5-d1a6-43ab-938d-f2b1076437e4', '0a55ca5d-0000-0000-0000-000000000002', '0a551a0e-0000-0000-0000-000000000002',
   'accepted', null, 'Re-assigned to DP World; fresh shipment now in transit.', 'a6000000-0000-0000-0000-000000000006', '2026-05-27 08:30:00+00', 'a9000000-0000-0000-0000-000000000009', '2026-05-27 21:40:00+00', 'd0a90000-0000-0000-0000-000000000062'),

  -- S7 RE-ASSIGNED to the SAME LSP: old Seko (cancelled) + new Seko (accepted)
  ('d0a50000-0000-0000-0000-000000000071', 'd0a00000-0000-0000-0000-000000000007', 'b4000000-0000-0000-0000-000000000004',
   'b5000000-0000-0000-0000-000000000005', 'fa14992d-8e02-4bf7-a048-21375e0c9366', '0a55ca5d-0000-0000-0000-000000000001', '0a551a0e-0000-0000-0000-000000000001',
   'cancelled', null, 'First Seko assignment cancelled (booking reset).', 'a6000000-0000-0000-0000-000000000006', '2026-05-22 09:00:00+00', 'a6000000-0000-0000-0000-000000000006', '2026-05-25 12:00:00+00', 'd0a90000-0000-0000-0000-000000000071'),
  ('d0a50000-0000-0000-0000-000000000072', 'd0a00000-0000-0000-0000-000000000007', 'b4000000-0000-0000-0000-000000000004',
   'b5000000-0000-0000-0000-000000000005', 'fa14992d-8e02-4bf7-a048-21375e0c9366', '0a55ca5d-0000-0000-0000-000000000001', '0a551a0e-0000-0000-0000-000000000001',
   'accepted', null, 'Re-assigned to Seko again; brand-new shipment created.', 'a6000000-0000-0000-0000-000000000006', '2026-05-26 09:00:00+00', 'a7000000-0000-0000-0000-000000000007', '2026-05-26 23:15:00+00', 'd0a90000-0000-0000-0000-000000000072'),

  -- S8 ACCEPTED + IN TRANSIT — cancel will be BLOCKED (shipment already started)
  ('d0a50000-0000-0000-0000-000000000008', 'd0a00000-0000-0000-0000-000000000008', 'b4000000-0000-0000-0000-000000000004',
   'b5000000-0000-0000-0000-000000000005', 'fa14992d-8e02-4bf7-a048-21375e0c9366', '0a55ca5d-0000-0000-0000-000000000001', '0a551a0e-0000-0000-0000-000000000001',
   'accepted', null, 'Accepted and sailing — try to cancel to see the "already started" block.', 'a6000000-0000-0000-0000-000000000006', '2026-05-04 09:00:00+00', 'a7000000-0000-0000-0000-000000000007', '2026-05-05 04:30:00+00', 'd0a90000-0000-0000-0000-000000000008')
on conflict (id) do nothing;
