-- =====================================================
-- INVOICE VALIDATION TEST DATA
-- =====================================================
-- This seed file creates comprehensive test data for invoice validation testing.
-- It runs AFTER the main seed.sql and seeds/seed.sql which create:
--   - Auth users, personal & team accounts, memberships
--   - Charge codes (1001-1008 ORG, 2001-2004 PTP, 3001-3003 DEST, 4001-4002 MGMT)
--   - Vendor relationships (Seko/CIMC/DPWorld/Yusen -> Lovisa Corp)
--   - UN/LOCODE locations (CNSHA, AUMEL, AUSYD, etc.)
--
-- FOR LOCAL DEVELOPMENT ONLY - Never runs in production.
--
-- Stable UUID scheme:
--   c1000000-...  Rate cards
--   d1000000-...  Rate card lane pairs
--   f1000000-...  Rate card charges
--   cc000000-...  Exchange rates
--   e1000000-...  Invoices (for validation testing)
--
-- Key accounts:
--   Lovisa Corp (Shipper)    = b4000000-0000-0000-0000-000000000004
--   Seko Logistics (LSP)     = b5000000-0000-0000-0000-000000000005
--   CIMC Logistics (LSP)     = b6000000-0000-0000-0000-000000000006
--   DP World (LSP)           = b7000000-0000-0000-0000-000000000007
--   Yusen Logistics (LSP)    = b8000000-0000-0000-0000-000000000008
--   lovisa@trizel.ai         = a6000000-0000-0000-0000-000000000006
-- =====================================================


-- =====================================================
-- SECTION 1: RATE CARDS
-- =====================================================
-- Rate cards belong to Lovisa Corp (shipper) and reference vendor relationships.
-- The vendor_relationship_id links to the existing vendor_relationships created in seed.sql.

-- Rate Card 1: Seko SEA FCL 2025 (current, active, approved)
INSERT INTO public.rate_cards (
    id, account_id, rate_card_id, rate_card_name,
    effective_from, effective_to, is_active,
    base_currency, approval_status, approved_at,
    vendor_relationship_id, vendor_account_id,
    created_by, created_at
) VALUES (
    'c1000000-0000-0000-0000-000000000001',
    'b4000000-0000-0000-0000-000000000004',  -- Lovisa Corp
    'SEKO-SEA-FCL-2025',
    'Seko SEA FCL 2025',
    '2025-01-01'::date,
    '2025-12-31'::date,
    true,
    'AUD',
    'approved',
    '2025-01-01'::timestamptz,
    (SELECT id FROM public.vendor_relationships
     WHERE shipper_account_id = 'b4000000-0000-0000-0000-000000000004'
       AND vendor_account_id = 'b5000000-0000-0000-0000-000000000005'
     LIMIT 1),
    'b5000000-0000-0000-0000-000000000005',  -- Seko Logistics
    'a6000000-0000-0000-0000-000000000006',
    NOW()
)
;

-- Rate Card 2: Seko SEA FCL 2024 (expired, for backdated invoice testing)
INSERT INTO public.rate_cards (
    id, account_id, rate_card_id, rate_card_name,
    effective_from, effective_to, is_active,
    base_currency, approval_status, approved_at,
    vendor_relationship_id, vendor_account_id,
    created_by, created_at
) VALUES (
    'c1000000-0000-0000-0000-000000000002',
    'b4000000-0000-0000-0000-000000000004',  -- Lovisa Corp
    'SEKO-SEA-FCL-2024',
    'Seko SEA FCL 2024 (Expired)',
    '2024-01-01'::date,
    '2024-12-31'::date,
    true,
    'AUD',
    'approved',
    '2024-01-01'::timestamptz,
    (SELECT id FROM public.vendor_relationships
     WHERE shipper_account_id = 'b4000000-0000-0000-0000-000000000004'
       AND vendor_account_id = 'b5000000-0000-0000-0000-000000000005'
     LIMIT 1),
    'b5000000-0000-0000-0000-000000000005',  -- Seko Logistics
    'a6000000-0000-0000-0000-000000000006',
    NOW()
)
;

