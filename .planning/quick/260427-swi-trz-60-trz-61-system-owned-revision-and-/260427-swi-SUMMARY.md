---
id: 260427-swi
title: TRZ-60 + TRZ-61 — system-owned PO revision + change history per re-upload
status: complete
mode: quick
completed: 2026-04-28
branch: feat/trz13-multi-po-upload
commits:
  - 1014345e  # T1 — DDL + RPC + revision plumbing
  - 5eda912a  # T2 — upload history TS loader + UI
tags:
  - trz-60
  - trz-61
  - purchase-orders
  - multi-po-upload
  - schema
  - rpc
  - audit
---

# TRZ-60 + TRZ-61 — system-owned revision + per-upload history

Two related changes bundled into one quick task. **One shared migration**, **two atomic commits** so each ticket can be reverted independently.

## Bug dispositions

| Ticket | Disposition | Commit |
|---|---|---|
| **TRZ-60** | Revision is now a system-owned monotonic counter on `purchase_orders` keyed on `(account_id, po_number)`. First upload → 1, every re-upload → +1. Excel "Revision" column ignored at the DB layer. | `1014345e` |
| **TRZ-61** | Append-only `public.po_upload_history` table writes one row per confirmed upload (including the first), capturing revision + timestamp + filename + summary. UI surface on the PO detail page above the existing audit trail. | `1014345e` (DDL + RPC) + `5eda912a` (UI) |

## Headline decisions

| # | Decision | Choice | Rationale (one-liner) |
|---|---|---|---|
| 1 | Schema for revision column | **β additive** | Add `revision_number int not null default 1`; keep legacy `revision varchar(20)`. Defensive (project memory: schema drift across Dev/QA/Prod). |
| 2 | Change history table | **δ dedicated** | New `po_upload_history`; `po_audit_log` is field-level and doesn't model multi-attribute upload events. |
| 3 | Path C lookup | **`(account_id, po_number)` + `FOR UPDATE`** | Drops `revision` from predicate; row-lock serialises concurrent re-uploads. |
| 4 | TS payload at `confirmPoUpload` | **Unchanged** | RPC ignores `p_po->>'revision'`. Preserves the entire test suite without edits. |
| 5 | Excel "Revision" column | **Parser preserved as-is** | Value never reaches the DB. Zero parser/template/validator/fixture/test churn. |
| 6 | Summary of changes | **`GET DIAGNOSTICS ROW_COUNT`** after additive insert | Counts new line items inserted (= total payload − rows skipped by ON CONFLICT). |
| 7 | First upload writes a history entry? | **Yes** | revision_number = 1, summary = "Initial upload, N line items". Uniform timeline. |
| 8 | Concurrency | **`SELECT ... FOR UPDATE`** + **unique(po_id, revision_number)** | Primary serialisation + defence-in-depth. |
| 9 | Unique constraint on `(account_id, po_number)` | **Added** | Pre-flight verified zero existing duplicate pairs. Legacy 3-tuple kept (defensive). |

## Schema changes (one migration: `20260428015748_trz60_61_system_revision_and_upload_history.sql`)

1. `purchase_orders` — add `revision_number int not null default 1` + unique constraint `purchase_orders_account_po_unique unique(account_id, po_number)`. Legacy `revision varchar(20)` column kept (commented as no-longer-read).
2. New table `public.po_upload_history` — append-only, FK-cascading to `purchase_orders`, with `unique(purchase_order_id, revision_number)`. RLS gates: SELECT via `can_view_purchase_orders`, INSERT via `can_manage_purchase_orders`. No update/delete grant.
3. RPC `confirm_po_upload_one` rewritten — Path C lookup keyed on `(account_id, po_number)` with `SELECT ... FOR UPDATE`, increments `revision_number`, writes one `po_upload_history` row at the end of every successful confirm. Summary built from `GET DIAGNOSTICS ROW_COUNT` after the additive INSERT.

