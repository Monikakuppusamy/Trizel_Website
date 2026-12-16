---
status: skipped
phase: 37-parser-extract-raw-rows
source: [.planning/phases/37-parser-extract-raw-rows/37-01-SUMMARY.md]
started: 2026-04-24T16:05:00Z
updated: 2026-04-24T16:05:00Z
skipped_reason: no-user-surface
deferred_to: phase-40-review-grid-ui
---

## Current Test

[skipped — no user-facing surface to test]

## Tests

[No tests generated. Phase 37 is a pure, server-only library function
(`extractPoRows(buffer: Buffer): RawRow[]`) with no UI, no route, no API
endpoint. User observability lands in Phase 40 (Review Grid UI) when the
dropzone is wired to `parsePoUpload()` and the parsed output is rendered.]

## Summary

total: 0
passed: 0
issues: 0
pending: 0
skipped: 0
blocked: 0

## Gaps

[none — contract verified by 8 unit tests (all passing) and code review
(0 critical, 0 warning, 3 info-only). See 37-VERIFICATION.md (status: passed,
11/11 must-haves) and 37-REVIEW.md for evidence.]

## Notes

User-observable UAT for the multi-PO upload flow is scheduled for Phase 40,
which exercises the full parse pipeline end-to-end:
  1. Drop a filled template into the upload zone.
  2. `parsePoUpload()` invokes Phase 37 extractor → Phase 38 validator →
     Phase 39 grouper.
  3. Preview grid shows grouped POs, summary header ("X POs found,
     Y line items"), inline validation errors, and the "Confirm Upload"
     button (disabled when errors exist).

Phase 37's contract (row extraction authenticity, lenient-blank filtering,
1-indexed rowNumber in error messages) surfaces in Phase 40's error rows —
that is the natural UAT moment. Verifying this phase in isolation would
require handing the user a scratch Node script to exercise the function,
which duplicates the existing unit-test suite without adding signal.