-- Rate Card 3: CIMC SEA FCL 2025 (current, active, approved)
INSERT INTO public.rate_cards (
    id, account_id, rate_card_id, rate_card_name,
    effective_from, effective_to, is_active,
    base_currency, approval_status, approved_at,
    vendor_relationship_id, vendor_account_id,
    created_by, created_at
) VALUES (
    'c1000000-0000-0000-0000-000000000003',
    'b4000000-0000-0000-0000-000000000004',  -- Lovisa Corp
    'CIMC-SEA-FCL-2025',
    'CIMC SEA FCL 2025',
    '2025-01-01'::date,
    '2025-12-31'::date,
    true,
    'AUD',
    'approved',
    '2025-01-01'::timestamptz,
    (SELECT id FROM public.vendor_relationships
     WHERE shipper_account_id = 'b4000000-0000-0000-0000-000000000004'
       AND vendor_account_id = 'b6000000-0000-0000-0000-000000000006'
     LIMIT 1),
    'b6000000-0000-0000-0000-000000000006',  -- CIMC Logistics
    'a6000000-0000-0000-0000-000000000006',
    NOW()
)
;

-- NOTE: No rate card for Yusen Logistics -- this is intentional for pending_rate_card testing.


-- =====================================================
-- SECTION 2: RATE CARD LANE PAIRS
-- =====================================================

-- Lane Pair 1: CNSHA -> AUMEL on Rate Card 1 (Seko 2025)
INSERT INTO public.rate_card_lane_pairs (
    id, account_id, rate_card_id,
    service_scope,
    port_of_loading_code, port_of_discharge_code,
    lane_type,
    lane_valid_from, lane_valid_to,
    effective_from, effective_to,
    is_active,
    created_by, created_at
) VALUES (
    'd1000000-0000-0000-0000-000000000001',
    'b4000000-0000-0000-0000-000000000004',
    'c1000000-0000-0000-0000-000000000001',
    'PORT_TO_PORT',
    'CNSHA', 'AUMEL',
    'regular',
    '2025-01-01'::date, '2025-12-31'::date,
    '2025-01-01'::date, '2025-12-31'::date,
    true,
    'a6000000-0000-0000-0000-000000000006',
    NOW()
)
;

-- Lane Pair 2: CNSHA -> AUMEL on Rate Card 2 (Seko 2024 - expired)
INSERT INTO public.rate_card_lane_pairs (
    id, account_id, rate_card_id,
    service_scope,
    port_of_loading_code, port_of_discharge_code,
    lane_type,
    lane_valid_from, lane_valid_to,
    effective_from, effective_to,
    is_active,
    created_by, created_at
) VALUES (
    'd1000000-0000-0000-0000-000000000002',
    'b4000000-0000-0000-0000-000000000004',
    'c1000000-0000-0000-0000-000000000002',
    'PORT_TO_PORT',
    'CNSHA', 'AUMEL',
    'regular',
    '2024-01-01'::date, '2024-12-31'::date,
    '2024-01-01'::date, '2024-12-31'::date,
    true,
    'a6000000-0000-0000-0000-000000000006',
    NOW()
)
;

-- Lane Pair 3: CNSHA -> AUSYD on Rate Card 3 (CIMC 2025)
INSERT INTO public.rate_card_lane_pairs (
    id, account_id, rate_card_id,
    service_scope,
    port_of_loading_code, port_of_discharge_code,
    lane_type,
    lane_valid_from, lane_valid_to,
    effective_from, effective_to,
    is_active,
    created_by, created_at
) VALUES (
    'd1000000-0000-0000-0000-000000000003',
    'b4000000-0000-0000-0000-000000000004',
    'c1000000-0000-0000-0000-000000000003',
    'PORT_TO_PORT',
    'CNSHA', 'AUSYD',
    'regular',
    '2025-01-01'::date, '2025-12-31'::date,
    '2025-01-01'::date, '2025-12-31'::date,
    true,
    'a6000000-0000-0000-0000-000000000006',
    NOW()
)
;


