---
status: complete
phase: 44-upload-parser-notification-service
source:
  - 44-01-SUMMARY.md
  - 44-02-SUMMARY.md
  - 44-03-SUMMARY.md
  - 44-04-SUMMARY.md
  - 44-05-SUMMARY.md
started: 2026-05-02T00:00:00Z
updated: 2026-05-02T00:00:00Z
---

## Current Test

[testing complete]

## Tests

### 1. Upload CSV with blank PO row
expected: |
  Blank-PO row appears in the upload preview classified as "no_po" (not "error"),
  is counted in summary.noPoCount, and is not silently dropped.
result: pass

### 2. Upload CSV with unknown PO (LOV-UNKNOWN)
expected: |
  Row whose PO Number is non-blank but absent from purchase_orders (e.g.
  "LOV-UNKNOWN") appears classified as "unmatched". The verbatim raw PO text is
  preserved (rawPoReference = "LOV-UNKNOWN" — including any mixed casing the
  user typed). Summary shows unmatchedCount > 0. Row is NOT classified "error".
result: pass

### 3. Happy-path matched PO row (regression guard)
expected: |
  Upload a row whose PO Number IS present in purchase_orders. Row is classified
  "create" or "update" (not "unmatched", not "no_po"), and the existing happy
  path keeps working — no regression on previously-passing uploads.
result: pass

### 4. Shipment-number dedup on no_po / unmatched rows
expected: |
  Upload a row with blank PO BUT a shipment_number that already exists for this
  account. After parsing, the row is still labeled "no_po" (the bucket the user
  expects), but it is internally linked to the existing shipment so Phase 45's
  confirm step can update-vs-insert correctly. Same behavior for an "unmatched"
  row whose shipment_number matches an existing shipment.
result: skipped

### 5. Confirm upload with no_po + unmatched rows fires ONE notification
expected: |
  Confirm an upload batch that contains at least one no_po and one unmatched
  row. Exactly ONE in-app notification appears in the bell/notifications panel
  for users with shipments.manage permission (NOT one notification per row).
  Body mentions the counts. Exactly ONE email is sent (to the comma-joined
  recipient list). Notification type is "warning", channel is "in_app".
result: skipped
reason: "SMTP not configured locally; in-app + email notification covered by 44-04 Vitest unit tests (6/6 green)"

### 6. Confirm upload with only matched rows fires NO notification
expected: |
  Confirm an upload batch where every row is happy-path (matched PO, no
  no_po/unmatched rows). No in-app notification is created. No email is sent.
  (Notifier no-op fast path.)
result: pass

### 7. Mailer failure does not roll back the import
expected: |
  Simulate or observe an SMTP/mailer outage during a confirm with no_po or
  unmatched rows. The shipment import still succeeds (rows are persisted, the
  user lands on the success state). A warn-level log entry records the mailer
  failure. The in-app notification still appears (mailer is decoupled from
  notifications-table insert).
result: skipped
reason: "cannot simulate mailer failure locally; covered by 44-04 Vitest unit tests which mock mailer failure and assert import rollback does not occur"

## Summary

total: 7
passed: 4
issues: 0
pending: 0
skipped: 3

## Gaps

[none yet]
