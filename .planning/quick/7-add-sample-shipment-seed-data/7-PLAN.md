---
phase: quick
plan: 7
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/web/supabase/seeds/shipment-seed.sql
autonomous: true
requirements: []
must_haves:
  truths:
    - "4 sample shipments exist in the shipments table for ACME Logistics account after seeding"
    - "Re-running the seed file does not produce errors (idempotent via ON CONFLICT DO NOTHING)"
    - "Each shipment has distinct status, phase, and risk combinations for UI verification"
  artifacts:
    - path: "apps/web/supabase/seeds/shipment-seed.sql"
      provides: "4 shipment INSERT statements with ON CONFLICT DO NOTHING"
      contains: "INSERT INTO public.shipments"
  key_links: []
---

<objective>
Create a seed SQL file that inserts 4 sample shipments into the ACME Logistics account for UI verification of the shipment tracking list.

Purpose: Provide realistic test data spanning different statuses (in_transit, booked, delivered), phases (origin, in_transit, final_mile), and risk states so the shipment list UI can be verified end-to-end.
Output: apps/web/supabase/seeds/shipment-seed.sql
</objective>

<execution_context>
@/Users/vjvihsy/.claude/get-shit-done/workflows/execute-plan.md
@/Users/vjvihsy/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@apps/web/supabase/schemas/63-shipment-tracking-core.sql
@apps/web/supabase/seed.sql
</context>

<tasks>

<task type="auto">
  <name>Task 1: Create shipment seed SQL file with 4 sample shipments</name>
  <files>apps/web/supabase/seeds/shipment-seed.sql</files>
  <action>
Create `apps/web/supabase/seeds/shipment-seed.sql` with a single INSERT INTO public.shipments statement that inserts 4 rows for account_id `b1000000-0000-0000-0000-000000000001` (ACME Logistics). Use stable UUIDs prefixed with `s1000000-` for reproducibility. Use `created_by` = `a3000000-0000-0000-0000-000000000003` (lsp@trizel.ai, ACME owner).

Columns to populate per row (match schema from 63-shipment-tracking-core.sql):
- id, account_id, po_number, shipment_number, container_number, destination_location
- order_placement_date, booking_date (null unless implied), etd, atd, eta, ata, target_delivery_date, actual_delivery_date
- status (shipment_status enum), phase (shipment_phase enum)
- is_at_risk, risk_reason
- created_by

Row 1 — In-transit shipment:
  id: s1000000-0000-0000-0000-000000000001
  po_number: LOV-2024-0847, shipment_number: DSVSHA240201, container_number: TCLU1234567
  status: in_transit, phase: in_transit, destination: Melbourne DC
  order_placement_date: 2025-12-01, etd: 2026-01-15, atd: 2026-01-16, eta: 2026-02-28
  is_at_risk: false

Row 2 — Booked, at-risk shipment:
  id: s1000000-0000-0000-0000-000000000002
  po_number: LOV-2024-0923, shipment_number: DSVSHA240215, container_number: MSKU9876543
  status: booked, phase: origin, destination: Sydney Store 12
  order_placement_date: 2026-01-10, etd: 2026-02-20
  is_at_risk: true, risk_reason: 'Booking confirmation delayed — carrier capacity issue'

Row 3 — Booked, no dates yet:
  id: s1000000-0000-0000-0000-000000000003
  po_number: LOV-2024-1102, shipment_number: YUSSHA240301, container_number: CMAU5551234
  status: booked, phase: origin, destination: Brisbane DC
  order_placement_date: 2026-02-01
  is_at_risk: false

Row 4 — Delivered shipment (complete lifecycle):
  id: s1000000-0000-0000-0000-000000000004
  po_number: LOV-2024-1205, shipment_number: SEKSHA240310, container_number: HLXU7778899
  status: delivered, phase: final_mile, destination: Perth Store 3
  order_placement_date: 2025-10-15, etd: 2025-11-01, atd: 2025-11-02, eta: 2025-12-10, ata: 2025-12-11
  target_delivery_date: 2025-12-20, actual_delivery_date: 2025-12-18
  is_at_risk: false

Use `ON CONFLICT (id) DO NOTHING` for idempotency. Add a header comment block matching the style in seed.sql. NULL columns can be omitted from the INSERT by using explicit column list.
  </action>
  <verify>
    Run `cat apps/web/supabase/seeds/shipment-seed.sql` and confirm:
    1. File contains INSERT INTO public.shipments with 4 VALUES rows
    2. All 4 UUIDs are distinct s1000000-... pattern
    3. ON CONFLICT (id) DO NOTHING is present
    4. Enum values match schema: status in (booked, in_transit, delivered), phase in (origin, in_transit, final_mile)
    5. account_id is b1000000-0000-0000-0000-000000000001 for all rows
  </verify>
  <done>
    Seed file exists at apps/web/supabase/seeds/shipment-seed.sql with 4 idempotent shipment inserts covering in_transit, booked, booked (minimal), and delivered statuses. File is picked up by supabase config seed path `./seeds/*.sql`.
  </done>
</task>

</tasks>

<verification>
- File exists: `apps/web/supabase/seeds/shipment-seed.sql`
- SQL is syntactically valid (no mismatched quotes, correct enum cast)
- All 4 rows reference ACME Logistics account_id
- ON CONFLICT ensures idempotency
</verification>

<success_criteria>
- Seed file created with 4 shipments spanning 3 different statuses and all 3 phases
- File is idempotent (safe to run multiple times)
- Column names exactly match schema in 63-shipment-tracking-core.sql
</success_criteria>

<output>
After completion, create `.planning/quick/7-add-sample-shipment-seed-data/7-SUMMARY.md`

Commit message: `feat(shipments): add 4 sample shipment seed data for verification`
</output>
