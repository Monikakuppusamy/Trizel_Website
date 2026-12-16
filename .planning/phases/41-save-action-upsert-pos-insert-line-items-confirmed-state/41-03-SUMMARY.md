---
phase: 41-save-action-upsert-pos-insert-line-items-confirmed-state
plan: "03"
subsystem: purchase-orders/upload
tags:
  - server-action
  - persistence
  - rpc
  - pure-function
  - discriminated-union
dependency_graph:
  requires:
    - 41-01 (confirm_po_upload_one RPC migration + typegen)
  provides:
    - confirmPoUpload (pure persist function, injectable client)
    - confirmPoUploadAction (enhanceAction wrapper with auth + Zod + permission)
    - ConfirmPoUploadResult (discriminated union type)
  affects:
    - 41-04 (po-upload-page.tsx wires confirmPoUploadAction via these exports)
tech_stack:
  added: []
  patterns:
    - pure-fn / use-server wrapper split (D-15, mirrors Phase 40 D-12)
    - discriminated-union server-action return (D-16)
    - sequential for-of RPC loop (D-06, not Promise.all)
    - has_permission re-check inside enhanceAction wrapper (CR-01)
key_files:
  modified:
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-page-actions.ts
decisions:
  - "No 'use server' on po-upload-actions.ts (Phase 39 D-18 invariant preserved)"
  - "Sequential for-of loop not Promise.all — predictable per-PO error attribution (D-06)"
  - "pos as ParsedPo[] cast safe — Zod inferred type structurally identical to ParsedPo"
  - "revalidatePath literal [account] not slug — Next.js App Router canonical form (D-12)"
metrics:
  duration: "~8 minutes"
  completed: "2026-04-26T15:05:45Z"
  tasks_completed: 2
  tasks_total: 2
  files_modified: 2
---

# Phase 41 Plan 03: Persistence Layer — confirmPoUpload + confirmPoUploadAction Summary

Pure persist function and `'use server'` wrapper implementing the Phase 41 save action: sequential per-PO RPC calls to `confirm_po_upload_one`, tally of created/updated/errors, and a discriminated-union action return matching the Phase 40 pattern.

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Append pure `confirmPoUpload` to po-upload-actions.ts | a21413c0 | po-upload-actions.ts (+118 lines) |
| 2 | Append `confirmPoUploadAction` wrapper to po-upload-page-actions.ts | 041c096b | po-upload-page-actions.ts (+147 lines, -1 line) |

## What Was Built

### Task 1: `confirmPoUpload` (pure function)

Exported from `po-upload-actions.ts` with no `'use server'` directive (Phase 39 D-18 invariant preserved). Takes an injected `SupabaseClient<Database>` for unit-testability without mocking auth boundaries.

Key behaviors:
- **D-17 defensive filter**: `pos.filter(p => p.errors.length === 0 && p.po_number !== '__no_po__')` — independent of client-side gate, enforces SAVE-01 regardless of direct API calls
- **D-06 sequential loop**: `for (const po of errorFreePos)` — one `confirm_po_upload_one` RPC call per PO; per-PO failures caught and pushed to `errors[]` without halting the batch
- **D-04 tally**: `was_insert` flag from RPC return drives `created++` vs `updated++`
- **D-07 error format**: `"<po_number>: <reason>"` string entries
- **D-12 revalidate**: `revalidatePath('/home/[account]/purchase-orders')` literal after loop

New imports added to po-upload-actions.ts:
- `import type { SupabaseClient } from '@supabase/supabase-js'`
- `import { revalidatePath } from 'next/cache'`
- `import type { Database } from '@kit/supabase/database'`

### Task 2: `confirmPoUploadAction` (enhanceAction wrapper)

Exported from `po-upload-page-actions.ts` (file-level `'use server'` already present). Mirrors `parsePoUploadAction` structure exactly.

Key behaviors:
- **D-18 Zod schema**: `ConfirmPoUploadSchema = z.object({ accountId: z.string().uuid(), pos: z.array(parsedPoSchema).min(1) })` — structural validator on `ParsedPo` shape, rejects malformed payloads
- **CR-01 permission re-check**: `has_permission(user.id, accountId, 'purchase_orders.manage')` before calling pure function — returns `{ success: false, error: 'forbidden' }` on denial
- **D-16 discriminated union**: `ConfirmPoUploadResult = { success: true; created; updated; errors[] } | { success: false; error: 'forbidden' | 'invalid_input' }`
- **Structured logging**: ctx includes `poCount`, `created`, `updated`, `errorCount` at completion

## Deviations from Plan

None — plan executed exactly as written.

## Known Stubs

None. Both functions are fully wired: the pure function calls the RPC, the wrapper calls the pure function. Plan 04 (`po-upload-page.tsx`) consumes `confirmPoUploadAction` and `ConfirmPoUploadResult` from the wrapper file.

## Threat Surface Scan

No new network endpoints, auth paths, file access patterns, or schema changes introduced in this plan. The action wrapper's `has_permission` re-check (T-41-09) and Zod structural validation (T-41-10) are implemented as specified in the threat model. No new threat surface beyond what the plan's threat register already covers.

## Self-Check: PASSED

- po-upload-actions.ts: FOUND
- po-upload-page-actions.ts: FOUND
- 41-03-SUMMARY.md: FOUND
- Commit a21413c0 (Task 1): FOUND
- Commit 041c096b (Task 2): FOUND
- No errors in modified files during typecheck (pre-existing errors in unrelated files only)
