---
status: complete
phase: 36-upload-page-route-empty-dropzone
source:
  - 36-01-SUMMARY.md
started: 2026-04-24T02:09:08Z
updated: 2026-04-25T00:00:00Z
---

## Current Test

[testing complete]

## Tests

### 1. Authorized user can access upload page
expected: Signed in as a team account member with `purchase_orders.manage`, navigating to `/home/{slug}/purchase-orders/upload` loads the page (no redirect, no 403) with header "Upload Purchase Orders".
result: pass

### 2. Empty-state dropzone UI
expected: Page body shows a centered dashed-border dropzone with a spreadsheet icon, a visible "Browse" button (outline style), and helper text "Accepts .xlsx files using the PO Upload Template" (or equivalent hardcoded copy).
result: pass

### 3. Unauthorized user is silently redirected
expected: Signed in as a user WITHOUT `purchase_orders.manage` on that team (e.g., a `member` role when the project's default members role lacks that permission), visiting `/home/{slug}/purchase-orders/upload` lands on `/home/{slug}/purchase-orders` instead — no toast, no 403 page, no flash of the upload page.
result: skipped
reason: "Deferred by user during UAT — no second-account/test-user provisioned to exercise the unauthorized path. Logged in deferred-items.md for later coverage (e.g., as part of an e2e/RBAC test pass)."

### 4. Valid .xlsx file is accepted
expected: Dragging-and-dropping (or browsing via the Browse button) a `.xlsx` file — e.g., the PO Upload Template itself — produces a DevTools console line beginning `PO upload file accepted:` followed by the file name. The page stays in the empty state; no toast, no navigation, no spinner.
result: pass

### 5. Wrong-file-type toast with Download Template action
expected: Dragging-and-dropping (or browsing) a non-xlsx file (`.pdf`, `.csv`, `.docx`, etc.) triggers a destructive (red/error-styled) toast reading "Please upload a .xlsx file using the PO Upload Template". The toast has a "Download Template" action button. The page stays in the empty state.
result: pass

### 6. Oversize-file toast (>10 MB)
expected: Dropping or browsing a file larger than 10 MB (`.xlsx` or otherwise) triggers a destructive toast reading "File exceeds 10MB limit. Please reduce file size." The page stays in the empty state.
result: pass

### 7. Multi-file drop toast
expected: Dropping two or more files at once onto the dropzone triggers a destructive toast reading "Please upload one PO file at a time". None of the files are processed (no console.log accept line).
result: pass

### 8. Download Template action navigates to the template route
expected: After triggering the wrong-file-type toast in Test 5, clicking the toast's "Download Template" button navigates to `/home/{slug}/purchase-orders/download-template` and either downloads the template file or triggers its download via the Phase 34 server action.
result: pass

## Summary

total: 8
passed: 7
issues: 0
pending: 0
skipped: 1
blocked: 0

## Gaps

[none yet]
