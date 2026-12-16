-- =====================================================
-- SHIPMENT TRACKING SEED DATA
-- =====================================================
-- This seed file inserts 4 sample shipments for the ACME Logistics
-- account to enable UI verification of the shipment tracking list.
--
-- Covers: in_transit, booked (at-risk), booked (minimal), delivered
-- Phases: origin, in_transit, final_mile
-- Runs AFTER main seed.sql which creates accounts and users.
--
-- FOR LOCAL DEVELOPMENT ONLY - Never runs in production.
--
-- Stable UUID scheme:
--   d1000000-...  Shipments
--
-- Key accounts:
--   ACME Logistics (LSP)     = b1000000-0000-0000-0000-000000000001
--   lsp@trizel.ai            = a3000000-0000-0000-0000-000000000003
-- =====================================================

INSERT INTO public.shipments (
    id,
    account_id,
    po_number,
    shipment_number,
    container_number,
    destination_location,
    order_placement_date,
    etd,
    atd,
    eta,
    ata,
    target_delivery_date,
    actual_delivery_date,
    status,
    phase,
    is_at_risk,
    risk_reason,
    created_by
) VALUES

    -- Row 1: In-transit shipment (active, no risk)
    (
        'd1000000-0000-0000-0000-000000000001',
        'b1000000-0000-0000-0000-000000000001',
        'LOV-2024-0847',
        'DSVSHA240201',
        'TCLU1234567',
        'Melbourne DC',
        '2025-12-01',
        '2026-01-15',
        '2026-01-16',
        '2026-02-28',
        NULL,
        NULL,
        NULL,
        'in_transit',
        'in_transit',
        false,
        NULL,
        'a3000000-0000-0000-0000-000000000003'
    ),

    -- Row 2: Booked, at-risk shipment (carrier capacity issue)
    (
        'd1000000-0000-0000-0000-000000000002',
        'b1000000-0000-0000-0000-000000000001',
        'LOV-2024-0923',
        'DSVSHA240215',
        'MSKU9876543',
        'Sydney Store 12',
        '2026-01-10',
        '2026-02-20',
        NULL,
        NULL,
        NULL,
        NULL,
        NULL,
        'booked',
        'origin',
        true,
        'Booking confirmation delayed — carrier capacity issue',
        'a3000000-0000-0000-0000-000000000003'
    ),

    -- Row 3: Booked, minimal dates (newly created)
    (
        'd1000000-0000-0000-0000-000000000003',
        'b1000000-0000-0000-0000-000000000001',
        'LOV-2024-1102',
        'YUSSHA240301',
        'CMAU5551234',
        'Brisbane DC',
        '2026-02-01',
        NULL,
        NULL,
        NULL,
        NULL,
        NULL,
        NULL,
        'booked',
        'origin',
        false,
        NULL,
        'a3000000-0000-0000-0000-000000000003'
    ),

    -- Row 4: Delivered shipment (complete lifecycle)
    (
        'd1000000-0000-0000-0000-000000000004',
        'b1000000-0000-0000-0000-000000000001',
        'LOV-2024-1205',
        'SEKSHA240310',
        'HLXU7778899',
        'Perth Store 3',
        '2025-10-15',
        '2025-11-01',
        '2025-11-02',
        '2025-12-10',
        '2025-12-11',
        '2025-12-20',
        '2025-12-18',
        'delivered',
        'final_mile',
        false,
        NULL,
        'a3000000-0000-0000-0000-000000000003'
    )

ON CONFLICT (id) DO NOTHING;

-- =====================================================
-- HBL MILESTONE DATE UPDATES
-- =====================================================
-- Populate booking/physical milestone dates on shipments
-- so hierarchy view milestone bars show filled dots.
-- =====================================================

-- DSVSHA240201 (in-transit, linked to MBL) — all 4 physical milestones
-- Combined with existing etd/atd/eta, this gives 7/7 filled dots.
UPDATE public.shipments SET
  booking_date = '2025-12-15',
  empty_pickup_date = '2026-01-05',
  container_loading_date = '2026-01-10',
  gate_in_date = '2026-01-13'
WHERE id = 'd1000000-0000-0000-0000-000000000001'
  AND booking_date IS NULL;

