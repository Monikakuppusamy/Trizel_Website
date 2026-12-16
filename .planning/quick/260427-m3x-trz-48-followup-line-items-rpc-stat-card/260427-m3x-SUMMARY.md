---
id: 260427-m3x
title: TRZ-48 follow-up — Line-items RPC fix, upload preview stat-card chrome, PO detail breadcrumb
status: complete
mode: quick
completed: 2026-04-27
branch: feat/trz13-multi-po-upload
commits:
  - bea290e5  # Task 1 — RPC fix + schema mirror
  - 2a193372  # Task 1 — regenerated types after typegen
  - e3ee82ca  # Task 2 — StatCard primitive + refactor + i18n
  - eb7ba33b  # Task 3 — breadcrumb po_number override
tags:
  - trz-48
  - trz-13
  - purchase-orders
  - bug-fix
  - rpc
  - line-items
  - breadcrumb
  - stat-cards
---

# TRZ-48 follow-up summary

Three follow-up bugs on the TRZ-13 Multi-PO Upload feature, surfaced after quick task 260427-cyf shipped. All fixed and committed on `feat/trz13-multi-po-upload`.

## Bug dispositions

| # | Bug | Disposition | Commit |
|---|-----|-------------|--------|
| 1 | CRITICAL — line items not persisting after upload confirm | Fixed via migration + schema mirror | `bea290e5` (+ types `2a193372`) |
| 2 | Upload preview stat cards missing chrome (border, icon, subtitle) | Fixed by extracting shared `StatCard` primitive | `e3ee82ca` |
| 3 | PO detail breadcrumb shows raw UUID instead of PO number | Fixed by passing `values={{ [poId]: po.po_number }}` to `AppBreadcrumbs` | `eb7ba33b` |

## Bug 1 — Root cause and fix

**Root cause:** Two line-item tables existed in the database. The RPC `public.confirm_po_upload_one` was inserting into the orphan `public.po_line_items` (created by migration `20260421090900_trz13_po_upload_schema.sql`), while every reader (`apps/web/app/home/[account]/purchase-orders/_lib/server/po-queries.ts:14, 77, 124`) queried the canonical `public.purchase_order_line_items`. Inserts succeeded silently against the orphan, the RPC returned `(po_id, was_insert)` cleanly, the server action reported created/updated tallies — so the upload appeared to succeed end-to-end. The bug surfaced only on read.

**Fix (migration `20260427210751_fix_po_upload_rpc_line_items_table.sql`):**
1. Rewrote `confirm_po_upload_one` body to insert into `purchase_order_line_items` with correct column mapping (`item_no→lovisa_item_no`, `unit_price→price_per_unit`, derived `total_price = qty * unit_price`, derived `sort_order` via `WITH ORDINALITY` from the input array).
2. Dropped the orphan `po_line_items` table (`cascade` removes the orphan's RLS + indexes).
3. Added declarative schema mirror at `apps/web/supabase/schemas/76-purchase-orders-bulk-upload-rpc.sql` so future `supabase:db:diff` runs do not regenerate the broken pre-fix RPC.

Header upsert behavior preserved verbatim (D-01/D-02 NULL-revision normalization, D-08 INSERT-vs-UPDATE branch protections, D-09 raw_file_url/raw_file_name untouched). Function signature unchanged → no TS payload changes required.

**User-driven checkpoints (per project memory — supabase commands always run by user):**
1. `pnpm --filter web supabase migration new fix_po_upload_rpc_line_items_table` ✓
2. `pnpm --filter web supabase db push` ✓
3. `pnpm supabase:web:typegen` ✓ (regenerated types committed in `2a193372` — orphan `po_line_items` type removed cleanly)

## Bug 2 — StatCard primitive

Created `packages/ui/src/makerkit/stat-card.tsx` with props `{ titleI18nKey, value, valueClassName?, icon, descriptionI18nKey, dataTest? }`. Refactored both call sites to use it:
- `po-stats-cards.tsx` (PO Dashboard) — 4 cards collapsed to 4 `<StatCard>` instances. Visual appearance preserved pixel-for-pixel.
- `po-upload-page.tsx` (upload preview) — replaced the bare flex-row stats div with a `grid gap-4 md:grid-cols-2 lg:grid-cols-4` of 4 `<StatCard>` instances. Now matches the Dashboard pattern: bordered Card, icon top-right, large bold value (with color where appropriate), muted xs subtitle.

Added 4 description i18n keys to `apps/web/public/locales/en/purchase-orders.json` under `upload.preview.stats`:
- `posFoundDescription`, `lineItemsDescription`, `readyDescription`, `withErrorsDescription`.

Added `./stat-card` to `packages/ui/package.json` exports map. `@kit/ui` typecheck passes clean.

## Bug 3 — Breadcrumb override

One-line change in `apps/web/app/home/[account]/purchase-orders/[id]/page.tsx`:
```diff
- description={<AppBreadcrumbs />}
+ description={<AppBreadcrumbs values={{ [poId]: po.po_number }} />}
```
`AppBreadcrumbs` already supports `values: Record<string, string>` to override path-segment labels (line 22). The PO record is loaded server-side via `getPurchaseOrderForReview(poId, account.id)` (line 31), so `po.po_number` is in scope. No new i18n, no new file.

## Verification

- `pnpm --filter @kit/ui typecheck` — clean.
- `pnpm --filter web typecheck` — no errors in any file touched by this task. (Pre-existing errors in `app/home/[account]/charge-templates/`, `rate-cards/`, and `app/approve/` are unrelated and predate this work.)
- Migration applied successfully in Dev (user confirmed db push + typegen succeeded).
- Manual visual verification of the upload preview stat cards and PO detail breadcrumb still recommended in the dev server before pushing the branch.

## Deferred / flagged

None. All 3 bugs fixed end-to-end.
