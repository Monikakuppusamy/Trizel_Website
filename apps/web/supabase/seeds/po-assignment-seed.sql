-- =============================================================
-- Seed: PO -> LSP assignment demo data
--
-- Gives the "Assign to LSP" screen real data out of the box:
--   - Lovisa Corp (shipper) PO  LOV-AU-DEMO-01  (ex_china -> Australia)
--   - Two APPROVED, in-date vendor rate cards covering CNSHA -> AUSYD
--     (Seko Logistics and DP World) so the comparison shows >1 vendor.
--
-- Idempotent: every insert uses ON CONFLICT (id) DO NOTHING with fixed UUIDs,
-- so re-running is safe. Uses accounts / vendor_relationships / locations /
-- carriers / charge_codes already created by the base seeds.
-- =============================================================

-- ---- Reference IDs (from base seed) -------------------------
--   Shipper (Lovisa Corp)        b4000000-0000-0000-0000-000000000004
--   Vendor Seko Logistics        b5000000-0000-0000-0000-000000000005  rel fa14992d-8e02-4bf7-a048-21375e0c9366
--   Vendor DP World              b7000000-0000-0000-0000-000000000007  rel 289bf3a5-d1a6-43ab-938d-f2b1076437e4
--   Carrier Maersk Line          c5a5b4ba-1c38-45b4-85dc-bde7adb5f5bb
--   Carrier CMA CGM              27e86e3a-a24f-4840-ba92-8648912d59ee
--   Transport mode "sea"         42bb99d0-267c-43f2-b735-de565e597bdf
--   Container 40HC               18b51785-600f-4196-9f66-8b66192f3645
--   Charge codes: 1001 d8a64d21-e131-42ea-a2f8-b1d90bac1ba3 (ORG)
--                 1003 bdbacbec-2221-4c60-9363-983ce1d745c5 (PTP)
--                 1004 1368248b-b580-4e79-b8b6-6111377f21a4 (DEST)

-- ---- Purchase Order -----------------------------------------
insert into public.purchase_orders
  (id, account_id, po_number, revision_number, store_name, store_number, country, po_type, status, currency, order_date)
values
  ('0a551611-1111-1111-1111-000000000001', 'b4000000-0000-0000-0000-000000000004',
   'LOV-AU-DEMO-01', 1, 'Sydney Flagship', 'AU-100', 'Australia', 'ex_china', 'active', 'AUD', '2026-05-01')
on conflict (id) do nothing;

insert into public.purchase_order_line_items
  (id, purchase_order_id, account_id, lovisa_item_no, supplier_item_no, description, qty, pick_warehouse, supplier, price_per_unit, total_price, section, sort_order)
values
  ('0a551612-1111-1111-1111-000000000001', '0a551611-1111-1111-1111-000000000001', 'b4000000-0000-0000-0000-000000000004',
   'LOV-173', 'LOV-173', 'Bangle bar bracket', 100, 'Schenker China', 'Chan Iang', 10.33, 1033.00, 'Joinery', 1),
  ('0a551612-1111-1111-1111-000000000002', '0a551611-1111-1111-1111-000000000001', 'b4000000-0000-0000-0000-000000000004',
   'S40072', 'S40072', 'Mirror End Panel to Gondola', 4, 'Schenker China', 'Chan Iang', 77.88, 311.52, 'Joinery', 2),
  ('0a551612-1111-1111-1111-000000000003', '0a551611-1111-1111-1111-000000000001', 'b4000000-0000-0000-0000-000000000004',
   'LDQ-003B', 'LDQ-003B', 'Pendant Speaker', 4, 'Schenker China', 'Guangzhou', 15.00, 60.00, 'Electrical', 3)
on conflict (id) do nothing;

-- Second PO on the SAME route (China -> Australia) so bulk-assign has >=2 POs.
insert into public.purchase_orders
  (id, account_id, po_number, revision_number, store_name, store_number, country, po_type, status, currency, order_date)
values
  ('0a551611-1111-1111-1111-000000000002', 'b4000000-0000-0000-0000-000000000004',
   'LOV-AU-DEMO-02', 1, 'Melbourne Flagship', 'AU-200', 'Australia', 'ex_china', 'active', 'AUD', '2026-05-02')
on conflict (id) do nothing;

insert into public.purchase_order_line_items
  (id, purchase_order_id, account_id, lovisa_item_no, supplier_item_no, description, qty, pick_warehouse, supplier, price_per_unit, total_price, section, sort_order)
values
  ('0a551612-1111-1111-1111-000000000004', '0a551611-1111-1111-1111-000000000002', 'b4000000-0000-0000-0000-000000000004',
   'S40016', 'S40016', 'Acrylic Display for POS Counter', 4, 'Schenker China', 'Chan Iang', 18.16, 72.64, 'Joinery', 1),
  ('0a551612-1111-1111-1111-000000000005', '0a551611-1111-1111-1111-000000000002', 'b4000000-0000-0000-0000-000000000004',
   '34000', '34000', 'Plastic Dustbin', 5, 'Schenker China', 'Chan Iang', 2.00, 10.00, 'Equipment', 2)
on conflict (id) do nothing;

-- ---- Rate card 1: Seko (cheaper, faster) --------------------
insert into public.rate_cards
  (id, account_id, rate_card_id, rate_card_name, base_currency, vendor_relationship_id, vendor_account_id, vendor_name,
   transport_mode_id, approval_status, is_latest_version, is_active, version_number, effective_from, effective_to)