-- =====================================================
-- SECTION 3: RATE CARD CHARGES
-- =====================================================
-- Charges are linked to lane pairs. charge_code_id references charge_codes by subselect.

-- ---- Lane Pair 1 charges (Seko 2025: CNSHA -> AUMEL) ----

-- 2001: Basic Ocean Freight, PTP, 1200.00 USD, exchange_rate_to_base: 1.55, base_currency_amount: 1860.00 AUD
INSERT INTO public.rate_card_charges (
    id, account_id, lane_pair_id,
    charge_code_id, charge_segment,
    charge_amount, charge_currency,
    exchange_rate_to_base, base_currency_amount,
    is_active, created_by, created_at
) VALUES (
    'f1000000-0000-0000-0000-000000000001',
    'b4000000-0000-0000-0000-000000000004',
    'd1000000-0000-0000-0000-000000000001',
    (SELECT id FROM public.charge_codes WHERE charge_code = 2001),
    'PTP',
    1200.00, 'USD',
    1.550000, 1860.00,
    true, 'a6000000-0000-0000-0000-000000000006', NOW()
)
;

-- 3001: Terminal Handling Charge, DEST, 350.00 AUD
INSERT INTO public.rate_card_charges (
    id, account_id, lane_pair_id,
    charge_code_id, charge_segment,
    charge_amount, charge_currency,
    exchange_rate_to_base, base_currency_amount,
    is_active, created_by, created_at
) VALUES (
    'f1000000-0000-0000-0000-000000000002',
    'b4000000-0000-0000-0000-000000000004',
    'd1000000-0000-0000-0000-000000000001',
    (SELECT id FROM public.charge_codes WHERE charge_code = 3001),
    'DEST',
    350.00, 'AUD',
    1.000000, 350.00,
    true, 'a6000000-0000-0000-0000-000000000006', NOW()
)
;

-- 3002: Import Documentation, DEST, 150.00 AUD
INSERT INTO public.rate_card_charges (
    id, account_id, lane_pair_id,
    charge_code_id, charge_segment,
    charge_amount, charge_currency,
    exchange_rate_to_base, base_currency_amount,
    is_active, created_by, created_at
) VALUES (
    'f1000000-0000-0000-0000-000000000003',
    'b4000000-0000-0000-0000-000000000004',
    'd1000000-0000-0000-0000-000000000001',
    (SELECT id FROM public.charge_codes WHERE charge_code = 3002),
    'DEST',
    150.00, 'AUD',
    1.000000, 150.00,
    true, 'a6000000-0000-0000-0000-000000000006', NOW()
)
;

-- 1008: Drayage, ORG, 200.00 CNY, exchange_rate_to_base: 0.215, base_currency_amount: 43.00 AUD
INSERT INTO public.rate_card_charges (
    id, account_id, lane_pair_id,
    charge_code_id, charge_segment,
    charge_amount, charge_currency,
    exchange_rate_to_base, base_currency_amount,
    is_active, created_by, created_at
) VALUES (
    'f1000000-0000-0000-0000-000000000004',
    'b4000000-0000-0000-0000-000000000004',
    'd1000000-0000-0000-0000-000000000001',
    (SELECT id FROM public.charge_codes WHERE charge_code = 1008),
    'ORG',
    200.00, 'CNY',
    0.215000, 43.00,
    true, 'a6000000-0000-0000-0000-000000000006', NOW()
)
;


-- ---- Lane Pair 2 charges (Seko 2024: CNSHA -> AUMEL, expired) ----

