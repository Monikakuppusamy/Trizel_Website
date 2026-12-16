---
id: 260427-oew
title: "TRZ-56/57/58/59 — currency code on totals, filename on detail, preview pagination, sticky action bar"
status: complete
mode: quick
completed: 2026-04-27
branch: feat/trz13-multi-po-upload
commits:
  - 4bd352a9  # T1 — TRZ-56 currency
  - 9458f9cd  # T2 — TRZ-57 raw_file_name (RPC + plumbing + tests)
  - 5a1128fc  # T3 — TRZ-58 pinned errors + pagination
  - 2a136a66  # T4 — TRZ-59 sticky action bar
tags:
  - bugfix
  - purchase-orders
  - multi-po-upload
  - i18n
  - rpc
---

# TRZ-56 / 57 / 58 / 59 — four UI bugs on the multi-PO upload feature

Four atomic commits on `feat/trz13-multi-po-upload` covering the bug batch sent in by Nagi on 2026-04-27.

## Bug dispositions

| # | Bug | Disposition | Commit |
|---|-----|-------------|--------|
| TRZ-56 | Line item totals missing currency code | Plumbed `purchase_orders.currency` through `getPurchaseOrderForReview` → `PoDetailClient` → `PoLineItemsSection`; render `${currency} ${formatted}` | `4bd352a9` |
| TRZ-57 | "File" field shows `—` on PO detail page | RPC patched to write `raw_file_name` on INSERT and UPDATE (Option B — latest upload wins); client/action plumbing added | `9458f9cd` |
| TRZ-58 | Preview table needs pagination + errors pinned | Errored POs now render in a non-paginated section pinned at top; ready POs paginate at 25/page | `5a1128fc` |
| TRZ-59 | Action bar must be sticky at viewport bottom | Sticky `bottom-0 z-10 -mx-4 ... bg-background/95 backdrop-blur` on the Cancel/Confirm wrapper | `2a136a66` |

## TRZ-56 — currency

`currency` exists on `purchase_orders` (added by migration `20260421090900_trz13_po_upload_schema.sql`). The detail loader did not previously SELECT it. Fix folded the SELECT addition + prop drilling + formatter change into one commit. Used inline string concatenation rather than `Intl.NumberFormat({style:'currency'})` because the upload pipeline accepts free-form currency tokens (per D-12) which would throw `RangeError` under Intl currency style.

Files:
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-queries.ts` — `currency` added to `PoForReview` and SELECT list
- `apps/web/app/home/[account]/purchase-orders/_components/po-detail-client.tsx` — pass `currency` to `PoLineItemsSection`
- `apps/web/app/home/[account]/purchase-orders/_components/po-line-items-section.tsx` — new `currency` prop, `formatCurrency`/`formatTotal` helpers, prefix all 4 numeric cells

## TRZ-57 — raw_file_name persistence

**Root cause:** column `purchase_orders.raw_file_name varchar(500)` already existed (`schemas/70-purchase-orders-core.sql:43`) but the RPC `confirm_po_upload_one` intentionally held it NULL on both INSERT and UPDATE per TRZ-13 D-09 (and reaffirmed in TRZ-48 fix migration). No existing code path wrote the column.

**Fix:** Option B (latest upload wins). Migration `20260427230150_add_raw_file_name_to_po_upload_rpc.sql` patches the RPC to write `raw_file_name` from `p_po->>'raw_file_name'` on INSERT and overwrite on UPDATE. Schema mirror at `schemas/76-purchase-orders-bulk-upload-rpc.sql` updated to match. TS plumbing extends `confirmPoUploadAction` with `rawFileName` field, threads through `confirmPoUpload` (5th positional arg), and injects into `p_po` jsonb. Client captures `currentFile?.name` at confirm time. Test suite `po-upload-actions.confirm.test.ts` updated to pass the new arg in 14 call sites and assert `raw_file_name` in the captured RPC payload.

**Manual checkpoints (per project memory — supabase commands always run by user):**
1. `pnpm --filter web supabase migration new add_raw_file_name_to_po_upload_rpc` ✓
2. `pnpm --filter web supabase db push` ✓
3. `pnpm supabase:web:typegen` ✓ (no diff — RPC signature is opaque jsonb)

## TRZ-58 — pinned errors + pagination

`po-preview-table.tsx` restructured. Partition `pos` into `errored` and `ready` arrays (preserving original file order within each). Render errored first as a non-paginated section with a count header. Render ready below; when `errored.length > 0` show a "Ready ({{count}})" section header above the rows. Page size constant `PAGE_SIZE = 25`. Pagination controls (Prev / Page X of Y / Next) render only when `ready.length > PAGE_SIZE`. The orphan PO (`__no_po__`) always carries errors per Phase 39 D-14 so it lands in the errored section automatically. Chevron toggle, expand/collapse, sub-row rendering all preserved verbatim. Added 4 new i18n keys under `previewTable`.

## TRZ-59 — sticky action bar

Single CSS change. Wrapped the existing Cancel + Confirm flex container at `po-upload-page.tsx:333` with:

```tsx
className="sticky bottom-0 z-10 -mx-4 flex justify-end gap-3 border-t
           bg-background/95 px-4 py-3 backdrop-blur
           supports-[backdrop-filter]:bg-background/80 lg:-mx-4"
```

The negative horizontal margin neutralizes `PageBody`'s `lg:px-4` padding so the bar spans the full container width. `z-10` sits above table rows. `backdrop-blur` keeps the bar legible when scrolling content behind it. No layout blocker — `PageBody` is `flex flex-col flex-1` with no `overflow-hidden` ancestor.

Helper text (`#po-confirm-helper-text`) remains a sibling outside the sticky container, scrolling with content.

## Verification

- `pnpm --filter web typecheck`: zero new errors in PO files (pre-existing errors in `charge-templates`, `rate-cards`, `app/approve/` predate this work and are unrelated).
- `purchase-orders.json` validates as JSON.
- `po-upload-actions.confirm.test.ts` updated for the new `rawFileName` arg; RPC argument shape assertion includes `raw_file_name: 'lovisa-test.xlsx'`.
- Manual verification of the 4 fixes recommended in dev server before pushing.
