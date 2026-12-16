---
phase: 36-upload-page-route-empty-dropzone
plan: 01
subsystem: ui
tags:
  - nextjs
  - react
  - supabase-rls
  - dropzone
  - purchase-orders
  - shadcn
  - sonner

requires:
  - phase: 34-template-download-server-action-route
    provides: /home/[account]/purchase-orders/download-template route (consumed by wrong-file-type toast action)
  - phase: 35-download-template-button-on-po-list
    provides: Established that the Download Template CTA lives on the PO list; this phase deliberately does NOT duplicate it on /upload

provides:
  - "Permission-gated /home/[account]/purchase-orders/upload server route (purchase_orders.manage)"
  - "3-state client container (empty | preview | confirmed) with empty branch fully implemented"
  - "Empty-state dashed dropzone with .xlsx-only validation, three destructive toasts, and console.log accept path"
  - "Scaffold contract for Phase 40 (preview) and Phase 41 (confirmed) to fill branches without restructuring"

affects:
  - 40-review-grid-ui (fills preview branch of flowState)
  - 41-save-action-confirmed-state (fills confirmed branch of flowState)
  - 37-parser-extract (will wire into handleFiles accept path, replacing console.log)

tech-stack:
  added: []
  patterns:
    - "Permission-gated route via has_permission RPC + silent redirect on false"
    - "3-state useState union (empty | preview | confirmed) with early-return branch pattern"
    - "Native HTML5 drag-and-drop + hidden file input + clickable dropzone (no react-dropzone)"
    - "Sonner toast.error with action prop for guided recovery (Download Template)"
    - "fileInputRef.current.value reset on every validation outcome (accept + all rejects)"

key-files:
  created:
    - apps/web/app/home/[account]/purchase-orders/upload/page.tsx
    - apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx
  modified: []

key-decisions:
  - "D-01 permission gate is purchase_orders.manage (write-action surface; tighter than membership)"
  - "D-02 unauthorized path is silent redirect to /home/[account]/purchase-orders (no toast, no 403)"
  - "D-08 tightened file validation to .xlsx only (dropped .xls legacy per parser plan)"
  - "D-12 all three state branches exist in Phase 36; preview and confirmed return null for Phase 40/41 hand-off"
  - "D-14 accepted file path is console.log only (no premature 'File received' toast that misleads users)"
  - "D-17 hardcoded strings (no <Trans>) for parity with sibling PO components"

patterns-established:
  - "Parser-uncoupled upload scaffold: route + dropzone ships independently of parser implementation"
  - "Visible Browse button inside clickable dropzone (dual-affordance for discoverability)"
  - "Three destructive toasts cover wrong-type, oversize, multi-file drops with distinct, non-overlapping copy"

requirements-completed:
  - UPLD-01
  - UPLD-06

duration: ~12min
completed: 2026-04-23
---

# Phase 36 Plan 01: Upload Page Route + Empty Dropzone Summary

**Permission-gated PO upload page at `/home/[account]/purchase-orders/upload` with a dashed-border `.xlsx`-only dropzone, three guided destructive toasts, and a 3-state flow scaffold (`empty | preview | confirmed`) so Phases 40/41 can fill the other two branches without restructuring.**

## Performance

- **Duration:** ~12 min
- **Started:** 2026-04-23
- **Completed:** 2026-04-23
- **Tasks:** 2 / 2
- **Files created:** 2
- **Files modified:** 0 (by design — `po-list-client.tsx` and `po-upload-dialog.tsx` left untouched per D-03)

## Accomplishments

