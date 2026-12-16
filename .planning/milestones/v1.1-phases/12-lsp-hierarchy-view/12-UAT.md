---
status: diagnosed
phase: 12-lsp-hierarchy-view
source: [12-01-SUMMARY.md]
started: 2026-03-08T19:30:00Z
updated: 2026-03-08T19:45:00Z
---

## Current Test

[testing complete]

## Tests

### 1. Hierarchy Toggle Button (LSP Only)
expected: On the shipment dashboard for an LSP account, a "Hierarchy" toggle button is visible. Clicking it navigates to the hierarchy view page. For non-LSP accounts, this button should NOT appear.
result: pass

### 2. MBL-Grouped Card Layout
expected: The hierarchy view page shows shipments organized into MBL cards. Each MBL card displays the MBL number as a header, with HBL rows nested underneath. MBL numbers without linked HBLs still appear. Unlinked HBLs (no MBL association) appear in a separate section.
result: pass

### 3. Milestone Progress Bars
expected: Each HBL row displays a 7-dot horizontal milestone progress bar. Dots are colored: green for past/completed milestones, blue for future milestones, gray for null/unknown milestones.
result: pass

### 4. At-Risk Highlighting
expected: HBLs flagged as at-risk display a red background tint on their row. All completed milestone dots on at-risk HBLs are red instead of green. This makes at-risk shipments visually distinct.
result: issue
reported: "Unlinked Shipments section expands but shows no rows — the 3 unlinked HBLs (LOV-2024-0923 At Risk, LOV-2024-1102, LOV-2024-1205) are not rendering in the expanded section. At-risk red tint cannot be verified. Please fix unlinked shipments rendering and ensure at-risk rows show red background tint."
severity: major

### 5. Clickable MBL/HBL Links
expected: MBL numbers in card headers are clickable and navigate to the MBL detail page. HBL numbers in rows are clickable and navigate to the HBL detail page.
result: pass

### 6. Non-LSP Access Control
expected: Navigating directly to the hierarchy URL on a non-LSP account redirects the user away from the page (e.g., back to shipments list). The page does not render for non-LSP users.
result: pass

## Summary

total: 6
passed: 5
issues: 1
pending: 0
skipped: 0

## Gaps

- truth: "HBLs flagged as at-risk display a red background tint on their row. All completed milestone dots on at-risk HBLs are red instead of green."
  status: failed
  reason: "User reported: Unlinked Shipments section expands but shows no rows — the 3 unlinked HBLs (LOV-2024-0923 At Risk, LOV-2024-1102, LOV-2024-1205) are not rendering in the expanded section. At-risk red tint cannot be verified. Please fix unlinked shipments rendering and ensure at-risk rows show red background tint."
  severity: major
  test: 4
  root_cause: "Silent error swallowing in hierarchy-queries.ts lines 80-86. linkedResult.error and unlinkedResult.error are never checked — null data silently converts to empty array via ?? []"
  artifacts:
    - path: "apps/web/app/home/[account]/shipments/_lib/server/hierarchy-queries.ts"
      issue: "Missing error checks for linkedResult and unlinkedResult queries (lines 80-86)"
  missing:
    - "Add error checks for linkedResult.error and unlinkedResult.error matching the existing mblResult.error pattern"
  debug_session: ".planning/debug/unlinked-hbls-not-rendering.md"