-- LOV-2024-0923 / DSVSHA240215 (at-risk, unlinked) — only booking + pickup
-- Intentionally stalled: shows 3 filled dots (booking, pickup, etd) in red.
UPDATE public.shipments SET
  booking_date = '2026-02-20',
  empty_pickup_date = '2026-02-25'
WHERE id = 'd1000000-0000-0000-0000-000000000002'
  AND booking_date IS NULL;

-- LOV-2024-1205 / SEKSHA240310 (delivered, unlinked) — full lifecycle
-- All 4 physical milestones + existing etd/atd/eta/ata = 7/7 green dots.
UPDATE public.shipments SET
  booking_date = '2025-10-20',
  empty_pickup_date = '2025-10-25',
  container_loading_date = '2025-10-28',
  gate_in_date = '2025-10-30'
WHERE id = 'd1000000-0000-0000-0000-000000000004'
  AND booking_date IS NULL;


-- =====================================================
-- ETA HISTORY SEED DATA
-- =====================================================
-- 4 ETA/ETD history entries for In Transit shipment
-- LOV-2024-0847 (d1000000-0000-0000-0000-000000000001)
--
-- Stable UUID scheme:
--   e1000000-...  ETA history entries
-- =====================================================

INSERT INTO public.shipment_eta_history (
    id,
    account_id,
    shipment_id,
    field_name,
    previous_value,
    new_value,
    is_initial,
    changed_by,
    change_source,
    created_at
) VALUES

    -- Entry 1: Initial ETD set from template
    (
        'e1000000-0000-0000-0000-000000000001',
        'b1000000-0000-0000-0000-000000000001',
        'd1000000-0000-0000-0000-000000000001',
        'etd',
        NULL,
        '2026-01-15',
        true,
        'a3000000-0000-0000-0000-000000000003',
        'template',
        '2025-12-01 09:00:00+00'
    ),

    -- Entry 2: Initial ETA set from template
    (
        'e1000000-0000-0000-0000-000000000002',
        'b1000000-0000-0000-0000-000000000001',
        'd1000000-0000-0000-0000-000000000001',
        'eta',
        NULL,
        '2026-02-20',
        true,
        'a3000000-0000-0000-0000-000000000003',
        'template',
        '2025-12-01 09:00:00+00'
    ),

    -- Entry 3: ETA revision 1 — carrier delay (system)
    (
        'e1000000-0000-0000-0000-000000000003',
        'b1000000-0000-0000-0000-000000000001',
        'd1000000-0000-0000-0000-000000000001',
        'eta',
        '2026-02-20',
        '2026-02-25',
        false,
        'a3000000-0000-0000-0000-000000000003',
        'system',
        '2026-01-20 14:30:00+00'
    ),

    -- Entry 4: ETA revision 2 — manual override
    (
        'e1000000-0000-0000-0000-000000000004',
        'b1000000-0000-0000-0000-000000000001',
        'd1000000-0000-0000-0000-000000000001',
        'eta',
        '2026-02-25',
        '2026-02-28',
        false,
        'a3000000-0000-0000-0000-000000000003',
        'manual',
        '2026-02-10 11:15:00+00'
    )

ON CONFLICT (id) DO NOTHING;


-- =====================================================
-- AUDIT LOG SEED DATA
-- =====================================================
-- 6 audit log entries for In Transit shipment
-- LOV-2024-0847 (d1000000-0000-0000-0000-000000000001)
--
-- Stable UUID scheme:
--   f1000000-...  Audit log entries
-- =====================================================