- **Server-side route shell** at `purchase-orders/upload/page.tsx` (64 lines): auth via `requireUserInServerComponent`, account lookup by slug, `has_permission('purchase_orders.manage')` RPC gate, silent `redirect(...)` on unauthorized, standard `TeamAccountLayoutPageHeader + PageBody + withI18n` shell.
- **Client container** at `_components/po-upload-page.tsx` (147 lines): declares the full 3-state `flowState` union; empty branch fully implemented with dashed dropzone, `FileSpreadsheet` icon, hidden `<input accept=".xlsx">`, visible `Browse` button (`variant="outline"`), and drag-over feedback. `preview` and `confirmed` branches return `null` as locked hand-off contracts for Phase 40/41.
- **File validation tightened to `.xlsx` only** (D-08) with three non-overlapping destructive toasts: wrong-type (with `Download Template` action linking to Phase 34's route), oversize (10 MiB limit), and multi-file rejection.
- **Accepted-file path is `console.log` only** per D-14 — no premature success feedback that would mislead users into thinking POs were saved.
- **Four locked `data-test` attributes** (D-16) exposed for Plan 02's Playwright e2e coverage: `po-upload-page`, `po-upload-dropzone`, `po-upload-file-input`, `po-upload-browse-btn`.

## Task Commits

Each task was committed atomically on branch `feat/trz13-multi-po-upload`:

1. **Task 1: Server component route shell with auth + `purchase_orders.manage` gate** — `2e6b94a3` (feat)
2. **Task 2: Client 3-state container with empty-state dropzone** — `e934f795` (feat)

_Plan metadata commit (SUMMARY + deferred-items) follows this file write._

## Files Created/Modified

- **Created** `apps/web/app/home/[account]/purchase-orders/upload/page.tsx` (64 lines) — Next.js server component. Runs `has_permission('purchase_orders.manage')`; `redirect()`s unauthorized users to the PO list; renders `<PoUploadPage accountSlug={accountSlug} />` inside `TeamAccountLayoutPageHeader + PageBody`, wrapped in `withI18n`. Exports `generateMetadata` returning `{ title: 'Upload Purchase Orders' }`.
- **Created** `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx` (147 lines) — `'use client'` component. `useState<'empty' | 'preview' | 'confirmed'>('empty')`, `useRef<HTMLInputElement>`, native drag/drop handlers, `handleFiles(FileList)` validator, dashed dropzone JSX with `cn()` drag-over toggle. Imports only: `useRef`, `useState`, `FileSpreadsheet`, `Button`, `cn`, `toast` — NO server action, NO `Card`, NO `react-dropzone`, NO `useTransition`.

**Final import lists (verbatim):**

`upload/page.tsx`:
```ts
import { redirect } from 'next/navigation';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';
import { withI18n } from '~/lib/i18n/with-i18n';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';
import { TeamAccountLayoutPageHeader } from '../../_components/team-account-layout-page-header';
import { PoUploadPage } from '../_components/po-upload-page';
```

`_components/po-upload-page.tsx`:
```ts
import { useRef, useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { Button } from '@kit/ui/button';
import { cn } from '@kit/ui/cn';
import { toast } from '@kit/ui/sonner';
```

## Decisions Honoured

All 17 Phase 36 decisions (`36-CONTEXT.md` §decisions) implemented verbatim:

| Decision | Where |
|----------|-------|
| D-01 `purchase_orders.manage` permission gate | `upload/page.tsx` RPC call |
| D-02 silent redirect on unauthorized | `upload/page.tsx` `if (!canUpload) redirect(...)` |
| D-03 / D-04 no entry-point change, no toast/link | `po-list-client.tsx` and `po-upload-dialog.tsx` left untouched |
| D-05 full-page centered empty state, no inline template shortcut | `po-upload-page.tsx` empty JSX |
| D-06 `TeamAccountLayoutPageHeader + PageBody + withI18n` | `upload/page.tsx` render |
| D-07 dashed-border dropzone with drag-over accent | `po-upload-page.tsx` `cn()` className |
| D-08 `.xlsx` only (dropped `.xls` + `application/vnd.ms-excel`) | `ALLOWED_EXTENSIONS` / `ALLOWED_MIME_TYPES` constants |
| D-09 wrong-type toast with `Download Template` action → Phase 34 route | `po-upload-page.tsx` `toast.error(..., { action })` |
| D-10 oversize toast copy parity with `po-upload-dialog.tsx:55` | `po-upload-page.tsx` `toast.error('File exceeds 10MB limit. Please reduce file size.')` |
| D-11 multi-file rejection (not silent first-file-takes-all) | `po-upload-page.tsx` `files.length > 1` branch FIRST |
| D-12 3-state machine declared with all three branches | `useState<'empty' \| 'preview' \| 'confirmed'>('empty')` + two `return null` stubs |
| D-13 no `parsedPos`/`handleCancel`/`currentFile` state (Phase 40 scope) | grep-guarded — zero occurrences |
| D-14 accepted-file path is `console.log` only | `console.log('PO upload file accepted:', file.name)` + nothing else |
| D-15 `fileInputRef.current.value = ''` on every outcome | 4 reset calls (accept + 3 rejects) |
| D-16 four locked `data-test` attributes | `po-upload-page`, `po-upload-dropzone`, `po-upload-file-input`, `po-upload-browse-btn` |
| D-17 hardcoded strings, no `<Trans>` | grep-guarded — zero `<Trans` occurrences |

UI-SPEC (`36-UI-SPEC.md`) contracts honoured: bare `<div>` dropzone (no `<Card>`), `FileSpreadsheet` icon at `h-10 w-10`, `Browse` button `variant="outline" size="sm"`, dropzone `max-w-2xl mx-auto mt-8`, dashed `border-2`, drag-over `border-primary bg-primary/5`.

## Deviations from Plan

None — plan executed exactly as written. Zero auto-fixes required; the plan's `read_first`/`action`/`acceptance_criteria` blocks were precise enough to execute verbatim.

## Issues Encountered

**Pre-existing typecheck failures in `charge-templates/` files (out of scope):** Running `pnpm typecheck` surfaced 5 errors in `apps/web/app/home/[account]/charge-templates/` (missing `base_charge_code_ids` field, `account_name` type mismatch, `string | null | undefined` not assignable to `string | null`). These are entirely unrelated to Phase 36 and present on the base commit `cf650bcf`. Per the executor SCOPE BOUNDARY rule (only auto-fix issues directly caused by the current plan's changes), these are NOT fixed here. Documented in `.planning/phases/36-upload-page-route-empty-dropzone/deferred-items.md` for future charge-templates maintenance plan.

Targeted typecheck on the two new files (filtered by path) returned zero errors. ESLint on the two new files returned zero warnings.

## User Setup Required

None — no external service configuration required.

## Next Phase Readiness

- **Plan 02 (next in Phase 36 wave):** Playwright e2e spec can target the four locked `data-test` attributes and the five `must_haves` truth statements directly.
- **Phase 40 (Review Grid UI):** Replaces `if (flowState === 'preview') return null` line with the real preview grid, adds `parsedPos: ParsedPo[]` state, adds `handleCancel` → `setFlowState('empty')`. No structural refactor needed; `setFlowState` is already declared.
- **Phase 41 (Save Action + Confirmed State):** Replaces `if (flowState === 'confirmed') return null` line with the real confirmed UI.
- **Phase 37 (Parser Extract):** Replaces the `console.log('PO upload file accepted:', file.name)` line with the real parser call; `handleFiles` scaffold remains.
- **No blockers.** Parser wiring, preview grid, and confirmed state are each independently addable without touching the delivered code structure.

## Self-Check: PASSED

**Created files verified:**
- `apps/web/app/home/[account]/purchase-orders/upload/page.tsx` — FOUND
- `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx` — FOUND

**Commits verified in git log:**
- `2e6b94a3` — FOUND (Task 1)
- `e934f795` — FOUND (Task 2)

**Grep criteria verified:** All 20 positive grep checks for both tasks returned expected counts; all 13 negative grep checks returned zero.

---
*Phase: 36-upload-page-route-empty-dropzone*
*Completed: 2026-04-23*