values
  ('0a55ca5d-0000-0000-0000-000000000001', 'b4000000-0000-0000-0000-000000000004',
   'RC-SEKO-AU-2026', 'Seko SEA FCL Australia 2026', 'AUD',
   'fa14992d-8e02-4bf7-a048-21375e0c9366', 'b5000000-0000-0000-0000-000000000005', 'Seko Logistics',
   '42bb99d0-267c-43f2-b735-de565e597bdf', 'approved', true, true, 1, '2026-01-01', '2027-12-31')
on conflict (id) do nothing;

insert into public.rate_card_lane_pairs
  (id, account_id, rate_card_id, service_scope, port_of_loading_code, port_of_discharge_code,
   carrier_id, transport_mode_id, container_size_id, transit_time_days, is_active, effective_from, effective_to,
   lane_valid_from, lane_valid_to)
values
  ('0a551a0e-0000-0000-0000-000000000001', 'b4000000-0000-0000-0000-000000000004', '0a55ca5d-0000-0000-0000-000000000001',
   'PORT_TO_PORT', 'CNSHA', 'AUSYD', 'c5a5b4ba-1c38-45b4-85dc-bde7adb5f5bb',
   '42bb99d0-267c-43f2-b735-de565e597bdf', '18b51785-600f-4196-9f66-8b66192f3645', 28, true, '2026-01-01', '2027-12-31',
   '2026-01-01', '2027-12-31')
on conflict (id) do nothing;

insert into public.rate_card_charges
  (id, account_id, lane_pair_id, charge_code_id, charge_amount, charge_currency, base_currency_amount, charge_segment, is_active)
values
  ('0a55c4a6-0000-0000-0000-000000000001', 'b4000000-0000-0000-0000-000000000004', '0a551a0e-0000-0000-0000-000000000001', 'd8a64d21-e131-42ea-a2f8-b1d90bac1ba3', 250.00,  'AUD', 250.00,  'ORG',  true),
  ('0a55c4a6-0000-0000-0000-000000000002', 'b4000000-0000-0000-0000-000000000004', '0a551a0e-0000-0000-0000-000000000001', 'bdbacbec-2221-4c60-9363-983ce1d745c5', 1800.00, 'AUD', 1800.00, 'PTP',  true),
  ('0a55c4a6-0000-0000-0000-000000000003', 'b4000000-0000-0000-0000-000000000004', '0a551a0e-0000-0000-0000-000000000001', '1368248b-b580-4e79-b8b6-6111377f21a4', 300.00,  'AUD', 300.00,  'DEST', true)
on conflict (id) do nothing;

-- ---- Rate card 2: DP World (pricier, slower) ----------------
insert into public.rate_cards
  (id, account_id, rate_card_id, rate_card_name, base_currency, vendor_relationship_id, vendor_account_id, vendor_name,
   transport_mode_id, approval_status, is_latest_version, is_active, version_number, effective_from, effective_to)
values
  ('0a55ca5d-0000-0000-0000-000000000002', 'b4000000-0000-0000-0000-000000000004',
   'RC-DPW-AU-2026', 'DP World SEA FCL Australia 2026', 'AUD',
   '289bf3a5-d1a6-43ab-938d-f2b1076437e4', 'b7000000-0000-0000-0000-000000000007', 'DP World',
   '42bb99d0-267c-43f2-b735-de565e597bdf', 'approved', true, true, 1, '2026-01-01', '2027-12-31')
on conflict (id) do nothing;

insert into public.rate_card_lane_pairs
  (id, account_id, rate_card_id, service_scope, port_of_loading_code, port_of_discharge_code,
   carrier_id, transport_mode_id, container_size_id, transit_time_days, is_active, effective_from, effective_to,
   lane_valid_from, lane_valid_to)
values
  ('0a551a0e-0000-0000-0000-000000000002', 'b4000000-0000-0000-0000-000000000004', '0a55ca5d-0000-0000-0000-000000000002',
   'PORT_TO_PORT', 'CNSHA', 'AUSYD', '27e86e3a-a24f-4840-ba92-8648912d59ee',
   '42bb99d0-267c-43f2-b735-de565e597bdf', '18b51785-600f-4196-9f66-8b66192f3645', 32, true, '2026-01-01', '2027-12-31',
   '2026-01-01', '2027-12-31')
on conflict (id) do nothing;

insert into public.rate_card_charges
  (id, account_id, lane_pair_id, charge_code_id, charge_amount, charge_currency, base_currency_amount, charge_segment, is_active)
values
  ('0a55c4a6-0000-0000-0000-000000000004', 'b4000000-0000-0000-0000-000000000004', '0a551a0e-0000-0000-0000-000000000002', 'd8a64d21-e131-42ea-a2f8-b1d90bac1ba3', 300.00,  'AUD', 300.00,  'ORG',  true),
  ('0a55c4a6-0000-0000-0000-000000000005', 'b4000000-0000-0000-0000-000000000004', '0a551a0e-0000-0000-0000-000000000002', 'bdbacbec-2221-4c60-9363-983ce1d745c5', 2100.00, 'AUD', 2100.00, 'PTP',  true),
  ('0a55c4a6-0000-0000-0000-000000000006', 'b4000000-0000-0000-0000-000000000004', '0a551a0e-0000-0000-0000-000000000002', '1368248b-b580-4e79-b8b6-6111377f21a4', 350.00,  'AUD', 350.00,  'DEST', true)
on conflict (id) do nothing;