INSERT INTO public.shipment_audit_log (
    id,
    account_id,
    shipment_id,
    field_name,
    old_value,
    new_value,
    changed_by,
    change_source,
    reason,
    created_at
) VALUES

    -- Entry 1: Status change to booked
    (
        'f1000000-0000-0000-0000-000000000001',
        'b1000000-0000-0000-0000-000000000001',
        'd1000000-0000-0000-0000-000000000001',
        'status',
        NULL,
        'booked',
        'a3000000-0000-0000-0000-000000000003',
        'template',
        NULL,
        '2025-12-01 09:00:00+00'
    ),

    -- Entry 2: order_placement_date set
    (
        'f1000000-0000-0000-0000-000000000002',
        'b1000000-0000-0000-0000-000000000001',
        'd1000000-0000-0000-0000-000000000001',
        'order_placement_date',
        NULL,
        '2025-12-01',
        'a3000000-0000-0000-0000-000000000003',
        'template',
        NULL,
        '2025-12-01 09:00:00+00'
    ),

    -- Entry 3: ETD set from template
    (
        'f1000000-0000-0000-0000-000000000003',
        'b1000000-0000-0000-0000-000000000001',
        'd1000000-0000-0000-0000-000000000001',
        'etd',
        NULL,
        '2026-01-15',
        'a3000000-0000-0000-0000-000000000003',
        'template',
        NULL,
        '2025-12-01 09:05:00+00'
    ),

    -- Entry 4: ETA updated — carrier delay (system)
    (
        'f1000000-0000-0000-0000-000000000004',
        'b1000000-0000-0000-0000-000000000001',
        'd1000000-0000-0000-0000-000000000001',
        'eta',
        '2026-02-20',
        '2026-02-25',
        'a3000000-0000-0000-0000-000000000003',
        'system',
        NULL,
        '2026-01-20 14:30:00+00'
    ),

    -- Entry 5: ETA updated — manual override with reason
    (
        'f1000000-0000-0000-0000-000000000005',
        'b1000000-0000-0000-0000-000000000001',
        'd1000000-0000-0000-0000-000000000001',
        'eta',
        '2026-02-25',
        '2026-02-28',
        'a3000000-0000-0000-0000-000000000003',
        'manual',
        'Port congestion at Melbourne — revised based on vessel tracking update from carrier',
        '2026-02-10 11:15:00+00'
    ),

    -- Entry 6: Status change to in_transit (system)
    (
        'f1000000-0000-0000-0000-000000000006',
        'b1000000-0000-0000-0000-000000000001',
        'd1000000-0000-0000-0000-000000000001',
        'status',
        'booked',
        'in_transit',
        'a3000000-0000-0000-0000-000000000003',
        'system',
        NULL,
        '2026-01-16 06:00:00+00'
    )

ON CONFLICT (id) DO NOTHING;

-- =====================================================
-- MASTER BILL SEED DATA
-- =====================================================
-- 1 MBL for testing the R1 hierarchy drill-down.
-- Linked to shipment DSVSHA240201 (d1000000-...-001).
--
-- Stable UUID scheme:
--   m1000000-...  Master Bills
-- =====================================================

ALTER TABLE master_bills DISABLE ROW LEVEL SECURITY;

INSERT INTO public.master_bills (
    id,
    account_id,
    mbl_number,
    booking_number,
    carrier,
    vessel,
    voyage,
    route,
    port_of_loading,
    port_of_discharge,
    etd,
    atd,
    eta,
    ata,
    status,
    created_by,
    created_at
) VALUES
    (
        'a1b00000-0000-0000-0000-000000000001',
        'b1000000-0000-0000-0000-000000000001',
        'MAEU2602SHA001',
        'BK-2602-001',
        'Maersk',
        'Maersk Seletar',
        'MS-026E',
        'SHA -> AUMEL',
        'Shanghai',
        'Melbourne',
        '2026-01-15',
        '2026-01-16',
        '2026-02-28',
        NULL,
        'in_transit',
        'a3000000-0000-0000-0000-000000000003',
        '2025-12-01 08:00:00+00'
    )
ON CONFLICT (id) DO NOTHING;

-- Link shipment DSVSHA240201 to this MBL
UPDATE public.shipments
SET master_bill_id = 'a1b00000-0000-0000-0000-000000000001'
WHERE id = 'd1000000-0000-0000-0000-000000000001'
  AND master_bill_id IS NULL;


-- =====================================================
-- CONTAINER SEED DATA
-- =====================================================
-- 1 container for testing the container detail page.
-- Linked to shipment DSVSHA240201 (d1000000-...-001)
-- under MBL MAEU2602SHA001 (m1000000-...-001).
--
-- Stable UUID scheme:
--   c1000000-...  Containers
-- =====================================================

INSERT INTO public.shipment_containers (
    id,
    account_id,
    shipment_id,
    container_number,
    seal_number,
    container_type,
    empty_pickup_date,
    container_loading_date,
    gate_in_date
) VALUES
    (
        'a1c00000-0000-0000-0000-000000000001',
        'b1000000-0000-0000-0000-000000000001',
        'd1000000-0000-0000-0000-000000000001',
        'MSKU7234561',
        'SL-89012',
        '40HC',
        '2026-01-05',
        '2026-01-10',
        '2026-01-13'
    )
