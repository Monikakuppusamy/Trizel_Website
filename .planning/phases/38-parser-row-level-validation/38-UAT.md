---
status: partial
phase: 38-parser-row-level-validation
source:
  - 38-01-shared-date-parser-SUMMARY.md
  - 38-02-rate-card-refactor-SUMMARY.md
  - 38-03-validate-row-SUMMARY.md
started: 2026-04-24T00:00:00Z
updated: 2026-04-24T00:02:00Z
---

## Current Test

[testing complete]

## Tests

### 1. Rate-card upload date parsing (regression)
expected: |
  Upload an existing rate-card file that worked before Phase 38. All date
  columns parse identically (valid_from, valid_to, lane dates). No new
  validation errors on previously-working templates.
result: skipped
reason: deferred by user — will test later

### 2. validateRow unit-test coverage
expected: |
  46-test vitest suite at apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.validate.test.ts
  passes (46/46). Covers SC #1 exports, SC #2 missing required, SC #3 date
  parser (all 10 variants + 32/13/2026 structured error), SC #4 numeric
  coercion (qty + unit_price), SC #5 currency ISO-4217, SC #6 fully valid row,
  plus D-04 DD-Mon year imputation and D-10 optional-field type error. This
  test is the primary acceptance surface for Phase 38 — validateRow is not
  wired into any user flow yet (Phase 41 does that).
result: pass

## Summary

total: 2
passed: 1
issues: 0
pending: 0
skipped: 1

## Gaps

[none yet]
