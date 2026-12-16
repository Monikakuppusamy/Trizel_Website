---
phase: 12-fix-shipment-export-b3-silent-failure-wr
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/web/app/home/[account]/shipments/_lib/server/export-actions.ts
autonomous: true
requirements: [B3, B4]
must_haves:
  truths:
    - "Shipment export query orders by 'updated_at' (existing column) instead of non-existent 'last_modified'"
    - "Exported CSV/XLSX includes MBL Number column after Shipment #"
    - "Export action completes without silent failure for all tabs and formats"
  artifacts:
    - path: "apps/web/app/home/[account]/shipments/_lib/server/export-actions.ts"
      provides: "Fixed export action with correct order column and MBL column"
      contains: "updated_at"
  key_links:
    - from: "export-actions.ts query"
      to: "shipments table"
      via: "supabase .order() and .select()"
      pattern: "order\\('updated_at'"
---

<objective>
Fix two bugs in the shipment export server action: (B3) query orders by non-existent 'last_modified' column causing silent failure, and (B4) MBL Number column missing from export output.

Purpose: Shipment exports silently return empty/error results because the ORDER BY references a column that does not exist on the shipments table. Additionally, users need MBL Number in their exports.
Output: Working export-actions.ts with both bugs resolved.
</objective>

<execution_context>
@/Users/vjvihsy/.claude/get-shit-done/workflows/execute-plan.md
@/Users/vjvihsy/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@apps/web/app/home/[account]/shipments/_lib/server/export-actions.ts
</context>

<tasks>

<task type="auto">
  <name>Task 1: Fix order column and add MBL Number to shipment export</name>
  <files>apps/web/app/home/[account]/shipments/_lib/server/export-actions.ts</files>
  <action>
Make three changes in export-actions.ts:

1. **EXPORT_COLUMNS array (line ~30):** Insert a new entry after the shipment_number entry (line 30):
   ```
   { key: 'mbl_number', label: 'MBL Number' },
   ```
   This goes between `{ key: 'shipment_number', label: 'Shipment #' }` and `{ key: 'container_number', label: 'Container Number' }`.

2. **Select column list (line ~237):** Add 'mbl_number' and 'updated_at' to the .select() array. Insert 'mbl_number' after 'shipment_number', and add 'updated_at' at the end of the array (before the `.join(', ')`).

3. **Order clause (line 286):** Change:
   ```
   query = query.order('last_modified', { ascending: false });
   ```
   To:
   ```
   query = query.order('updated_at', { ascending: false });
   ```
  </action>
  <verify>
    <automated>cd /Users/vjvihsy/claude-projects/trizel-ai && pnpm --filter web typecheck 2>&1 | tail -20</automated>
  </verify>
  <done>
    - EXPORT_COLUMNS includes { key: 'mbl_number', label: 'MBL Number' } after shipment_number
    - Select query includes 'mbl_number' and 'updated_at'
    - Order clause uses 'updated_at' instead of 'last_modified'
    - TypeScript compilation passes
  </done>
</task>

</tasks>

<verification>
- `pnpm --filter web typecheck` passes without errors
- Grep confirms no remaining references to 'last_modified' in export-actions.ts
- Grep confirms 'mbl_number' appears in both EXPORT_COLUMNS and select list
- Grep confirms 'updated_at' appears in both select list and order clause
</verification>

<success_criteria>
- Shipment export no longer references non-existent 'last_modified' column
- MBL Number column is present in exported CSV/XLSX output
- Type checking passes cleanly
</success_criteria>

<output>
After completion, create `.planning/quick/12-fix-shipment-export-b3-silent-failure-wr/12-SUMMARY.md`
</output>