ON CONFLICT (id) DO NOTHING;

-- =====================================================
-- SHIPMENT DOCUMENT SEED DATA
-- =====================================================
-- 4 document records for HBL DSVSHA240201 to demo
-- the documents feature with version history.
-- Bill of Lading has v1 (superseded) + v2 (active).
--
-- Stable UUID scheme:
--   d2000000-...  Document records
--
-- NOTE: These are metadata-only records. Actual files
-- do NOT exist in storage -- the UI will show the
-- document rows but download links will 404.
-- This is acceptable for seed/demo purposes.
-- =====================================================

ALTER TABLE public.shipment_documents DISABLE ROW LEVEL SECURITY;

INSERT INTO public.shipment_documents (
    id,
    account_id,
    entity_id,
    entity_type,
    document_type,
    custom_type_label,
    version_number,
    status,
    superseded_at,
    superseded_by_id,
    file_name,
    file_path,
    file_size,
    mime_type,
    uploaded_by,
    deleted_at,
    deleted_by,
    created_at
) VALUES

    -- Bill of Lading v1 (superseded -- replaced by v2)
    (
        'd2000000-0000-0000-0000-000000000001',
        'b1000000-0000-0000-0000-000000000001',
        'd1000000-0000-0000-0000-000000000001',
        'hbl',
        'bill_of_lading',
        NULL,
        1,
        'superseded',
        '2026-02-15 10:00:00+00',
        'd2000000-0000-0000-0000-000000000002',
        'DSVSHA240201_BL_v1.pdf',
        'b1000000-0000-0000-0000-000000000001/hbl/d1000000-0000-0000-0000-000000000001/1706000000_DSVSHA240201_BL_v1.pdf',
        245760,
        'application/pdf',
        'a3000000-0000-0000-0000-000000000003',
        NULL,
        NULL,
        '2026-01-20 09:00:00+00'
    ),

    -- Bill of Lading v2 (active -- current version)
    (
        'd2000000-0000-0000-0000-000000000002',
        'b1000000-0000-0000-0000-000000000001',
        'd1000000-0000-0000-0000-000000000001',
        'hbl',
        'bill_of_lading',
        NULL,
        2,
        'active',
        NULL,
        NULL,
        'DSVSHA240201_BL_v2.pdf',
        'b1000000-0000-0000-0000-000000000001/hbl/d1000000-0000-0000-0000-000000000001/1708000000_DSVSHA240201_BL_v2.pdf',
        312400,
        'application/pdf',
        'a3000000-0000-0000-0000-000000000003',
        NULL,
        NULL,
        '2026-02-15 10:00:00+00'
    ),

    -- Commercial Invoice v1 (active)
    (
        'd2000000-0000-0000-0000-000000000003',
        'b1000000-0000-0000-0000-000000000001',
        'd1000000-0000-0000-0000-000000000001',
        'hbl',
        'commercial_invoice',
        NULL,
        1,
        'active',
        NULL,
        NULL,
        'DSVSHA240201_CommercialInvoice.pdf',
        'b1000000-0000-0000-0000-000000000001/hbl/d1000000-0000-0000-0000-000000000001/1707000000_DSVSHA240201_CommercialInvoice.pdf',
        189000,
        'application/pdf',
        'a3000000-0000-0000-0000-000000000003',
        NULL,
        NULL,
        '2026-01-25 14:30:00+00'
    ),

    -- Packing List v1 (active)
    (
        'd2000000-0000-0000-0000-000000000004',
        'b1000000-0000-0000-0000-000000000001',
        'd1000000-0000-0000-0000-000000000001',
        'hbl',
        'packing_list',
        NULL,
        1,
        'active',
        NULL,
        NULL,
        'DSVSHA240201_PackingList.pdf',
        'b1000000-0000-0000-0000-000000000001/hbl/d1000000-0000-0000-0000-000000000001/1707000000_DSVSHA240201_PackingList.pdf',
        156000,
        'application/pdf',
        'a3000000-0000-0000-0000-000000000003',
        NULL,
        NULL,
        '2026-01-25 15:00:00+00'
    )

ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.shipment_documents ENABLE ROW LEVEL SECURITY;
