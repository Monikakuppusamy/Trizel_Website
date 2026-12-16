---
title: PO-Shipment Deferred Linking — Design (SUPERSEDED)
date: 2026-04-29
context: Exploration via /gsd-explore — produced before /gsd-spec-phase
status: superseded
superseded_by: .planning/phases/42-shipment-upload-po-optional-with-deferred-auto-linking/42-SPEC.md
related: TRZ-49 (M:M PO↔Shipment confirmed), TRZ-72 (po_shipment_links trigger reset)
---

> ⚠ **SUPERSEDED — historical context only.** The design captured below was authored during `/gsd-explore` before the codebase was scouted. The subsequent `/gsd-spec-phase 42` codebase scout proved the mental model wrong: `shipments.po_number` already serves as the de-facto raw PO reference, and `po_shipment_links` is already used correctly as optional metadata. The actual fix is UPDATE-only → UPSERT semantics on the existing milestone upload flow at `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts`, plus eager + deferred `po_shipment_links` creation — **not** a new `raw_po_reference` column on the junction table. See `.planning/phases/42-shipment-upload-po-optional-with-deferred-auto-linking/42-SPEC.md` for the actual locked requirements. This note is preserved as a record of the exploration, not as an active design.

# PO-Shipment Deferred Linking — Design

## Problem

Shipment upload currently hard-rejects rows whose `PO Number` cell doesn't match an existing PO in the system. In practice, shipments often arrive before their POs are entered, so users are forced to manually re-upload after PO entry. Need to accept the shipment immediately, store the user-typed PO ref verbatim, and auto-link to the PO whenever it later appears.

## Core mechanic

**Schema (`po_shipment_links`)**
- Add nullable `raw_po_reference TEXT` column.
- Make existing `po_id` column nullable.
- Unmatched link = `(shipment_id, po_id=NULL, raw_po_reference='whatever-user-typed')`.
- Partial unique index: `(shipment_id, normalize(raw_po_reference)) WHERE po_id IS NULL` — prevents duplicate unmatched rows on re-upload.
- Clean ground for adding the matching trigger: TRZ-72 stripped the prior trigger on this table to `set_created_by` only.

**Shipment upload action (eager-when-possible)**
- Stop hard-rejecting rows whose PO Number doesn't match.
- Per row: try to resolve via `normalize(raw) = normalize(po_number) AND po.account_id = shipment.account_id`.
  - If found → insert link with `po_id` populated **and** `raw_po_reference` populated (kept for audit).
  - If not found → insert link with `po_id=NULL` and `raw_po_reference` populated.

**PO save trigger (deferred resolution)**
- Fires on **INSERT** and on **UPDATE OF po_number** on the POs table.
- For each affected PO: update unmatched link rows where `shipment.account_id = NEW.account_id` AND `normalize(raw_po_reference) = normalize(NEW.po_number)` — set `po_id = NEW.id`.
- `raw_po_reference` is preserved on resolution (audit trail).

## Match rule

```
UPPER(TRIM(raw_po_reference)) = UPPER(TRIM(po_number))
AND shipment.account_id = po.account_id
```

- Normalized: trim whitespace + uppercase both sides. Catches the messy human cases like `"PO-1234"` vs `"po-1234"` vs `" PO-1234 "`.
- **Account-scoped** even though `po_number` is expected globally unique. Defense-in-depth: prevents cross-tenant auto-linking if a duplicate ever sneaks in (data import drift, two tenants happen to share numbering).
- No tie-breaking — if business invariant holds, at most one PO matches per account.

## CSV format (unchanged)

- One PO ref per CSV row, one row per shipment, single `PO Number` column.
- M:M is supported in the schema but multi-PO linking happens separately, not via this CSV. No format change in this work.

## UX

- **Amber "Unmatched PO" pill** on shipment rows in the shipments list when the shipment has at least one `po_shipment_links` row with `po_id IS NULL`.
- **"Unmatched PO" filter** on the shipments list.
- Pill disappears automatically once trigger resolves the row — no dedicated resolution queue, no manual action.

## Audit

- `po_shipment_links.created_by`:
  - Set to **system** when row is auto-resolved by the PO-save trigger.
  - Set to the **PO uploader's user ID** when resolved at PO save time (i.e., the user who uploaded the PO that triggered the resolution).
  - Set to the **shipment uploader's user ID** when resolved eagerly at shipment upload time.

## Decisions captured (Q&A)

| # | Question | Decision |
|---|----------|----------|
| 1 | Direction of resolution | Both. Eager at shipment upload if PO exists; deferred via trigger when PO arrives later. |
| 2 | Schema shape | M:M via `po_shipment_links` join table, `raw_po_reference` on the link row. |
| 3 | CSV format | Unchanged — single `PO Number` column, one row per shipment. |
| 4 | Match semantics | Normalized: `UPPER(TRIM(x))` on both sides. |
| 5 | Tenant scope | Account-scoped, even with global uniqueness expectation. Multi-tenant safety. |
| 6 | Trigger scope | Fires on INSERT **and** UPDATE OF po_number — dangling refs catch up if PO number is corrected. |
| 7 | Re-upload idempotency | Partial unique index on `(shipment_id, normalize(raw_po_reference)) WHERE po_id IS NULL`. |
| 8 | Existing data | No backfill needed — current system hard-rejects, so no stale rows exist. Clean slate. |
| 9 | UX surface | Amber pill + list filter. No dedicated resolution queue. |
| 10 | created_by | System for trigger-resolved; user for upload-time resolved. |
| 11 | Bulk performance | Row-level trigger acceptable at current volumes. |
