---
phase: 41-save-action-upsert-pos-insert-line-items-confirmed-state
plan: "04"
subsystem: purchase-orders/upload
tags: [client-component, server-action, confirmed-state, useTransition, i18n]
dependency_graph:
  requires:
    - 41-02-PLAN.md  # i18n keys upload.confirmed.* and upload.actions.importing
    - 41-03-PLAN.md  # confirmPoUploadAction export from po-upload-page-actions.ts
  provides:
    - Wired Confirm button with handleConfirm + isConfirming transition
    - Confirmed-state JSX: Upload Complete + counts + optional errors Card + View PO button
  affects:
    - apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx
tech_stack:
  added: []
  patterns:
    - second useTransition for single-shot confirm operation (no stale-result guard needed)
    - discriminated-union server action result consumed client-side
    - uploadResult state holding { created, updated, errors } for confirmed-state rendering
    - Link asChild pattern for declarative navigation with revalidatePath guarantee
key_files:
  modified:
    - apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx
decisions:
  - "handleConfirm uses startConfirming (separate from startParsing) — single-shot semantics, no WR-01 stale-guard needed"
  - "Confirm button disabled during isConfirming; label swaps to Loader2 + Importing… via Trans"
  - "On success: setUploadResult then setFlowState('confirmed') — order matters so JSX has data"
  - "On failure: t(messageKey) string to toast.error (not Trans — sonner takes plain strings)"
  - "Confirmed branch checks flowState === 'confirmed' && uploadResult — defensive fallback returns null"
  - "View PO button uses <Link asChild> + Button for declarative navigation; no router.push"
  - "errors[] rendered verbatim as <li> nodes — React text-node rendering prevents XSS (T-41-16)"
metrics:
  duration: "~25 minutes"
  completed: "2026-04-26"
  tasks_completed: 2
  tasks_total: 2
  files_modified: 1
---

# Phase 41 Plan 04: Confirm Button Wiring + Confirmed-State JSX Summary

Wired the Phase-40 preview-state Confirm button to `confirmPoUploadAction`, added a second `useTransition` for the import operation, and filled the `if (flowState === 'confirmed') return null` placeholder with the Phase-41 confirmed-state JSX (Upload Complete + counts + optional errors Card + View PO list button).

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Add Link import + confirmPoUploadAction import + uploadResult state + isConfirming transition | 6843355f | po-upload-page.tsx |
| 2 | Add handleConfirm + Confirm button onClick + Importing state + confirmed-state JSX branch | b9e198fb | po-upload-page.tsx |

## What Was Built

### Task 1
- Added `import Link from 'next/link'` for the View PO navigation button.
- Extended the existing `import { parsePoUploadAction }` to also import `confirmPoUploadAction` from `../_lib/server/po-upload-page-actions`.
- Added `uploadResult` state with shape `{ created: number; updated: number; errors: string[] } | null`.
- Added `const [isConfirming, startConfirming] = useTransition()` as a second transition (separate from the Phase-40 parsing transition).
- Extended `handleCancel` to call `setUploadResult(null)` so confirmed-state data does not bleed into a fresh upload cycle.

### Task 2
- Added `handleConfirm` function: calls `confirmPoUploadAction({ accountId, pos: parsedPos })` inside `startConfirming`. On `success: false` → `toast.error(t(messageKey))` using `upload.errors.forbidden` or `upload.errors.invalidInput` keys; stays in preview. On `success: true` → `setUploadResult(...)` then `setFlowState('confirmed')`.
- Updated the Confirm button: `onClick={handleConfirm}`, disabled predicate extended to `isBlocked || isParsing || isConfirming || parsedPos.length === 0`. When `isConfirming === true`: shows `<Loader2 data-test="po-confirming-spinner" />` + `<Trans i18nKey="purchase-orders:upload.actions.importing" />`.
- Replaced the `if (flowState === 'confirmed') return null` placeholder with the full confirmed-state JSX: `CheckCircle` icon + "Upload Complete" heading + counts line with `data-created`/`data-updated`/`data-errors` attributes + optional destructive-tone errors Card (when `errors.length > 0`) + "View Purchase Orders" `<Link>` button.

## Component State Summary (post-plan)

The component now owns:
- **4 state slots**: `flowState`, `parsedPos`, `currentFile`, `uploadResult`
- **2 transitions**: `isParsing` (parse), `isConfirming` (confirm)
- **3 render branches**: `empty` (dropzone), `preview` (table + action bar), `confirmed` (success surface)

## Deviations from Plan

### Auto-observed: Plan 03 Task 2 already present in worktree base

**Found during:** Pre-task verification
**Issue:** The plan notes "Plan 03 may not be merged yet" and instructs writing the import anyway. On inspection, both `confirmPoUpload` (po-upload-actions.ts) AND `confirmPoUploadAction` (po-upload-page-actions.ts) were already committed in the worktree base from a parallel executor. No stub needed.
**Impact:** Typecheck passes cleanly for purchase-orders files with no workarounds required.

## Known Stubs

None. The confirmed-state JSX is fully wired to `uploadResult` state set by `handleConfirm`. No placeholder text or hardcoded empty values flow to the UI.

## Threat Flags

No new security surface introduced beyond what Plan 04's threat model (T-41-15 through T-41-19) already covers:
- `errors[]` strings rendered via React text nodes (XSS-safe, T-41-16).
- `accountSlug` prop is server-trusted (T-41-17).
- `confirmPoUploadAction` enforces auth + has_permission server-side (T-41-15).

## Self-Check

### Files exist:
- [x] `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx` — modified

### Commits exist:
- [x] `6843355f` — Task 1
- [x] `b9e198fb` — Task 2

### Acceptance criteria verified:
- [x] `import Link from 'next/link'` present
- [x] `confirmPoUploadAction` imported from po-upload-page-actions
- [x] `const [uploadResult, setUploadResult] = useState<{` present
- [x] `const [isConfirming, startConfirming] = useTransition()` present
- [x] `setUploadResult(null)` in handleCancel
- [x] `function handleConfirm` defined
- [x] `onClick={handleConfirm}` on Confirm button
- [x] `data-test="po-confirmed-page"` present
- [x] `data-test="po-confirmed-counts"` present
- [x] `data-test="po-confirmed-errors-card"` present
- [x] `data-test="po-confirmed-error-row"` present
- [x] `data-test="po-confirmed-view-btn"` present
- [x] `data-test="po-confirming-spinner"` present
- [x] `isBlocked || isParsing || isConfirming` in disabled predicate
- [x] All 4 `purchase-orders:upload.confirmed.*` i18n keys used
- [x] `purchase-orders:upload.actions.importing` key used
- [x] `href={\`/home/${accountSlug}/purchase-orders\`}` Link href present
- [x] No purchase-orders typecheck errors

## Self-Check: PASSED
