---
phase: quick
plan: 8
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/web/supabase/seeds/shipment-seed.sql
autonomous: true
requirements: []

must_haves:
  truths:
    - "In Transit shipment LOV-2024-0847 has 4 ETA history entries visible in the detail page"
    - "In Transit shipment LOV-2024-0847 has 6 audit log entries visible in the detail page"
  artifacts:
    - path: "apps/web/supabase/seeds/shipment-seed.sql"
      provides: "ETA history and audit log seed data appended after shipment inserts"
      contains: "shipment_eta_history"
  key_links: []
---

<objective>
Add seed data for `shipment_eta_history` and `shipment_audit_log` tables targeting the In Transit shipment (LOV-2024-0847, id `d1000000-0000-0000-0000-000000000001`).

Purpose: Provide realistic ETA revision history and audit trail entries so the shipment detail page ETA History and Audit Log tabs render meaningful data during development.

Output: Updated `shipment-seed.sql` with ETA history and audit log INSERT statements.
</objective>

<execution_context>
@/Users/vjvihsy/.claude/get-shit-done/workflows/execute-plan.md
@/Users/vjvihsy/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@apps/web/supabase/seeds/shipment-seed.sql
@apps/web/supabase/schemas/63-shipment-tracking-core.sql
</context>

<tasks>

<task type="auto">
  <name>Task 1: Append ETA history and audit log seed data to shipment-seed.sql</name>
  <files>apps/web/supabase/seeds/shipment-seed.sql</files>
  <action>
Append two INSERT blocks to the end of `apps/web/supabase/seeds/shipment-seed.sql`, after the existing shipments ON CONFLICT statement.

**Use stable UUIDs:**
- ETA history IDs: `e1000000-0000-0000-0000-00000000000{1-4}`
- Audit log IDs:   `f1000000-0000-0000-0000-00000000000{1-6}`

**Target shipment:** `d1000000-0000-0000-0000-000000000001` (LOV-2024-0847, In Transit)
**Account:** `b1000000-0000-0000-0000-000000000001` (ACME Logistics)
**Changed by:** `a3000000-0000-0000-0000-000000000003` (lsp@trizel.ai)

**INSERT INTO public.shipment_eta_history** (4 rows):

1. Initial ETD set (is_initial=true, field_name='etd', previous_value=NULL, new_value='2026-01-15', change_source='template', created_at='2025-12-01 09:00:00+00')
2. Initial ETA set (is_initial=true, field_name='eta', previous_value=NULL, new_value='2026-02-20', change_source='template', created_at='2025-12-01 09:00:00+00')
3. ETA revision 1 — carrier delay (is_initial=false, field_name='eta', previous_value='2026-02-20', new_value='2026-02-25', change_source='system', created_at='2026-01-20 14:30:00+00')
4. ETA revision 2 — manual override (is_initial=false, field_name='eta', previous_value='2026-02-25', new_value='2026-02-28', change_source='manual', created_at='2026-02-10 11:15:00+00')

Use `ON CONFLICT (id) DO NOTHING;`

**INSERT INTO public.shipment_audit_log** (6 rows):

1. Status change to booked (field_name='status', old_value=NULL, new_value='booked', change_source='template', reason=NULL, created_at='2025-12-01 09:00:00+00')
2. order_placement_date set (field_name='order_placement_date', old_value=NULL, new_value='2025-12-01', change_source='template', reason=NULL, created_at='2025-12-01 09:00:00+00')
3. ETD set (field_name='etd', old_value=NULL, new_value='2026-01-15', change_source='template', reason=NULL, created_at='2025-12-01 09:05:00+00')
4. ETA updated — carrier delay (field_name='eta', old_value='2026-02-20', new_value='2026-02-25', change_source='system', reason=NULL, created_at='2026-01-20 14:30:00+00')
5. ETA updated — manual override with reason (field_name='eta', old_value='2026-02-25', new_value='2026-02-28', change_source='manual', reason='Port congestion at Melbourne — revised based on vessel tracking update from carrier', created_at='2026-02-10 11:15:00+00')
6. Status change to in_transit (field_name='status', old_value='booked', new_value='in_transit', change_source='system', reason=NULL, created_at='2026-01-16 06:00:00+00')

Use `ON CONFLICT (id) DO NOTHING;`

Keep the same file header comment style. Add a section separator comment before each INSERT block.
  </action>
  <verify>
    <automated>grep -c "shipment_eta_history" apps/web/supabase/seeds/shipment-seed.sql | grep -q "1" && grep -c "shipment_audit_log" apps/web/supabase/seeds/shipment-seed.sql | grep -q "1" && echo "PASS" || echo "FAIL"</automated>
  </verify>
  <done>shipment-seed.sql contains 4 ETA history rows and 6 audit log rows for the In Transit shipment, all with valid UUIDs, correct foreign keys, and ON CONFLICT guards</done>
</task>

</tasks>

<verification>
- File parses as valid SQL (no syntax errors in INSERT statements)
- All UUID references match existing seed data (shipment, account, user IDs)
- All field_name values match schema CHECK constraints ('etd', 'eta' for eta_history)
- All change_source values are valid enum values ('template', 'manual', 'system')
- ON CONFLICT guards prevent duplicate errors on re-run
</verification>

<success_criteria>
- `shipment-seed.sql` has 4 `shipment_eta_history` rows for shipment d1000000-...-000000000001
- `shipment-seed.sql` has 6 `shipment_audit_log` rows for the same shipment
- ETA history shows a realistic progression: initial ETD/ETA -> 2 ETA revisions
- Audit log covers status changes, booking date, ETD/ETA updates, and one manual override with reason text
- Seed file runs without errors on `pnpm supabase:web:start`
</success_criteria>

<output>
After completion, create `.planning/quick/8-add-eta-audit-seed-data/8-SUMMARY.md`
</output>