Schema mirrors updated:
- `apps/web/supabase/schemas/70-purchase-orders-core.sql` — `revision_number` column + unique constraint + comments.
- `apps/web/supabase/schemas/76-purchase-orders-bulk-upload-rpc.sql` — full RPC body + history note in the History block.
- `apps/web/supabase/schemas/77-po-upload-history.sql` — NEW (table + RLS + indexes).

## Application changes

**TRZ-60 plumbing (`1014345e`):**
- `po-queries.ts` — `PoForReview.revision` retyped from `string | null` → `number`. SELECT changed to fetch `revision_number`; mapped to `revision` in the returned shape. Zero call-site churn.
- `po-detail-client.tsx` — render `{po.revision}` (no more `?? '—'` fallback).

**TRZ-61 UI surface (`5eda912a`):**
- `po-schemas.ts` — `PoUploadHistoryEntry` type added.
- `po-queries.ts` — `getPoUploadHistory` loader mirrors `getPoAuditLog` enrichment pattern (joins `uploaded_by` → `accounts` table for display name + email).
- `po-upload-history.tsx` — new component: collapsible card with Rev / Date / User / File / Summary columns. Default collapsed.
- `po-detail-client.tsx` — new `uploadHistory` prop; renders `<PoUploadHistory entries={uploadHistory} />` above the existing audit trail.
- `[id]/page.tsx` — extended `Promise.all` with `getPoUploadHistory`.
- `purchase-orders.json` — 6 new i18n keys under `detail.uploadHistory.*`.

**TS payload contract preserved.** `confirmPoUpload` still sends `revision: po.header.revision ?? null` in `p_po`. The RPC silently ignores it. All 11 tests in `po-upload-actions.confirm.test.ts` (which assert payload shape) pass without edits.

## Pre-flight verification

Live-DB pre-flight on Dev (2026-04-27):
- 0 `(account_id, po_number)` duplicate groups.
- 3 total POs in Dev; 1 with a legacy non-NULL `revision` string.

Migration applied cleanly. The legacy `revision` strings on those 3 rows persist in the DB but are no longer read by any code path. **QA/Prod must re-run the same query before applying to those environments.**

## Manual checkpoints (per project memory — supabase commands always run by user)

1. `pnpm --filter web supabase migration new trz60_61_system_revision_and_upload_history` ✓ — created `20260428015748_trz60_61_system_revision_and_upload_history.sql`.
2. `pnpm --filter web supabase db push` ✓ — migration applied cleanly (revision_number column, unique constraint, po_upload_history table, RPC rewrite).
3. `pnpm supabase:web:typegen` ✓ — `database.types.ts` updated with the new column + table.

## Verification

- `pnpm --filter web typecheck`: zero new errors in PO files.
- `purchase-orders.json` validates as JSON.
- 11 existing `confirmPoUpload` tests pass without edits (TS payload preserved).

## Suggested smoke test (Dev)

1. Upload `lovisa-test.xlsx` (132 lines) to a fresh account → PO detail page shows `Revision: 1`. Expand "Upload History (1)" → row reads `Rev 1 | <date> | <user> | lovisa-test.xlsx | Initial upload, 132 line items`.
2. Re-upload the same file unchanged → `Revision: 2`. "Upload History (2)" → top row `Rev 2 | ... | 0 new line item(s) added`.
3. Re-upload a file with the original 132 + 2 new `lovisa_item_no` rows → `Revision: 3`. Top row reads `Rev 3 | ... | 2 new line item(s) added`. Existing 132 line items byte-for-byte unchanged (TRZ-52 skip-if-exists preserved).
4. RLS spot-check: a member of a different account cannot see entries (`getPoUploadHistory` returns `[]`).

## Deferred / future work

- Drop the legacy `revision varchar(20)` column. Defensive choice today; standalone cleanup migration once QA/Prod cutover is confirmed.
- Drop the legacy 3-tuple `unique(account_id, po_number, revision)` constraint. Now redundant with the new 2-tuple constraint.
- Track header field changes (currency, supplier, store_name, etc.) in `po_upload_history`. Out of scope per the user brief.
- Track quantity changes on existing line items. Currently n/a — TRZ-52 is skip-if-exists; would only apply if the team later moves to upsert.