-- 2001: Basic Ocean Freight, PTP, 1100.00 USD, exchange_rate_to_base: 1.48
INSERT INTO public.rate_card_charges (
    id, account_id, lane_pair_id,
    charge_code_id, charge_segment,
    charge_amount, charge_currency,
    exchange_rate_to_base, base_currency_amount,
    is_active, created_by, created_at
) VALUES (
    'f1000000-0000-0000-0000-000000000005',
    'b4000000-0000-0000-0000-000000000004',
    'd1000000-0000-0000-0000-000000000002',
    (SELECT id FROM public.charge_codes WHERE charge_code = 2001),
    'PTP',
    1100.00, 'USD',
    1.480000, 1628.00,
    true, 'a6000000-0000-0000-0000-000000000006', NOW()
)
;

-- 3001: Terminal Handling Charge, DEST, 320.00 AUD
INSERT INTO public.rate_card_charges (
    id, account_id, lane_pair_id,
    charge_code_id, charge_segment,
    charge_amount, charge_currency,
    exchange_rate_to_base, base_currency_amount,
    is_active, created_by, created_at
) VALUES (
    'f1000000-0000-0000-0000-000000000006',
    'b4000000-0000-0000-0000-000000000004',
    'd1000000-0000-0000-0000-000000000002',
    (SELECT id FROM public.charge_codes WHERE charge_code = 3001),
    'DEST',
    320.00, 'AUD',
    1.000000, 320.00,
    true, 'a6000000-0000-0000-0000-000000000006', NOW()
)
;


-- ---- Lane Pair 3 charges (CIMC 2025: CNSHA -> AUSYD) ----

-- 2001: Basic Ocean Freight, PTP, 1150.00 USD
INSERT INTO public.rate_card_charges (
    id, account_id, lane_pair_id,
    charge_code_id, charge_segment,
    charge_amount, charge_currency,
    exchange_rate_to_base, base_currency_amount,
    is_active, created_by, created_at
) VALUES (
    'f1000000-0000-0000-0000-000000000007',
    'b4000000-0000-0000-0000-000000000004',
    'd1000000-0000-0000-0000-000000000003',
    (SELECT id FROM public.charge_codes WHERE charge_code = 2001),
    'PTP',
    1150.00, 'USD',
    1.550000, 1782.50,
    true, 'a6000000-0000-0000-0000-000000000006', NOW()
)
;

-- 3001: Terminal Handling Charge, DEST, 340.00 AUD
INSERT INTO public.rate_card_charges (
    id, account_id, lane_pair_id,
    charge_code_id, charge_segment,
    charge_amount, charge_currency,
    exchange_rate_to_base, base_currency_amount,
    is_active, created_by, created_at
) VALUES (
    'f1000000-0000-0000-0000-000000000008',
    'b4000000-0000-0000-0000-000000000004',
    'd1000000-0000-0000-0000-000000000003',
    (SELECT id FROM public.charge_codes WHERE charge_code = 3001),
    'DEST',
    340.00, 'AUD',
    1.000000, 340.00,
    true, 'a6000000-0000-0000-0000-000000000006', NOW()
)
;


-- =====================================================
-- SECTION 4: EXCHANGE RATES
-- =====================================================
-- Global exchange rates (no account_id; shared across all tenants).

INSERT INTO public.exchange_rates (
    id, base_currency, target_currency, rate, rate_date, source
) VALUES
    -- USD -> AUD, current (2025)
    ('cc000000-0000-0000-0000-000000000001', 'USD', 'AUD', 1.5500000000, '2025-06-01'::date, 'seed_data'),
    -- CNY -> AUD, current (2025)
    ('cc000000-0000-0000-0000-000000000002', 'CNY', 'AUD', 0.2150000000, '2025-06-01'::date, 'seed_data'),
    -- USD -> AUD, backdated (2024)
    ('cc000000-0000-0000-0000-000000000003', 'USD', 'AUD', 1.4800000000, '2024-06-01'::date, 'seed_data')
;


-- =====================================================
-- SECTION 5: RATE MATCHING RULES
-- =====================================================
-- Account-level default tolerance configuration for Lovisa Corp.
-- The match_config.tolerance defines how much variance is acceptable.

