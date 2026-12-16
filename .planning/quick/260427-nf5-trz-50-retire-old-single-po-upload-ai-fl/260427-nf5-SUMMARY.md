---
id: 260427-nf5
title: TRZ-50 — Retire old single-PO AI extraction upload flow
status: complete
mode: quick
completed: 2026-04-27
commits: [cc0dce63, 1edb14c9, e1062da8]
---

## Summary

Retired the OLD single-PO AI-extraction upload flow (shipped before v1.10 TRZ-13) now that the NEW multi-PO deterministic Excel upload flow is live. Three focused commits removed all OLD-flow-specific code, trimmed shared files to keeper-only exports, and rewired both Upload PO CTAs to navigate to the new upload route.

## Task Results

### T1 — Delete OLD files (commit `cc0dce63`)

6 files deleted (1,922 lines removed):

| File | Role |
|------|------|
| `_components/po-upload-dialog.tsx` | Single-PO upload entry dialog (file drop, draft creation) |
| `_components/po-review-client.tsx` | OLD review screen — called `savePurchaseOrder` |
| `_components/po-review-header-form.tsx` | Header form for OLD review page |
| `_components/po-review-line-items-table.tsx` | Line-items editor for OLD review page |
| `[id]/review/page.tsx` | OLD review route — only mount of `PoReviewClient` |
| `_lib/server/po-parser.ts` | AI/heuristic Excel parser (635 lines) |

The `[id]/review/` directory was also removed (empty after `page.tsx` deletion).

### T2 — Trim po-actions.ts and po-schemas.ts (commit `1edb14c9`)

**`po-actions.ts`** — removed 3 OLD exports + supporting dead code (268 lines net removed):
- `createDraftPurchaseOrder` — inserted `status='draft'` records (the sole draft-creation path)
- `extractPurchaseOrder` — downloaded file from `po-documents` bucket, called `parsePoExcelFile`
- `savePurchaseOrder` — flipped draft→active, replaced line items
- Also removed: `parsePoExcelFile` import from `./po-parser`, `UploadPoSchema` local constant, `ExtractPurchaseOrderSchema` + `SavePurchaseOrderSchema` imports, `import { z } from 'zod'` (unused after deletions)

**5 keeper exports retained** (unchanged): `searchPurchaseOrdersAction`, `linkShipmentToPo`, `unlinkShipmentFromPo`, `searchShipmentsForLinkAction`, `updatePoStatusAction`

**`po-schemas.ts`** — removed 10 OLD-flow types/schemas:
- `UploadPurchaseOrderSchema` (dead — no consumers)
- `FieldConfidence`, `ConfidenceMap` (extraction confidence types)
- `ExtractedPoHeaderSchema`, `ExtractedPoHeader`
- `ExtractedLineItemSchema`, `ExtractedLineItem`
- `ExtractionResultSchema`, `ExtractionResult`
- `ExtractPurchaseOrderSchema`, `SavePurchaseOrderSchema`

**Kept intact**: `PurchaseOrderListItem`, `PoSearchResult`, `LinkedShipment`, `SearchPurchaseOrdersSchema`, `LinkShipmentToPoSchema`, `UnlinkShipmentFromPoSchema`, `SearchShipmentsForLinkSchema`, `VALID_STATUS_TRANSITIONS` (including `draft: ['active']` row), `UpdatePoStatusSchema`, `PoAuditLogEntry`

### T3 — Rewire CTAs (commit `e1062da8`)

**`_components/po-list-client.tsx`** changes:
- Removed `PoUploadDialog` import from `./po-upload-dialog`
- Removed `uploadOpen` state variable and `setUploadOpen` call
- Added `import Link from 'next/link'`
- Upload PO button: `<Button onClick={() => setUploadOpen(true)}>` → `<Button asChild><Link href={/home/${accountSlug}/purchase-orders/upload}>` with `data-test="upload-po-btn"` preserved
- Empty state call: `<PoEmptyState accountSlug={accountSlug} onUpload={...} />` → `<PoEmptyState accountSlug={accountSlug} canUpload={canUpload} />`
- Removed `<PoUploadDialog open={uploadOpen} ... />` mount block entirely
- `accountId` prop kept in interface (callers still pass it) but marked `_accountId` in destructure (no longer needed after dialog removal)

**`_components/po-empty-state.tsx`** changes:
- Props interface: replaced `onUpload?: () => void` with `canUpload: boolean`
- Added `import Link from 'next/link'`
- Upload PO button: `<Button onClick={onUpload}>` → `<Button asChild><Link href={/home/${accountSlug}/purchase-orders/upload}>`  with `data-test="empty-state-upload-btn"` preserved
- Copy: `"Upload an Excel PO file to get started. Each file creates one Draft PO record."` → `"Upload an Excel file using the PO Upload Template to get started."`

Both CTAs now href to: `/home/${accountSlug}/purchase-orders/upload`

## Draft Status Disposition

After T2, **no UI/server-action code path INSERTs `status='draft'`** into the `purchase_orders` table. The only path that did so was `createDraftPurchaseOrder` in `po-actions.ts:41` — now deleted.

What REMAINS (intentionally):
- `'draft'` value in the `status` TypeScript union in `po-schemas.ts` (type annotation, not an INSERT)
- `draft` key in `VALID_STATUS_TRANSITIONS` with value `['active']` — historical draft POs (if any exist) remain transitionable to `active` via `updatePoStatusAction`
- `'draft'` status badge rendering in `po-status-badge.tsx`
- `'draft'` stats card in `po-stats-cards.tsx`
- `list.stats.draft` / `list.stats.draftDescription` i18n keys — still rendered for any historical drafts

## Task 4 Audit Results

All 6 verification checks PASS. No T4 commit was made.

| Check | Query | Result |
|-------|-------|--------|
| 1. Typecheck | `pnpm --filter web typecheck` | PASS — zero NEW errors in `purchase-orders/` or `shipments/po-autocomplete-combobox.tsx`. Pre-existing errors only in `charge-templates/`, `rate-cards/`, `app/approve/` (explicitly excluded per scope). |
| 2. Orphan imports | `grep -rn "from .*po-parser\|from .*po-upload-dialog\|from .*po-review-client\|from .*po-review-header-form\|from .*po-review-line-items-table" apps/web/` | PASS — no matches |
| 3. Dead i18n copy | `grep -rn "Each file creates one Draft\|Drop your Excel file here, or click to browse" apps/web/` | PASS — no matches |
| 4. Orphan /review route | `grep -rn "/purchase-orders/.*/review" apps/web/` | PASS — no matches |
| 5. status='draft' INSERT | `grep -rn "status:.*'draft'" apps/web/app/home/[account]/purchase-orders/` | PASS — only type union in `po-schemas.ts:13` (annotation, not INSERT). Matches in `invoices/`, `rate-cards/`, `partners/` are unrelated modules operating on different tables. |
| 6. po-documents in app code | `grep -rn "po-documents" apps/web/app/` | PASS — no matches (both previous references were in deleted files) |

## Final Typecheck Disposition

Zero NEW errors in PO files. The typecheck exits with status 2 due to 10 pre-existing errors across `charge-templates/` (4 errors), `rate-cards/` (5 errors), and `app/approve/` (1 error) — all explicitly excluded from scope per plan constraints. No regression introduced.
