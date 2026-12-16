-- ============================================================================
-- Rate Comparison — sample data for manual testing of the comparison-currency
-- feature (different LSP base currencies + mixed charge currencies on ONE
-- comparable lane).
--
-- Local dev only. Idempotent: re-running cleans up the prior sample first.
-- Marker: rate_card_id LIKE 'RC-CMP-SAMPLE-%' / rate_card_name '[CMP-SAMPLE] ...'.
--
-- Scenario: lane CNSHA -> NLRTM, 40HC, Sea — three vendors, three base
-- currencies, charges spread across CNY/USD/AUD/GBP/EUR.
--   CIMC      base AUD  -> total  3,822.80 AUD
--   Yusen     base CNY  -> total 18,119.93 CNY ( ~3,949 AUD )
--   DP World  base USD  -> total  3,365.03 USD ( ~5,317 AUD )
-- In AUD: CIMC is lowest, DP World highest (~39% variance).
--
-- Account: lovisa-corp (shipper, b4000000-…-004). Cards are "vendor-uploaded"
-- (account_id = lovisa, vendor_relationship_id set, approval_status approved),
-- which is how they become visible to the comparison.
--
-- Run:    psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
--           -f docs/samples/rate-comparison-sample-data.sql
-- Remove: delete the three RC-CMP-SAMPLE-% cards (see cleanup block below).
-- ============================================================================

begin;

-- ---- cleanup (idempotent) --------------------------------------------------
delete from public.rate_card_charges
 where lane_pair_id in (
   select lp.id from public.rate_card_lane_pairs lp
   join public.rate_cards rc on rc.id = lp.rate_card_id
   where rc.rate_card_id like 'RC-CMP-SAMPLE-%');

delete from public.rate_card_lane_pairs
 where rate_card_id in (
   select id from public.rate_cards where rate_card_id like 'RC-CMP-SAMPLE-%');

delete from public.rate_cards where rate_card_id like 'RC-CMP-SAMPLE-%';

-- ---- rate cards (3 vendors, 3 base currencies) -----------------------------
insert into public.rate_cards
  (id, account_id, rate_card_id, rate_card_name, base_currency,
   vendor_account_id, vendor_relationship_id, vendor_name, transport_mode_id,
   effective_from, effective_to, is_active, approval_status, approved_at,
   submitted_at, version_number, is_latest_version, agreement_type)
values
  ('ca510001-0000-0000-0000-000000000001', 'b4000000-0000-0000-0000-000000000004',
   'RC-CMP-SAMPLE-1', '[CMP-SAMPLE] CIMC CNSHA-NLRTM (AUD)', 'AUD',
   'b6000000-0000-0000-0000-000000000006', '5ff38968-b89c-414a-b6fe-c29bf562d033',
   'CIMC Logistics', '42bb99d0-267c-43f2-b735-de565e597bdf',
   '2026-01-01', '2027-12-31', true, 'approved', now(), now(), 1, true, 'spot_rate'),

  ('ca510002-0000-0000-0000-000000000002', 'b4000000-0000-0000-0000-000000000004',
   'RC-CMP-SAMPLE-2', '[CMP-SAMPLE] DP World CNSHA-NLRTM (USD)', 'USD',
   'b7000000-0000-0000-0000-000000000007', '289bf3a5-d1a6-43ab-938d-f2b1076437e4',
   'DP World', '42bb99d0-267c-43f2-b735-de565e597bdf',
   '2026-01-01', '2027-12-31', true, 'approved', now(), now(), 1, true, 'spot_rate'),

  ('ca510003-0000-0000-0000-000000000003', 'b4000000-0000-0000-0000-000000000004',
   'RC-CMP-SAMPLE-3', '[CMP-SAMPLE] Yusen CNSHA-NLRTM (CNY)', 'CNY',
   'b8000000-0000-0000-0000-000000000008', 'ced95eaa-4969-4810-9ab2-f5c53848eda0',
   'Yusen Logistics', '42bb99d0-267c-43f2-b735-de565e597bdf',
   '2026-01-01', '2027-12-31', true, 'approved', now(), now(), 1, true, 'spot_rate');

-- ---- lane pairs (identical key so the lane is comparable) -------------------
insert into public.rate_card_lane_pairs
  (id, account_id, rate_card_id, service_scope, port_of_loading_code,
   port_of_discharge_code, container_size_id, transport_mode_id,
   effective_from, effective_to, transit_time_days, is_active,
   lane_valid_from, lane_valid_to, lane_type)
values
  ('cb510001-0000-0000-0000-000000000001', 'b4000000-0000-0000-0000-000000000004',
   'ca510001-0000-0000-0000-000000000001', 'PORT_TO_PORT', 'CNSHA', 'NLRTM',
   '18b51785-600f-4196-9f66-8b66192f3645', '42bb99d0-267c-43f2-b735-de565e597bdf',
   '2026-01-01', '2027-12-31', 30, true, '2026-01-01', '2027-12-31', 'regular'),

  ('cb510002-0000-0000-0000-000000000002', 'b4000000-0000-0000-0000-000000000004',
   'ca510002-0000-0000-0000-000000000002', 'PORT_TO_PORT', 'CNSHA', 'NLRTM',
   '18b51785-600f-4196-9f66-8b66192f3645', '42bb99d0-267c-43f2-b735-de565e597bdf',
   '2026-01-01', '2027-12-31', 32, true, '2026-01-01', '2027-12-31', 'regular'),

  ('cb510003-0000-0000-0000-000000000003', 'b4000000-0000-0000-0000-000000000004',
   'ca510003-0000-0000-0000-000000000003', 'PORT_TO_PORT', 'CNSHA', 'NLRTM',
   '18b51785-600f-4196-9f66-8b66192f3645', '42bb99d0-267c-43f2-b735-de565e597bdf',
   '2026-01-01', '2027-12-31', 35, true, '2026-01-01', '2027-12-31', 'regular');

