---
status: diagnosed
phase: 09-mbl-detail-page
source: [09-01-SUMMARY.md]
started: 2026-03-08T16:00:00Z
updated: 2026-03-08T16:10:00Z
---

## Current Test
<!-- OVERWRITE each test - shows where we are -->

[testing complete]

## Tests

### 1. Navigate to MBL Detail Page
expected: From the shipment list, click an MBL number link. The browser navigates to /home/[account]/shipments/mbl/[mblId] and loads the MBL detail page without errors.
result: issue
reported: "MBL detail page breadcrumb — currently shows internal UUID (e.g. A0000000-0000-0000-0000-000000000001) instead of the MBL number string. The breadcrumb should display MAEU2602SHA001, not the row UUID."
severity: major

### 2. MBL Header Card
expected: Dark header card (dark background) displays MBL number, carrier name, vessel/voyage, route (origin-destination), status pill, and count badges for HBLs (blue), containers (orange), and POs (green).
result: pass

### 3. Vessel Milestone Stepper
expected: Vertical stepper shows 4 milestones: ETD, ATD, ETA, ATA. Completed milestones show a green check icon. Pending milestones show an empty/gray state. Dates are displayed next to each milestone.
result: pass

### 4. HBL Table with At-Risk Indicators
expected: HBLs section shows a table of linked House Bills. Each row shows HBL number, status pill, container count, and PO references. At-risk HBLs have a red-tinted background. Clicking an HBL row navigates to its detail page.
result: pass

### 5. Containers Table
expected: Containers section shows a table with columns: container number, type, HBL reference, gate-in date, loading date, and seal number. Data populates from the MBL's linked containers.
result: pass

## Summary

total: 5
passed: 4
issues: 1
pending: 0
skipped: 0

## Gaps

- truth: "Breadcrumb displays MBL number string (e.g. MAEU2602SHA001) on MBL detail page"
  status: failed
  reason: "User reported: MBL detail page breadcrumb — currently shows internal UUID (e.g. A0000000-0000-0000-0000-000000000001) instead of the MBL number string. The breadcrumb should display MAEU2602SHA001, not the row UUID."
  severity: major
  test: 1
  root_cause: "AppBreadcrumbs reads URL segments directly. The [mblId] param is a UUID which gets displayed as-is. The values prop is not passed to override the display text with mbl.mbl_number."
  artifacts:
    - path: "apps/web/app/home/[account]/shipments/mbl/[mblId]/page.tsx"
      issue: "AppBreadcrumbs called without values prop to map UUID to MBL number"
  missing:
    - "Pass values={{ [mblId]: mbl.mbl_number }} to AppBreadcrumbs"
  debug_session: ""
