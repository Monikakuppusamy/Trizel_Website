# ST-019 — Shipment Upload HBL Grouping (Implementation Plan)

**Branch:** `fix/shipment-upload-bugs`
**Status:** approved approach, implementation pending
**File:** `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts`

---

## The bug

The shipment CSV upload creates **one shipment per CSV row**. When a CSV has multiple rows for the same shipment (same HBL, different containers), it creates **multiple duplicate shipments** instead of one shipment with many containers. Worse, on a later re-upload to update, the PO lookup finds multiple shipments for that PO and errors with **"Ambiguous PO Number — N shipments match"**, so the user can no longer update.

Root cause: rows are matched/created by **PO number**, with no grouping by HBL, and containers are stored on the single `shipments.container_number` column (the `shipment_containers` child table is never written).

## Confirmed data model

- **PO ↔ HBL (shipment): many-to-many** — a PO ships across many HBLs; one HBL can carry many POs (consolidation). Truth lives in `po_shipment_links`; `shipments.po_number` holds only a single "primary" PO.
- **MBL → HBL: one-to-many** — `shipments.master_bill_id` (nullable). `master_bills.mbl_number` unique per account.
- **HBL → Container: one-to-many** — `shipment_containers.shipment_id` (NOT NULL).
- A shipment is identified by its **HBL (`shipment_number`)**. There is currently **no** unique constraint on `(account_id, shipment_number)`.

## Confirmed decisions

1. **Group/match shipments by HBL (`shipment_number`)**, not PO.
2. **HBL is required** — rows with a blank shipment number are rejected/warned (can't group reliably).
3. **Containers → `shipment_containers`** (insert-if-absent). Also keep `shipments.container_number` = the **first** container for backward-compat (list / search / export still read it).
4. **PO links — M:N:** `shipments.po_number` = primary (first) PO; create `po_shipment_links` for **every distinct PO** in the HBL group (reuses the existing eager-upsert).
5. **No container validation** (dropped from scope).
6. **Fix-forward only** — existing duplicate shipments are left as-is (a re-upload against already-duplicated HBLs may still be ambiguous; cleanup is a separate ticket).

## Known limitation (pre-existing, accepted)

A **secondary** PO on an HBL that is **unmatched** (not yet in `purchase_orders`) will not link: it can't be eager-linked (no PO row for the FK) and the deferred auto-link trigger only matches `shipments.po_number` (the primary). Surface as a warning. Common case (POs loaded first) links cleanly.

## Algorithm (per upload)

```
parse all rows -> [{ poNumber, hbl, mbl, container, milestoneFields, rowNumber }]
reject/warn rows with blank hbl

group rows by hbl  ->  Map<hbl, rows[]>

for each (hbl, groupRows):
    shipment = find existing by (account_id, shipment_number = hbl)
    if found: update milestones
    else:     create shipment { account_id, shipment_number = hbl,
                                 po_number = firstPO, order_placement_date }
    set shipments.container_number = first container (back-compat)
    link MBL: find-or-create master_bills by mbl_number; set master_bill_id

    distinctPOs = unique(groupRows.poNumber)
    for each po in distinctPOs:
        if po resolves to a purchase_orders.id:
            upsert po_shipment_links (shipment_id, purchase_order_id)   # existing block
        else:
            warn "PO <po> not found — link deferred/not linked"

    for each row in groupRows:
        if container not already on this shipment:
            insert shipment_containers (account_id, shipment_id, container_number, [seal/type if present])
```

## Code touch points

- `upload-actions.ts` — add HBL grouping pre-pass; change shipment lookup from `po_number` to `shipment_number`; per-group create/update; loop PO-link upsert over distinct POs; insert `shipment_containers`; require HBL.
- The existing PO eager-upsert block and MBL find-or-create are **reused**, not rewritten.
- Keep populating `shipments.po_number` and `shipments.container_number` (back-compat).

## Tests

- Update `__tests__/upload-actions.upsert.test.ts` and `upload-actions.po-optional.test.ts` for the new HBL-keyed create/update.
- Add a new test: multiple rows, same HBL, different containers → 1 shipment + N `shipment_containers`; same HBL with 2 POs → 2 `po_shipment_links`.

## Out of scope (separate tickets)

- Cleanup/merge of existing duplicate shipments.
- DB `unique(account_id, shipment_number)` constraint (needs cleanup first).
- Fully removing `shipments.container_number` (needs list/search/export migrated to the child table + multi-container list UX).
- Container number (ISO 6346) validation.
- Date MM/DD vs DD/MM disambiguation (bug #3) and error-in-warnings-column (bug #6) — separate.

## Won't break (existing workflows preserved)

- Single-container shipments, list view, search, CSV export, existing data, MBL link, PO auto-link trigger — all unchanged (we keep the denormalized columns populated).
- Detail / container / MBL pages now actually get populated containers on upload (currently empty) — improvement.
