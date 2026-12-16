---
status: complete
phase: 34-template-download-server-action-route
source: [34-VERIFICATION.md]
started: "2026-04-22T22:46:00Z"
updated: "2026-04-23T00:15:00Z"
---

## Current Test

[testing complete]

## Tests

### 1. Open generated XLSX in Excel + Numbers
expected: File opens cleanly without warnings; Row 1 shows 3 banners (PO HEADER navy/white, LINE ITEM navy/white, CALCULATED grey/bold); Row 2 shows 15 bold headers; rows 3–22 have visually distinct yellow (required), green (optional), grey (Total) fills; typing 10 in L3 and 2.5 in M3 yields 25.00 in O3.
result: pass

### 2. Visual diff against the v1 PO_Upload_Template_v1.xlsx Linear attachment
expected: ARGB fill shades for required (yellow), optional (green), grey (calculated), and navy header match the v1 reference exactly; sheet names match; Instructions text matches v1 wording.
result: pass

### 3. End-to-end auth + download via dev server
expected: Unauthenticated curl to /home/anything/purchase-orders/download-template → 302 to /auth/sign-in. Authenticated user A on /home/tenant-b/... → 403 {error:Forbidden} with warn log. Authenticated user A on /home/does-not-exist/... → 403 (identical body, anti-enumeration). Authenticated member on /home/<own-slug>/... → 200 with the 4 spec headers and downloads PO_Upload_Template_v1.xlsx.
result: pass

### 4. 500-path injection smoke check (optional)
expected: Inject `throw new Error('test')` at the top of generatePoTemplate, reload as valid member, expect 500 {error:'Failed to generate template'} with logger.error stack trace logged but not returned in body.
result: skipped
reason: optional test — user chose not to inject error

## Summary

total: 4
passed: 3
issues: 0
pending: 0
skipped: 1
blocked: 0

## Gaps
