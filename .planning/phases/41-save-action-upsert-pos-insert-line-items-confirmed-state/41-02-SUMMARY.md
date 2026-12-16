---
phase: 41-save-action-upsert-pos-insert-line-items-confirmed-state
plan: "02"
subsystem: i18n
tags: [i18n, purchase-orders, confirmed-state, toast]
dependency_graph:
  requires: []
  provides:
    - "upload.confirmed.* i18n keys (consumed by Plan 04 confirmed-state JSX)"
    - "upload.errors.invalidInput toast key (consumed by Plan 03 toast mapping)"
    - "upload.actions.importing toast key (consumed by Plan 03 toast mapping)"
  affects:
    - apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx
tech_stack:
  added: []
  patterns:
    - "i18next _one/_other pluralization for errorsHeader mirrors blockedHelper pattern"
key_files:
  modified:
    - apps/web/public/locales/en/purchase-orders.json
decisions:
  - "errorsHeader uses _one/_other suffix (not a single key) to mirror existing blockedHelper_one/_other convention at lines 36-37"
  - "counts key uses three interpolation slots without pluralization — singular/plural sentence reads naturally for all counts"
  - "invalidInput toast copy deliberately avoids per-field disclosure (D-12 non-enumeration posture)"
metrics:
  duration: "~5 minutes"
  completed: "2026-04-26"
  tasks_completed: 1
  tasks_total: 1
  files_modified: 1
---

# Phase 41 Plan 02: i18n Keys for Confirmed-State Surface Summary

Added 7 new i18n keys to `purchase-orders.json` for the Phase 41 confirmed-state panel and toast strings: 5 `upload.confirmed.*` keys for the "Upload Complete" UI surface and 2 toast keys (`upload.errors.invalidInput`, `upload.actions.importing`).

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Add confirmed-state + toast i18n keys | 079d9075 | apps/web/public/locales/en/purchase-orders.json |

## Keys Added

| Key | Value |
|-----|-------|
| `upload.confirmed.title` | "Upload Complete" |
| `upload.confirmed.counts` | "{{created}} created, {{updated}} updated, {{errors}} errors" |
| `upload.confirmed.viewButton` | "View Purchase Orders" |
| `upload.confirmed.errorsHeader_one` | "{{count}} PO failed to save:" |
| `upload.confirmed.errorsHeader_other` | "{{count}} POs failed to save:" |
| `upload.errors.invalidInput` | "Upload payload was rejected — please try again" |
| `upload.actions.importing` | "Importing…" |

## Deviations from Plan

None - plan executed exactly as written.

## Threat Flags

None - pure static JSON locale file with no network surface.

## Self-Check: PASSED

- File exists: `apps/web/public/locales/en/purchase-orders.json` - FOUND
- Commit `079d9075` exists - FOUND
- All 7 keys verified via automated node assertion (exits 0)
- Pre-existing keys verified intact (forbidden, confirmUpload, blockedHelper_one, previewTable.subRow)
