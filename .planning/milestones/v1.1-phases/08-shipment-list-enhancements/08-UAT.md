---
status: resolved
phase: 08-shipment-list-enhancements
source: [08-01-SUMMARY.md, 08-02-SUMMARY.md]
started: 2026-03-07T20:15:00Z
updated: 2026-03-07T21:00:00Z
---

## Current Test

[testing complete]

## Tests

### 1. MBL # Column with Purple Links
expected: Navigate to the shipment list page. The table should show an "MBL #" column. Each MBL number should appear in purple monospace text. Clicking an MBL # link should navigate to the MBL detail page (not trigger the row click).
result: issue
reported: "Shipments page crashes with a 400 error when any shipment has a linked MBL. Supabase JS foreign key JOIN syntax master_bill:master_bills!master_bill_id(mbl_number) triggers an RLS evaluation error (type app_permissions does not exist at the PostgREST layer) when joining to the master_bills table. When no shipments have MBL links (all master_bill_id = null), the page loads correctly with -- in the MBL column."
severity: blocker

### 2. Wireframe Column Order
expected: Columns in the shipment table should appear in this order: PO# | Shipment# (HBL) | MBL# | Container | Destination | Status | Phase | ETD | ETA | At Risk | Buffer. The "Target" column should no longer be visible.
result: pass

### 3. Dark Theme as Default
expected: When loading the app for the first time (or in a fresh browser), the UI should default to dark theme with very dark backgrounds (#0c0c0c). The theme toggle should still work to switch to light mode if desired.
result: pass

### 4. Global Search Bar Visible
expected: On the shipment dashboard, a search bar should be visible (replacing the old search). It should have placeholder text indicating it searches across MBL, HBL, Container, and PO numbers.
result: pass

### 5. Type-Ahead Search with Entity Badges
expected: Type at least 2 characters into the search bar. After a brief delay (~300ms), a dropdown should appear with matching results. Each result should show a colored badge indicating its type: purple for MBL, blue for HBL, gray for Container, green for PO.
result: pass

### 6. Search Keyboard Navigation
expected: Press Cmd+K (or Ctrl+K) to focus the search bar. With results showing, use arrow keys to navigate results, Enter to select, and Esc to close the dropdown.
result: pass

### 7. Search Result Navigation
expected: Click a search result (or press Enter on a highlighted result). The browser should navigate to the corresponding detail page for that entity type (e.g., MBL detail page for an MBL result).
result: pass

## Summary

total: 7
passed: 6
issues: 1
pending: 0
skipped: 0

## Gaps

- truth: "MBL # column displays correctly with purple links when shipments have linked MBLs"
  status: resolved
  reason: "User reported: Shipments page crashes with 400 error when any shipment has a linked MBL. Supabase FK JOIN syntax triggers RLS evaluation error (type app_permissions does not exist at PostgREST layer)."
  severity: blocker
  test: 1
  root_cause: "Supabase JS foreign key JOIN syntax master_bill:master_bills!master_bill_id(mbl_number) forces PostgREST to evaluate RLS policies on master_bills table during the JOIN. The RLS policies reference app_permissions enum type which PostgREST cannot resolve, causing a 400 error."
  artifacts:
    - path: "apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts"
      issue: "Uses FK JOIN syntax that triggers RLS evaluation error on master_bills"
  missing:
    - "Replace FK JOIN with separate batch query to master_bills after main shipments fetch, merge mbl_number by master_bill_id in JS"
  debug_session: ""
