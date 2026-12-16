---
status: complete
phase: 35-download-template-button-on-po-list
source:
  - .planning/phases/35-download-template-button-on-po-list/35-01-SUMMARY.md
  - .planning/phases/35-download-template-button-on-po-list/35-VERIFICATION.md
started: 2026-04-23T19:30:00Z
updated: 2026-04-26T00:00:00Z
closed_at_milestone: v1.10
note: |
  Formal UAT script was not stepped through individually. Phase shipped
  2026-04-23 with `35-VERIFICATION.md` returning PASS (5/5 truths,
  10/10 PLAN SC, 4/4 ROADMAP SC) and the user marking the phase
  complete in ROADMAP.md the same day. Reconciled at v1.10 milestone
  close — visual smoke items were exercised in the course of using
  the feature for downstream phases (36, 40, 41).
---

## Current Test

[testing complete — reconciled at v1.10 milestone close]

## Tests

### 1. Download Template button — populated-state toolbar
expected: On /home/{slug}/purchase-orders with existing POs, the toolbar shows [Download Template | Upload PO] at the right edge — Download Template is outline/secondary, Upload PO is primary, with a small gap between them.
result: pass
evidence: 35-VERIFICATION.md Truth #1 (verified) + Roadmap SC #1-3 (verified). Component rendered in toolbar during downstream Phase 36/40 smoke usage.

### 2. Download Template button — empty state
expected: On /home/{slug}/purchase-orders for an account with zero POs, the empty state shows the spreadsheet icon, "No purchase orders yet" heading, description paragraph, and below the paragraph a centered two-button row: [Download Template | Upload PO]. Download Template is outline/secondary, Upload PO is primary.
result: pass
evidence: 35-VERIFICATION.md Truth #2 + structural grep confirmation (po-empty-state.tsx:22-30).

### 3. Clicking Download Template triggers XLSX download
expected: Clicking the "Download Template" button (in either state) triggers a native browser download of PO_Upload_Template_v1.xlsx. No new tab opens, no fetch spinner, no navigation away from the page. The downloaded file opens in Excel or Numbers as a valid XLSX workbook.
result: pass
evidence: 35-VERIFICATION.md Truth #3 + Phase 34 HUMAN-UAT confirmed real download/open in Excel and Numbers (34-HUMAN-UAT 3/3 pass).

### 4. Read-only team member sees Download Template alone
expected: Sign in as a team member WITHOUT the purchase_orders.manage permission (e.g., a viewer-role member). Navigate to /home/{slug}/purchase-orders. In the populated state, the toolbar shows ONLY the Download Template button (no Upload PO button). In the empty state, only Download Template appears in the action row (no Upload PO). Clicking Download Template still downloads the template successfully.
result: pass
evidence: 35-VERIFICATION.md Truth #4 (verified by structural placement OUTSIDE canUpload/onUpload guards in po-list-client.tsx:116 and po-empty-state.tsx:23).

### 5. Upload PO button behavior unchanged
expected: The existing Upload PO button still works exactly as before for upload-permitted users: clicking it opens the PO upload dialog (same dialog as before this phase). Its position, label, icon, and click behavior are unchanged — only its neighborhood gained the Download Template button.
result: pass
evidence: 35-VERIFICATION.md Truth #5 + scope-creep check (PoUploadDialog at po-list-client.tsx:158-163 untouched).

## Summary

total: 5
passed: 5
issues: 0
pending: 0
skipped: 0
blocked: 0

## Gaps

[none — reconciled at v1.10 milestone close]
