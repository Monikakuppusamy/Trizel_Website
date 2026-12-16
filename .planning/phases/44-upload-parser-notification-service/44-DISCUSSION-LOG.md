# Phase 44: Upload Parser + Notification Service — Discussion Log

**Date:** 2026-05-01
**Mode:** discuss (default)

## Areas Selected

User selected 3 of 4 candidate gray areas:
- ✅ Parser branch flow (per-row vs batched lookup)
- ✅ Update-vs-create rule for no_po / unmatched rows
- ✅ Notification call site & service location
- ❌ Recipient resolution + body/link wording (left to Claude's discretion)

---

## Area 1 — Parser branch flow

**Question:** Where should the unmatched/no_po classification happen in the parser?

**Options presented:**
1. Extend Phase 42 batched lookup (Recommended) — single IN-list query, classify in post-pass.
2. Per-row purchase_orders existence check — N extra queries per upload.
3. Two-pass with separate batched query — two batched queries instead of one.

**User selected:** Extend Phase 42 batched lookup.

**Captured as:** D-01 (extend post-loop lookup), D-02 (no_po inline at row loop), D-03 (rawPoReference is pre-normalization verbatim).

---

## Area 2 — Update-vs-create rule for no_po / unmatched rows

**Question:** How should no_po and unmatched rows resolve update-vs-create?

**Options presented:**
1. Always create (Recommended) — simplest; risk of duplicate inserts on re-upload.
2. Fall back to shipment_number lookup — adds a batched lookup; gives dedup-by-shipment-number.
3. Always create + warning if shipment_number already exists — dedup is a Phase 46 concern.

**User selected:** Fall back to shipment_number lookup.

**Captured as:** D-05 (matched rows still use po_number), D-06 (no_po/unmatched fall back to shipment_number), D-07 (single batched shipments lookup), D-08 (status union does NOT split per create/update — top-level stays `'no_po'`/`'unmatched'`, dedup carried by `shipmentId`).

---

## Area 3 — Notification call site & service location

**Question:** Where should `upload-notification.service.ts` live, and how should the confirm action invoke it?

**Options presented:**
1. Co-located in shipments/_lib/server, awaited (Recommended) — Makerkit route-specific pattern; deterministic in tests.
2. Co-located, fire-and-forget — non-deterministic in Vitest.
3. Shared package `@kit/notifications` — reusable but adds dependency surface.

**User selected:** Co-located in shipments/_lib/server, awaited.

**Captured as:** D-09 (file location), D-10 (factory + `notifyUploadOutcome` API; in-app insert fatal, mailer non-fatal), D-11 (awaited from confirm action after successful save).

---

## Claude's Discretion (unanswered area)

The user did not select the "Recipient resolution + body wording" area. Defaults captured under D-12, D-13, D-14:

- **Recipient (D-12):** all account members with `shipments.manage` permission, fallback to primary owner. BCC-vs-per-recipient interpretation flagged for researcher to confirm with user during /gsd-plan-phase.
- **In-app body (D-13):** `Upload {fileName} imported {unmatchedCount} unmatched and {noPoCount} blank-PO shipment(s). Review in Unmatched POs.`
- **Email subject (D-13):** `Action required: {unmatchedCount + noPoCount} shipment(s) need PO mapping`.
- **Link href (D-14):** `/home/{accountSlug}/shipments/unmatched-pos` (Phase 46 placeholder; route ships in same v1.12 milestone).

---

## Deferred / Scope Creep

None raised during discussion. Standing v1.13 deferrals (Path B auto-link, configurable recipient, real-time toast, mailer retry) carried into the CONTEXT.md `<deferred>` section.

---

## Open Items for Researcher

1. **`updateCount`/`createCount` vs ROADMAP `matchedCount` wording (D-04)** — verify no downstream consumer expects `matchedCount`; confirm extending (not renaming) is correct.
2. **Confirm/save action exact location (D-19)** — locate the shipments confirm action that should invoke the new notifier.
3. **`auth.users.email` access from confirm action** — RLS-permitting or admin-client required for recipient resolution?
4. **One-email-per-batch interpretation (D-12)** — BCC single envelope vs one envelope per recipient.
5. **`shipments.shipment_number` indexing** — confirm the column exists and is queryable per account at acceptable cost.
