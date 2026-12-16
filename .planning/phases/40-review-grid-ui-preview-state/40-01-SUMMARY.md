---
phase: 40
plan: "01"
subsystem: purchase-orders
tags: [server-action, file-upload, discriminated-union, po-upload]
dependency_graph:
  requires:
    - "39-parser-group-by-po-number (parsePoUpload, ParsedPo)"
    - "36-upload-page-route-empty-dropzone (upload/page.tsx auth gate)"
  provides:
    - "parsePoUploadAction — FormData-accepting server action wrapping parsePoUpload"
    - "ParsePoUploadResult — discriminated-union type for client-side switching"
  affects:
    - "Phase 40 Plan 02 (preview-table component imports ParsePoUploadResult)"
    - "Phase 40 Plan 03 (page wiring calls parsePoUploadAction)"
tech_stack:
  added: []
  patterns:
    - "Discriminated-union server action return (no thrown errors to client)"
    - "FormData → Buffer conversion via Buffer.from(await file.arrayBuffer())"
    - "file instanceof File validation gate (Zod not applicable for FormData)"
key_files:
  created:
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-page-actions.ts
  modified: []
decisions:
  - "Plain async function (not enhanceAction) — this is a thin try/catch over a pure parser, not an authenticated mutation; enhanceAction's auth/schema pipeline adds friction without benefit here"
  - "file instanceof File check as validation — Zod cannot parse FormData containing a File instance; the instanceof guard is the idiomatic alternative"
  - "No revalidatePath — action is read-only; no DB writes occur in this phase"
  - "No defensive auth re-check — upload/page.tsx already gates with has_permission('purchase_orders.manage')"
metrics:
  duration: "1m 39s"
  completed: "2026-04-26T03:13:16Z"
  tasks_completed: 1
  tasks_total: 1
  files_created: 1
  files_modified: 0
requirements:
  - UPLD-02
  - UPLD-07
---

# Phase 40 Plan 01: Server-action wrapper — parsePoUploadAction Summary

New `'use server'` file exporting `parsePoUploadAction(formData: FormData)` that converts FormData → Buffer, calls the frozen Phase 39 `parsePoUpload(buffer)` parser, and maps parser throws to a discriminated-union `ParsePoUploadResult` type the client switches on without try/catch.

## What Was Built

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-page-actions.ts`

**Exports:**
- `ParsePoUploadResult` — discriminated union type:
  - `{ success: true; pos: ParsedPo[] }` — success case (including empty array for zero data rows)
  - `{ success: false; error: 'invalid_xlsx' | 'empty_workbook' }` — failure cases
- `parsePoUploadAction(formData: FormData): Promise<ParsePoUploadResult>` — server action

**Error code mappings (Phase 40 D-12):**
- `'invalid_xlsx'`: `formData.get('file')` was not a `File` instance OR parser threw `'Invalid XLSX file'` (corrupt buffer) OR any other unexpected parser throw. Client toast copy: "This file isn't a valid .xlsx"
- `'empty_workbook'`: parser threw verbatim `'Workbook has no sheets'` (genuinely empty workbook — zero sheets total). Client toast copy: "The file appears empty or corrupted"

**Note on empty-array success:** When the workbook has the Template sheet but zero data rows (rows after row 4), `parsePoUpload` returns `[]` — the action returns `{ success: true, pos: [] }`. This is intentionally NOT the `empty_workbook` error code; it drives Phase 40 D-11's "No POs found" preview branch instead.

## Why Not enhanceAction

The plan's `authorization_note` and the pattern map both confirm: `enhanceAction` is designed for authenticated mutations with Zod-validated JSON payloads. This action:
1. Accepts `FormData` containing a `File` — not serializable to JSON, not Zod-parsable
2. Is read-only (parses, returns; no DB writes)
3. Is already gated by `upload/page.tsx`'s server-side `has_permission('purchase_orders.manage')` check

Adding `enhanceAction` would wrap a `FormData`-accepting function in infrastructure that expects JSON + Zod schema, causing type incompatibility. A plain `async function` with `'use server'` directive is the correct factoring per Phase 39 D-18.

## Authorization Decision

No defensive auth re-check inside the action. `upload/page.tsx` (lines 32-40) already enforces `has_permission('purchase_orders.manage')` server-side and redirects unauthorized users before they can reach the client component that calls this action. Per CLAUDE.md: "Avoid defensive code — use RLS instead."

## Threat Mitigations Applied

| Threat | Status |
|--------|--------|
| T-40-04: Parser internals leaking to client | Mitigated — all throws caught; client only sees `'invalid_xlsx'` or `'empty_workbook'` enum strings, never Error.message or stack |
| T-40-01/T-40-06: Unauthenticated access | Mitigated upstream — upload/page.tsx gate |
| T-40-02: Malicious XLSX | Accepted — library-level concern, no new surface |
| T-40-03: Oversized file | Mitigated upstream — Phase 36 dropzone 10 MiB cap |

## Verification

- TypeScript: `pnpm --filter web typecheck` — new file introduces no errors (pre-existing errors in unrelated charge-templates components are out of scope per deviation rule boundary)
- Lint: `npx eslint app/home/[account]/purchase-orders/_lib/server/po-upload-page-actions.ts` — exits 0, no warnings

## Deviations from Plan

None — plan executed exactly as written.

## Known Stubs

None. This file has no UI rendering; it is a pure server-side transformer.

## Self-Check: PASSED

- File exists at `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-page-actions.ts` — FOUND
- Commit `ac0d2647` exists in git log — FOUND
- File contains `'use server'` on line 1 — CONFIRMED
- File contains `Buffer.from(await file.arrayBuffer())` — CONFIRMED
- File contains `if (!(file instanceof File))` — CONFIRMED
- File contains `if (message === 'Workbook has no sheets')` — CONFIRMED
- File does NOT contain `enhanceAction` — CONFIRMED
- File does NOT contain `getSupabaseServerClient` or `requireUser` — CONFIRMED
- File does NOT contain `revalidatePath` — CONFIRMED
- File does NOT contain `from '@kit/next/actions'` — CONFIRMED