-- ---- charges (mixed currencies; base_currency_amount in each card's base) ---
-- CURRENT (live/hardcoded) rates: 1 USD = 1.58 AUD = 7.25 CNY = 0.79 GBP = 0.92 EUR.
-- UPLOAD-TIME rates here are deliberately set ~15% LOWER than current (factor 0.85
-- on each foreign cross-rate) so the "Upload Time Rates" vs "Current Rates" toggle
-- visibly changes totals (current is ~+12% higher → red "Total change"). Same-currency
-- charges (charge_currency = card base) use rate 1.0 and don't move.
insert into public.rate_card_charges
  (id, account_id, lane_pair_id, charge_code_id, charge_amount, charge_currency,
   charge_segment, exchange_rate_to_base, base_currency_amount,
   apply_per_container, is_active, is_mandatory, sort_order)
values
  -- Card 1 — CIMC, base AUD  (upload-time rates ~15% below current)
  ('cc510101-0000-0000-0000-000000000001', 'b4000000-0000-0000-0000-000000000004',
   'cb510001-0000-0000-0000-000000000001', 'd8a64d21-e131-42ea-a2f8-b1d90bac1ba3',
   1050.00, 'CNY', 'ORG', 0.185241, 194.50, true, true, true, 0),
  ('cc510102-0000-0000-0000-000000000002', 'b4000000-0000-0000-0000-000000000004',
   'cb510001-0000-0000-0000-000000000001', 'bdbacbec-2221-4c60-9363-983ce1d745c5',
   1800.00, 'USD', 'PTP', 1.343000, 2417.40, true, true, true, 1),
  ('cc510103-0000-0000-0000-000000000003', 'b4000000-0000-0000-0000-000000000004',
   'cb510001-0000-0000-0000-000000000001', 'e2940638-5a05-43ea-a582-7cc346e891d1',
   600.00, 'AUD', 'DEST', 1.000000, 600.00, true, true, true, 2),
  ('cc510104-0000-0000-0000-000000000004', 'b4000000-0000-0000-0000-000000000004',
   'cb510001-0000-0000-0000-000000000001', '54464fa6-1881-4dc7-8915-31444baa1b83',
   75.00, 'GBP', 'DEST', 1.700000, 127.50, true, true, true, 3),

  -- Card 2 — DP World, base USD  (upload-time rates ~15% below current)
  ('cc510201-0000-0000-0000-000000000005', 'b4000000-0000-0000-0000-000000000004',
   'cb510002-0000-0000-0000-000000000002', 'd8a64d21-e131-42ea-a2f8-b1d90bac1ba3',
   7250.00, 'CNY', 'ORG', 0.117241, 850.00, true, true, true, 0),
  ('cc510202-0000-0000-0000-000000000006', 'b4000000-0000-0000-0000-000000000004',
   'cb510002-0000-0000-0000-000000000002', 'bdbacbec-2221-4c60-9363-983ce1d745c5',
   1750.00, 'USD', 'PTP', 1.000000, 1750.00, true, true, true, 1),
  ('cc510203-0000-0000-0000-000000000007', 'b4000000-0000-0000-0000-000000000004',
   'cb510002-0000-0000-0000-000000000002', 'e2940638-5a05-43ea-a582-7cc346e891d1',
   800.00, 'AUD', 'DEST', 0.537975, 430.38, true, true, true, 2),
  ('cc510204-0000-0000-0000-000000000008', 'b4000000-0000-0000-0000-000000000004',
   'cb510002-0000-0000-0000-000000000002', '54464fa6-1881-4dc7-8915-31444baa1b83',
   100.00, 'EUR', 'DEST', 0.923913, 92.39, true, true, true, 3),

  -- Card 3 — Yusen, base CNY  (upload-time rates ~15% below current)
  ('cc510301-0000-0000-0000-000000000009', 'b4000000-0000-0000-0000-000000000004',
   'cb510003-0000-0000-0000-000000000003', 'd8a64d21-e131-42ea-a2f8-b1d90bac1ba3',
   1500.00, 'CNY', 'ORG', 1.000000, 1500.00, true, true, true, 0),
  ('cc510302-0000-0000-0000-00000000000a', 'b4000000-0000-0000-0000-000000000004',
   'cb510003-0000-0000-0000-000000000003', 'bdbacbec-2221-4c60-9363-983ce1d745c5',
   1900.00, 'USD', 'PTP', 6.162500, 11708.75, true, true, true, 1),
  ('cc510303-0000-0000-0000-00000000000b', 'b4000000-0000-0000-0000-000000000004',
   'cb510003-0000-0000-0000-000000000003', 'e2940638-5a05-43ea-a582-7cc346e891d1',
   500.00, 'AUD', 'DEST', 3.900317, 1950.16, true, true, true, 2),
  ('cc510304-0000-0000-0000-00000000000c', 'b4000000-0000-0000-0000-000000000004',
   'cb510003-0000-0000-0000-000000000003', '54464fa6-1881-4dc7-8915-31444baa1b83',
   60.00, 'GBP', 'DEST', 7.800633, 468.04, true, true, true, 3);

commit;