INSERT INTO public.rate_matching_rules (
    account_id, rule_name, rule_type, priority, is_active,
    match_config,
    created_by
) VALUES (
    'b4000000-0000-0000-0000-000000000004',  -- Lovisa Corp
    'Lovisa Default Tolerance',
    'tolerance',
    1,
    true,
    '{
        "tolerance": {
            "rate_variance_percent": 5,
            "amount_variance_fixed": 10,
            "strategy": "whichever_greater"
        }
    }'::jsonb,
    'a6000000-0000-0000-0000-000000000006'
)
;


-- =====================================================
-- SECTION 6: VENDOR TOLERANCE OVERRIDES
-- =====================================================

-- Seko -> Lovisa: 5%, $10, whichever_greater (same as account default)
INSERT INTO public.vendor_tolerance_overrides (
    account_id, vendor_account_id,
    tolerance_percent, tolerance_fixed, tolerance_strategy,
    is_active, notes,
    created_by
) VALUES (
    'b4000000-0000-0000-0000-000000000004',  -- Lovisa Corp
    'b5000000-0000-0000-0000-000000000005',  -- Seko Logistics
    5.00, 10.00, 'whichever_greater',
    true,
    'Standard tolerance for Seko Logistics - matches account default',
    'a6000000-0000-0000-0000-000000000006'
)
;

-- CIMC -> Lovisa: 3%, $5, whichever_greater (stricter)
INSERT INTO public.vendor_tolerance_overrides (
    account_id, vendor_account_id,
    tolerance_percent, tolerance_fixed, tolerance_strategy,
    is_active, notes,
    created_by
) VALUES (
    'b4000000-0000-0000-0000-000000000004',  -- Lovisa Corp
    'b6000000-0000-0000-0000-000000000006',  -- CIMC Logistics
    3.00, 5.00, 'whichever_greater',
    true,
    'Stricter tolerance for CIMC Logistics - negotiated contract terms',
    'a6000000-0000-0000-0000-000000000006'
)
;


-- =====================================================
-- SECTION 7: TEST INVOICES
-- =====================================================
-- All invoices belong to Lovisa Corp.
-- vendor_account_id references the LSP that submitted the invoice.
-- extracted_data contains the parsed invoice data with line_items JSONB.

-- ----- Invoice 1: INV-VAL-001 - Perfect match -----
-- All line items match rate card exactly. Should validate as "pass".
INSERT INTO public.invoices (
    id, account_id, invoice_number,
    vendor_account_id,
    status, invoice_date, total_amount,
    extracted_data,
    created_by, created_at
) VALUES (
    'e1000000-0000-0000-0000-000000000001',
    'b4000000-0000-0000-0000-000000000004',  -- Lovisa Corp
    'INV-VAL-001',
    'b5000000-0000-0000-0000-000000000005',  -- Seko Logistics
    'received',
    '2025-06-15'::date,
    2360.00,
    '{
        "departure_date": "2025-06-01",
        "exchange_rate": 1.55,
        "port_of_loading": "CNSHA",
        "port_of_discharge": "AUMEL",
        "line_items": [
            {
                "description": "Basic Ocean Freight",
                "charge_code": "2001",
                "segment": "PTP",
                "quantity": 1,
                "unit_rate": 1200.00,
                "amount": 1200.00,
                "currency": "USD"
            },
            {
                "description": "Terminal Handling Charge",
                "charge_code": "3001",
                "segment": "DEST",
                "quantity": 1,
                "unit_rate": 350.00,
                "amount": 350.00,
                "currency": "AUD"
            },
            {
                "description": "Import Documentation",
                "charge_code": "3002",
                "segment": "DEST",
                "quantity": 1,
                "unit_rate": 150.00,
                "amount": 150.00,
                "currency": "AUD"
            }
        ]
    }'::jsonb,
    'a6000000-0000-0000-0000-000000000006',
    NOW()
)
;


