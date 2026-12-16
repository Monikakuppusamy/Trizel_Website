---
status: diagnosed
phase: 03-data-ingestion
source: 03-01-SUMMARY.md, 03-02-SUMMARY.md
started: 2026-02-28T15:00:00Z
updated: 2026-02-28T15:15:00Z
---

## Current Test

[testing complete]

## Tests

### 1. Navigate to Upload Page
expected: Go to /home/{account}/shipments/upload. The page loads with breadcrumbs and an upload area (drag-and-drop zone or file input).
result: pass

### 2. Download Pre-filled Template
expected: Click "Download Template" on the upload page. A CSV file downloads containing headers matching the template columns AND pre-filled rows with current shipment data (not blank).
result: issue
reported: "the template name should be 'trizel-shipment-template'. it should not contain any data to begin with"
severity: major

### 3. Upload CSV and See Preview
expected: Upload a CSV file (drag-and-drop or file picker). The UI transitions from the empty state to a preview table showing parsed rows with per-row diffs highlighting what will change.
result: skipped
reason: User deferred testing

### 4. ETA/ETD Changes Highlighted
expected: If the uploaded CSV contains ETD or ETA date changes, those rows show a purple badge in the preview table distinguishing them from other field changes.
result: skipped
reason: User deferred testing

### 5. Selective Row Import
expected: The preview table shows checkboxes on each row. Uncheck some rows, then confirm — only checked rows are imported.
result: skipped
reason: User deferred testing

### 6. Confirm Import
expected: Click the confirm/import button. A success message appears with a reference number. The imported milestone changes are reflected on the shipment detail page (updated dates, status recalculated).
result: skipped
reason: User deferred testing

### 7. Pencil Edit Icons on Milestone Timeline
expected: On a shipment detail page, the milestone timeline shows pencil/edit icons on each milestone row. Icons are visible for users with edit permissions (LSP: owner/admin/member; Shipper: owner/admin).
result: skipped
reason: User deferred testing

### 8. Milestone Edit Dialog
expected: Click a pencil icon on a milestone. A dialog opens with a calendar date picker for the date, a reason textarea with character count, and a Save button that is disabled until the reason has at least 10 characters.
result: skipped
reason: User deferred testing

### 9. Save Milestone Override
expected: Enter a reason (10+ chars) and pick a new date, then Save. A toast confirms the update. The milestone timeline refreshes with the new date. The audit log tab shows the change with source="manual".
result: skipped
reason: User deferred testing

### 10. Email Placeholder Card
expected: On the shipment list/dashboard page, an email card is visible showing "shipment+{slug}@trizel.ai" (using the org's account slug) with a "Coming Soon" badge.
result: skipped
reason: User deferred testing

### 11. Upload Template Button in List Toolbar
expected: On the shipment list page, an "Upload Template" button appears in the toolbar for both LSP and Shipper account types. Clicking it navigates to /shipments/upload.
result: skipped
reason: User deferred testing

## Summary

total: 11
passed: 1
issues: 1
pending: 0
skipped: 9

## Gaps

- truth: "Template downloads as 'trizel-shipment-template' with blank rows (headers only)"
  status: failed
  reason: "User reported: the template name should be 'trizel-shipment-template'. it should not contain any data to begin with"
  severity: major
  test: 2
  root_cause: "Filename hardcoded as 'shipment-template.csv' in upload-template-page.tsx; downloadTemplateAction calls generateTemplateCSV (pre-filled) instead of generateBlankTemplateCSV"
  artifacts:
    - path: "apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx"
      issue: "Line 117: filename 'shipment-template.csv' should be 'trizel-shipment-template.csv'"
    - path: "apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts"
      issue: "Lines 258-261: conditionally calls generateTemplateCSV when shipments exist; should always call generateBlankTemplateCSV"
  missing:
    - "Change filename to 'trizel-shipment-template.csv' in upload-template-page.tsx"
    - "Always call generateBlankTemplateCSV() in downloadTemplateAction instead of conditional pre-fill logic"
  debug_session: ""
