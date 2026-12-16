---
phase: quick
plan: qpr
subsystem: rate-cards
tags: [bug-fix, vendor-account-id, fast-upload]
dependency_graph:
  requires: []
  provides: [correct-vendor-account-id-in-fast-upload]
  affects: [rate_cards table vendor_account_id column]
tech_stack:
  added: []
  patterns: [personal-account-lookup-before-membership-check]
key_files:
  modified:
    - apps/web/app/home/[account]/rate-cards/_lib/server/fast-upload-actions.ts
decisions:
  - Fetch vendorAccount before membership check so both code paths (bypass and vendor user) share the same lookup, matching server-actions.ts pattern
metrics:
  duration: "~5 min"
  completed: "2026-04-09"
  tasks_completed: 1
  files_modified: 1
---

# Phase quick Plan qpr: Fix vendor_account_id in fast-upload membership bypass Summary

**One-liner:** Fixed shipper-member bypass in fast-upload-actions.ts to use the user's personal account ID (vendorAccount.id) instead of the shipper account ID (account.id) for vendor_account_id.

## What Was Done

Task 1 — Fix vendorAccountId in fast-upload membership bypass (commit bb0c9961):

The shipper branch in `fastUploadRateCardsAction` had a bug where the membership bypass path set `vendorAccountId = account.id` (the shipper/Lovisa account) instead of the uploading user's personal account ID (e.g. DSV). This caused rate cards uploaded via the fast-upload path by shipper team members to have the wrong `vendor_account_id`, making them invisible in the rate cards list.

Fix: moved the `vendorAccount` personal-account lookup to before the membership check. Both code paths (bypass and vendor user) now share that single fetch. The bypass path sets `vendorAccountId = vendorAccount.id`. This matches the established pattern in `server-actions.ts` lines 266-340.

## Deviations from Plan

None - plan executed exactly as written.

## Self-Check: PASSED

- File modified: apps/web/app/home/[account]/rate-cards/_lib/server/fast-upload-actions.ts — confirmed
- Commit bb0c9961 exists — confirmed
- No errors in fast-upload-actions.ts from typecheck — confirmed
- LSP/partner paths unchanged — confirmed