-- ----- Invoice 2: INV-VAL-002 - Overcharge -----
-- Ocean Freight invoiced at 1400 USD vs expected 1200 USD (>5% overcharge).
-- Terminal Handling invoiced at 370 AUD vs expected 350 AUD.
INSERT INTO public.invoices (
    id, account_id, invoice_number,
    vendor_account_id,
    status, invoice_date, total_amount,
    extracted_data,
    created_by, created_at
) VALUES (
    'e1000000-0000-0000-0000-000000000002',
    'b4000000-0000-0000-0000-000000000004',
    'INV-VAL-002',
    'b5000000-0000-0000-0000-000000000005',
    'received',
    '2025-06-15'::date,
    2520.00,
    '{
        "departure_date": "2025-06-01",
        "exchange_rate": 1.55,
        "port_of_loading": "CNSHA",
        "port_of_discharge": "AUMEL",
        "line_items": [
            {
                "description": "Basic Ocean Freight",
                "charge_code": "2001",
                "segment": "PTP",
                "quantity": 1,
                "unit_rate": 1400.00,
                "amount": 1400.00,
                "currency": "USD"
            },
            {
                "description": "Terminal Handling Charge",
                "charge_code": "3001",
                "segment": "DEST",
                "quantity": 1,
                "unit_rate": 370.00,
                "amount": 370.00,
                "currency": "AUD"
            }
        ]
    }'::jsonb,
    'a6000000-0000-0000-0000-000000000006',
    NOW()
)
;


-- ----- Invoice 3: INV-VAL-003 - Unapproved charge -----
-- Normal charges plus an extra "Supply Chain Management" (4001) NOT in rate card.
INSERT INTO public.invoices (
    id, account_id, invoice_number,
    vendor_account_id,
    status, invoice_date, total_amount,
    extracted_data,
    created_by, created_at
) VALUES (
    'e1000000-0000-0000-0000-000000000003',
    'b4000000-0000-0000-0000-000000000004',
    'INV-VAL-003',
    'b5000000-0000-0000-0000-000000000005',
    'received',
    '2025-06-15'::date,
    2050.00,
    '{
        "departure_date": "2025-06-01",
        "exchange_rate": 1.55,
        "port_of_loading": "CNSHA",
        "port_of_discharge": "AUMEL",
        "line_items": [
            {
                "description": "Basic Ocean Freight",
                "charge_code": "2001",
                "segment": "PTP",
                "quantity": 1,
                "unit_rate": 1200.00,
                "amount": 1200.00,
                "currency": "USD"
            },
            {
                "description": "Terminal Handling Charge",
                "charge_code": "3001",
                "segment": "DEST",
                "quantity": 1,
                "unit_rate": 350.00,
                "amount": 350.00,
                "currency": "AUD"
            },
            {
                "description": "Congestion Surcharge",
                "charge_code": "4001",
                "segment": "MGMT",
                "quantity": 1,
                "unit_rate": 250.00,
                "amount": 250.00,
                "currency": "AUD"
            }
        ]
    }'::jsonb,
    'a6000000-0000-0000-0000-000000000006',
    NOW()
)
;


-- ----- Invoice 4: INV-VAL-004 - Exchange rate markup -----
-- Invoice uses exchange_rate 1.65 vs rate card 1.55.
-- Ocean Freight: 1200 USD (normal rate, but inflated exchange rate).
INSERT INTO public.invoices (
    id, account_id, invoice_number,
    vendor_account_id,
    status, invoice_date, total_amount,
    extracted_data,
    created_by, created_at
) VALUES (
    'e1000000-0000-0000-0000-000000000004',
    'b4000000-0000-0000-0000-000000000004',
    'INV-VAL-004',
    'b5000000-0000-0000-0000-000000000005',
    'received',
    '2025-06-15'::date,
    1980.00,
    '{
        "departure_date": "2025-06-01",
        "exchange_rate": 1.65,
        "port_of_loading": "CNSHA",
        "port_of_discharge": "AUMEL",
        "line_items": [
            {
                "description": "Basic Ocean Freight",
                "charge_code": "2001",
                "segment": "PTP",
                "quantity": 1,
                "unit_rate": 1200.00,
                "amount": 1200.00,
                "currency": "USD"
            }
        ]
    }'::jsonb,
    'a6000000-0000-0000-0000-000000000006',
    NOW()
)
;


