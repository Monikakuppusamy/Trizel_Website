---
id: 260427-pdv
title: TRZ-52 — RPC additive merge on PO re-upload (preserve existing line items)
status: complete
mode: quick
completed: 2026-04-27
branch: feat/trz13-multi-po-upload
commits:
  - cf9eddfe  # migration + schema mirrors
tags:
  - trz-52
  - purchase-orders
  - supabase-migration
  - rpc
  - po-upload
  - line-items
---

# TRZ-52 — RPC additive merge on PO re-upload

**Verdict:** complete. The multi-PO upload RPC `public.confirm_po_upload_one` no longer wipes existing line items on re-upload. Existing rows are preserved; only line items new to the PO are inserted. Confirmed by Nagi 2026-04-27 (Option B: Additive).

## Behavior change

| Before | After |
|---|---|
| `DELETE FROM purchase_order_line_items WHERE purchase_order_id = v_po_id; INSERT ...` — every existing line item wiped on every re-upload. | `INSERT ... ON CONFLICT (purchase_order_id, lovisa_item_no) WHERE lovisa_item_no IS NOT NULL DO NOTHING` against a new partial unique index. Existing rows preserved unchanged; new rows appended with `sort_order = (ord - 1) + coalesce(max(existing), -1) + 1`. |

## Dedup decision: Dedup-A — skip-if-exists

Of the 4 dedup options surfaced in the plan:

- **Dedup-A** (chosen): skip new rows whose `(purchase_order_id, lovisa_item_no)` is already on the PO. Matches the user's "preserve existing" wording exactly — no UPDATE on existing rows.
- Dedup-B (rejected): `(purchase_order_id, lovisa_item_no, supplier_item_no)` — would let duplicates slip in when supplier_item_no varies.
- Dedup-C (rejected): pure append — re-uploading the same file 3× would create 3 copies of every row.
- Dedup-D (rejected): upsert/update on `(purchase_order_id, lovisa_item_no)` — mutates existing values; violates "preserve existing".

NULL `lovisa_item_no` rows bypass the partial unique index and always insert (no dedup key available).

## Skip-vs-update note

Dedup-A is **skip**, not upsert. If the user re-uploads a row with the same `lovisa_item_no` but a different `qty` or `price`, the existing row is preserved unchanged. To switch to edit-on-conflict in the future, swap `DO NOTHING` for `DO UPDATE SET ...` — the partial unique index already supports it.

## Files changed

| File | Change |
|---|---|
| `apps/web/supabase/migrations/20260427232258_fix_po_upload_rpc_additive_merge.sql` | NEW — partial unique index `idx_pol_unique_lovisa_item_no` + rewritten RPC body. |
| `apps/web/supabase/schemas/70-purchase-orders-core.sql` | Added partial unique index alongside existing line-item indexes. |
| `apps/web/supabase/schemas/76-purchase-orders-bulk-upload-rpc.sql` | RPC body replaced; History block extended. |

TS code unchanged. The 11 tests in `po-upload-actions.confirm.test.ts` mock the RPC at the call boundary and assert payload shape — they pass without edits because the TS contract is preserved.

## Pre-flight verification

Live-DB duplicate-pair check on `(purchase_order_id, lovisa_item_no) WHERE lovisa_item_no IS NOT NULL`:

- **Dev** (run via `mcp__supabase__execute_sql`, 2026-04-27): 0 rows. Table empty post-TRZ-48 cutover. Migration applied cleanly.
- **QA / Prod**: must be re-run by the developer before the migration is applied to those environments. Acceptance: zero rows. If non-zero, the unique-index DDL will fail and the migration will be reverted; the user must decide on a backfill before retrying.

## Manual checkpoints (per project memory — supabase commands always run by user)

1. `pnpm --filter web supabase migration new fix_po_upload_rpc_additive_merge` ✓ — created `20260427232258_fix_po_upload_rpc_additive_merge.sql`
2. `pnpm --filter web supabase db push` ✓ — applied cleanly (partial unique index created without conflict)
3. `pnpm supabase:web:typegen` ✓ — no diff (RPC signature unchanged; jsonb is opaque)

## Concurrency / correctness notes

- The partial unique index serializes concurrent confirms of the same `(purchase_order_id, lovisa_item_no)` — one wins, the other is silently dropped via `ON CONFLICT DO NOTHING`. Correct for additive semantics.
- Rows with NULL `lovisa_item_no` bypass the partial index — both concurrent inserts succeed. Acceptable: rows without a Lovisa item number have no natural identity.
- The `sort_order` offset is computed inside the same transaction as the INSERT, so concurrent confirms see consistent values; the worst case is two concurrent confirms picking the same offset and producing two rows with identical `sort_order`. Since `sort_order` is not unique and the UI tolerates ties, this is acceptable.

## Suggested smoke test (developer)

In Dev, exercise the multi-PO upload UI:

1. Upload a fresh PO with 5 line items. Verify 5 rows in `purchase_order_line_items` with `sort_order` 0..4.
2. Re-upload the **same** file. Verify still 5 rows (no duplicates), values unchanged, `was_insert=false`.
3. Re-upload a modified file with the original 5 + 1 new `lovisa_item_no`. Verify 6 rows; the new row's `sort_order = 5`. Original 5 rows byte-for-byte unchanged.
4. Re-upload a file where one existing `lovisa_item_no` has a new `qty`. Verify the existing row's `qty` is **unchanged** (Dedup-A skip-if-exists, not upsert).
