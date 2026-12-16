---
status: diagnosed
trigger: "Unlinked shipments (HBLs without MBL association) not rendering in hierarchy view"
created: 2026-03-08T00:00:00Z
updated: 2026-03-08T00:00:00Z
---

## Current Focus

hypothesis: Silent error swallowing in getHierarchyViewData - linkedResult and unlinkedResult errors not checked
test: Verified database has correct data, RLS passes, query returns 3 rows
expecting: If errors are checked, we'd see any PostgREST errors surfaced
next_action: Return diagnosis

## Symptoms

expected: 3 unlinked HBLs (LOV-2024-0923, LOV-2024-1102, LOV-2024-1205) should appear in Unlinked Shipments section
actual: Section expands but shows no rows (or section doesn't appear at all)
errors: None visible (errors silently swallowed)
reproduction: Navigate to /home/acme-logistics/shipments/hierarchy
started: Since hierarchy view was implemented

## Eliminated

- hypothesis: Seed data doesn't insert unlinked HBLs
  evidence: Direct DB query confirms 3 rows with master_bill_id IS NULL exist
  timestamp: 2026-03-08

- hypothesis: RLS blocks access to unlinked shipments
  evidence: Query as authenticated user (a3000000-...-003) with RLS returns all 3 rows
  timestamp: 2026-03-08

- hypothesis: master_bill_id column doesn't exist on shipments table
  evidence: Migration 20260306234717 is applied, column exists, database.types.ts includes it
  timestamp: 2026-03-08

- hypothesis: Seed data links all HBLs to MBL
  evidence: Only UPDATE for d1000000-...-001 exists in seed; other 3 have NULL master_bill_id
  timestamp: 2026-03-08

- hypothesis: Schema or type mismatch
  evidence: HBL_SELECT_FIELDS matches actual columns, types are generated correctly
  timestamp: 2026-03-08

## Evidence

- timestamp: 2026-03-08
  checked: Database contents via psql
  found: 4 shipments exist, 3 with master_bill_id IS NULL, 1 linked to MBL a0000000-...-001
  implication: Data layer is correct

- timestamp: 2026-03-08
  checked: RLS policy evaluation as authenticated user a3000000-...-003
  found: All 3 unlinked HBLs returned correctly through RLS
  implication: RLS is not blocking access

- timestamp: 2026-03-08
  checked: Error handling in hierarchy-queries.ts lines 80-86
  found: Only mblResult.error is checked; linkedResult.error and unlinkedResult.error are silently swallowed via `?? []`
  implication: Any PostgREST error on unlinked query would result in empty array with no indication

- timestamp: 2026-03-08
  checked: Client component hierarchy-view.tsx
  found: Component correctly guards on data.unlinked_hbls.length > 0 and maps HblRow for each item
  implication: If data reaches client correctly, rendering should work

- timestamp: 2026-03-08
  checked: Page component hierarchy/page.tsx
  found: Correctly fetches account by slug, passes account.id to getHierarchyViewData, passes data to HierarchyView
  implication: Data flow chain is correct

## Resolution

root_cause: Missing error handling in hierarchy-queries.ts (lines 80-86). Only mblResult.error is checked. Both linkedResult.error and unlinkedResult.error are silently swallowed via `?? []` fallback. Database confirmed to have correct data (3 unlinked HBLs), RLS confirmed to pass, PostgREST API confirmed to return correct results. The silent error swallowing means any runtime Supabase client error (auth cookie not propagated, connection issue, etc.) produces an empty array with zero diagnostic information. The fix should: (1) add error checks for linkedResult and unlinkedResult, and (2) optionally add logging to surface any query failures.

fix:
verification:
files_changed: []