-- ----- Invoice 5: INV-VAL-005 - Backdated invoice -----
-- departure_date: 2024-06-15, invoice_date: 2025-01-10.
-- Should match Rate Card 2 (2024 rates): Ocean Freight 1100 USD.
INSERT INTO public.invoices (
    id, account_id, invoice_number,
    vendor_account_id,
    status, invoice_date, total_amount,
    extracted_data,
    created_by, created_at
) VALUES (
    'e1000000-0000-0000-0000-000000000005',
    'b4000000-0000-0000-0000-000000000004',
    'INV-VAL-005',
    'b5000000-0000-0000-0000-000000000005',
    'received',
    '2025-01-10'::date,
    1420.00,
    '{
        "departure_date": "2024-06-15",
        "exchange_rate": 1.48,
        "port_of_loading": "CNSHA",
        "port_of_discharge": "AUMEL",
        "line_items": [
            {
                "description": "Basic Ocean Freight",
                "charge_code": "2001",
                "segment": "PTP",
                "quantity": 1,
                "unit_rate": 1100.00,
                "amount": 1100.00,
                "currency": "USD"
            },
            {
                "description": "Terminal Handling Charge",
                "charge_code": "3001",
                "segment": "DEST",
                "quantity": 1,
                "unit_rate": 320.00,
                "amount": 320.00,
                "currency": "AUD"
            }
        ]
    }'::jsonb,
    'a6000000-0000-0000-0000-000000000006',
    NOW()
)
;


-- ----- Invoice 6: INV-VAL-006 - No departure_date -----
-- Missing departure_date; should fall back to invoice_date (2025-07-01) for rate card selection.
INSERT INTO public.invoices (
    id, account_id, invoice_number,
    vendor_account_id,
    status, invoice_date, total_amount,
    extracted_data,
    created_by, created_at
) VALUES (
    'e1000000-0000-0000-0000-000000000006',
    'b4000000-0000-0000-0000-000000000004',
    'INV-VAL-006',
    'b5000000-0000-0000-0000-000000000005',
    'received',
    '2025-07-01'::date,
    1550.00,
    '{
        "exchange_rate": 1.55,
        "port_of_loading": "CNSHA",
        "port_of_discharge": "AUMEL",
        "line_items": [
            {
                "description": "Basic Ocean Freight",
                "charge_code": "2001",
                "segment": "PTP",
                "quantity": 1,
                "unit_rate": 1200.00,
                "amount": 1200.00,
                "currency": "USD"
            },
            {
                "description": "Terminal Handling Charge",
                "charge_code": "3001",
                "segment": "DEST",
                "quantity": 1,
                "unit_rate": 350.00,
                "amount": 350.00,
                "currency": "AUD"
            }
        ]
    }'::jsonb,
    'a6000000-0000-0000-0000-000000000006',
    NOW()
)
;


