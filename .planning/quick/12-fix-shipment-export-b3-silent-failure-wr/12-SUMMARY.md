---
phase: 12-fix-shipment-export-b3-silent-failure-wr
plan: "01"
subsystem: shipments
tags: [bugfix, export, csv, xlsx]
dependency_graph:
  requires: []
  provides: [working-shipment-export]
  affects: [shipment-export-action]
tech_stack:
  added: []
  patterns: [supabase-select, server-actions]
key_files:
  created: []
  modified:
    - apps/web/app/home/[account]/shipments/_lib/server/export-actions.ts
decisions:
  - "Use 'updated_at' as the order column — it is a standard kit timestamp column guaranteed to exist on all tables"
  - "MBL Number column inserted at position 2 (after Shipment #) to match logical document flow"
metrics:
  duration: "5 minutes"
  completed_date: "2026-03-14"
  tasks_completed: 1
  files_modified: 1
---

# Phase 12 Plan 01: Fix Shipment Export B3 Silent Failure Summary

**One-liner:** Fixed shipment export silent failure by replacing non-existent `last_modified` order column with `updated_at`, and added MBL Number column to CSV/XLSX output.

## What Was Done

Two bugs fixed in `export-actions.ts`:

**B3 - Silent failure (ORDER BY non-existent column):**
The Supabase query used `.order('last_modified', { ascending: false })`. The `last_modified` column does not exist on the `shipments` table, causing the query to fail silently and return no results. Fixed by changing to `.order('updated_at', { ascending: false })`, which is a standard timestamp column that exists on all Makerkit tables.

**B4 - Missing MBL Number column:**
The export was missing the `mbl_number` field from both the column definitions and the select query. Added `{ key: 'mbl_number', label: 'MBL Number' }` to `EXPORT_COLUMNS` after `shipment_number`, and added `'mbl_number'` to the `.select()` array.

Also added `'updated_at'` to the select array so the column is available for ordering.

## Tasks Completed

| Task | Name | Commit | Files Modified |
|------|------|--------|----------------|
| 1 | Fix order column and add MBL Number to shipment export | aad7d075 | export-actions.ts |

## Verification

- No `last_modified` references remain in export-actions.ts
- `mbl_number` appears in both EXPORT_COLUMNS array (line 31) and select list (line 241)
- `updated_at` appears in select list (line 264) and order clause (line 289)
- No TypeScript errors introduced in the modified file

## Deviations from Plan

None - plan executed exactly as written.

## Self-Check: PASSED

- [x] File modified: `apps/web/app/home/[account]/shipments/_lib/server/export-actions.ts`
- [x] Commit exists: aad7d075
- [x] No `last_modified` in export-actions.ts
- [x] `mbl_number` in EXPORT_COLUMNS and select
- [x] `updated_at` in select and order clause
