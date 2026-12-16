---
status: partial
phase: 24-data-model-storage
source: [24-VERIFICATION.md]
started: 2026-03-28T19:30:00.000Z
updated: 2026-03-28T19:30:00.000Z
---

## Current Test

[awaiting human testing]

## Tests

### 1. Upload PO Excel file and verify Draft record creation
expected: Upload a .xlsx file via the upload dialog, confirm a Draft PO record appears in the table with correct PO number (derived from filename) and Draft status badge
result: [pending]

### 2. File validation rejects non-Excel files
expected: Attempt to upload a .pdf file, confirm error message "Only .xlsx and .xls files are accepted." appears in the dialog
result: [pending]

### 3. Sidebar navigation and PO list page routing
expected: "Purchase Orders" appears in the team sidebar between Rate Cards and Shipments, clicking it navigates to /home/[account]/purchase-orders with correct page title and empty state or table
result: [pending]

## Summary

total: 3
passed: 0
issues: 0
pending: 3
skipped: 0
blocked: 0

## Gaps