-- ----- Invoice 7: INV-VAL-007 - No approved rate card (Yusen) -----
-- vendor_account_id = Yusen Logistics; no rate card exists for Yusen.
-- Should result in pending_rate_card status.
INSERT INTO public.invoices (
    id, account_id, invoice_number,
    vendor_account_id,
    status, invoice_date, total_amount,
    extracted_data,
    created_by, created_at
) VALUES (
    'e1000000-0000-0000-0000-000000000007',
    'b4000000-0000-0000-0000-000000000004',
    'INV-VAL-007',
    'b8000000-0000-0000-0000-000000000008',  -- Yusen Logistics
    'received',
    '2025-06-15'::date,
    1300.00,
    '{
        "departure_date": "2025-06-01",
        "exchange_rate": 1.55,
        "port_of_loading": "CNSHA",
        "port_of_discharge": "AUMEL",
        "line_items": [
            {
                "description": "Basic Ocean Freight",
                "charge_code": "2001",
                "segment": "PTP",
                "quantity": 1,
                "unit_rate": 1300.00,
                "amount": 1300.00,
                "currency": "USD"
            }
        ]
    }'::jsonb,
    'a6000000-0000-0000-0000-000000000006',
    NOW()
)
;


-- ----- Invoice 8: INV-VAL-008 - Undercharge -----
-- Ocean Freight: 1100 USD (vs expected 1200 = $100 undercharge).
-- Terminal Handling: 330 AUD (vs expected 350 = $20 undercharge).
INSERT INTO public.invoices (
    id, account_id, invoice_number,
    vendor_account_id,
    status, invoice_date, total_amount,
    extracted_data,
    created_by, created_at
) VALUES (
    'e1000000-0000-0000-0000-000000000008',
    'b4000000-0000-0000-0000-000000000004',
    'INV-VAL-008',
    'b5000000-0000-0000-0000-000000000005',
    'received',
    '2025-06-15'::date,
    1580.00,
    '{
        "departure_date": "2025-06-01",
        "exchange_rate": 1.55,
        "port_of_loading": "CNSHA",
        "port_of_discharge": "AUMEL",
        "line_items": [
            {
                "description": "Basic Ocean Freight",
                "charge_code": "2001",
                "segment": "PTP",
                "quantity": 1,
                "unit_rate": 1100.00,
                "amount": 1100.00,
                "currency": "USD"
            },
            {
                "description": "Terminal Handling Charge",
                "charge_code": "3001",
                "segment": "DEST",
                "quantity": 1,
                "unit_rate": 330.00,
                "amount": 330.00,
                "currency": "AUD"
            }
        ]
    }'::jsonb,
    'a6000000-0000-0000-0000-000000000006',
    NOW()
)
;


-- =====================================================
-- SECTION 8: VERIFICATION COUNTS
-- =====================================================
-- Verify the seed data was inserted correctly.

SELECT 'Rate Cards' AS entity, COUNT(*) AS count
FROM public.rate_cards
WHERE id IN (
    'c1000000-0000-0000-0000-000000000001',
    'c1000000-0000-0000-0000-000000000002',
    'c1000000-0000-0000-0000-000000000003'
)

UNION ALL

SELECT 'Rate Card Lane Pairs', COUNT(*)
FROM public.rate_card_lane_pairs
WHERE id IN (
    'd1000000-0000-0000-0000-000000000001',
    'd1000000-0000-0000-0000-000000000002',
    'd1000000-0000-0000-0000-000000000003'
)

UNION ALL

SELECT 'Rate Card Charges', COUNT(*)
FROM public.rate_card_charges
WHERE id::text LIKE 'f1000000-0000-0000-0000-%'

UNION ALL

SELECT 'Exchange Rates (validation seed)', COUNT(*)
FROM public.exchange_rates
WHERE source = 'seed_data'

UNION ALL

SELECT 'Rate Matching Rules (Lovisa)', COUNT(*)
FROM public.rate_matching_rules
WHERE account_id = 'b4000000-0000-0000-0000-000000000004'
  AND rule_name = 'Lovisa Default Tolerance'

UNION ALL

SELECT 'Vendor Tolerance Overrides', COUNT(*)
FROM public.vendor_tolerance_overrides
WHERE account_id = 'b4000000-0000-0000-0000-000000000004'

UNION ALL

SELECT 'Validation Test Invoices', COUNT(*)
FROM public.invoices
WHERE invoice_number LIKE 'INV-VAL-%'
  AND account_id = 'b4000000-0000-0000-0000-000000000004';
