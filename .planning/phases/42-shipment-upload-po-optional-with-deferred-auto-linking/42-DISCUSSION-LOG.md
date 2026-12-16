# Phase 42: Shipment Upload — PO Optional with Deferred Auto-Linking — Discussion Log

**Date:** 2026-04-29
**Mode:** Default (no flags)
**SPEC.md detected:** Yes — 9 requirements locked. Discussion focused on HOW only.

---

## Domain Boundary Confirmed

Convert `upload-actions.ts` from UPDATE-only to UPSERT semantics; eager + deferred PO linking via trigger; additive RLS OR-clause; one-shot deploy backfill. CSV format invariant.

---

## Carrying Forward From Prior Phases

- **v1.7 (Phase 30) Owner Role Permissions** — additive RLS OR-clause pattern. Reused for `po_shipment_links_insert` policy update.
- **v1.0 (Phase 3) bulk milestone upload** — 3-state upload UX + per-row Supabase query pattern. Both preserved.
- **v1.9 (Phase 32) deployment discipline** — three-environment migration with idempotent SQL. Followed.
- **TRZ-49** — M:N PO-Shipment confirmation. Junction table behavior preserved.
- **TRZ-72** — `po_shipment_links` trigger reset to `set_created_by` only. Clean ground for new trigger.

---

## Gray Areas Presented

The user was offered five HOW-decisions, all of which they answered in a single response. No discussion turn-around was needed; answers were unambiguous.

### Area 1 — Eager-Resolve Query Strategy

**Options presented:**
- A. Inline per-row in parse loop (extra query per create row).
- B. **Batched at parse time** (one bulk query per upload).
- C. Defer to confirm time (preview shows no PO link).

**Selected:** **B**.
**Decision:** D-01, D-02, D-03. One additional bulk `select id, account_id, po_number from purchase_orders where account_id = :accountId and UPPER(TRIM(po_number)) = ANY(:normalizedArray)` runs per upload after the row-by-row shipment lookup completes. Per-row → per-row stays for the existing shipment lookup; the new query is purely additive. Preview pane can show "will link to PO X" inline because the data is known at preview time.

### Area 2 — Trigger Placement & Naming

**Options presented:**
- A. **New schema file `77-shipment-po-auto-link-trigger.sql`** + `kit.trg_purchase_orders_auto_link_shipments()`.
- B. Append to schema 70 (`purchase-orders-core.sql`).
- C. Append to schema 74 (`po-shipment-links.sql`).

**Selected:** **A**.
**Decision:** D-04, D-05, D-06, D-07. Function lives in `kit` namespace alongside `kit.set_created_by`. Trigger fires `AFTER INSERT OR UPDATE OF po_number ON public.purchase_orders FOR EACH ROW`. Function uses safe SECURITY DEFINER with mandatory `account_id` equality enforced inside. Match logic uses `WHERE NOT EXISTS` + `ON CONFLICT (purchase_order_id, shipment_id) DO NOTHING` for belt-and-suspenders idempotency.

### Area 3 — Preview UX for "Create" Rows

**Options presented:**
- A. "NEW SHIPMENT" amber/blue badge.
- B. **Tinted row background + third summary bucket (X update / Y create / Z error).**
- C. Two-section preview ("Updates" above, "New shipments" below).

**Selected:** **B**.
**Decision:** D-08, D-09, D-10, D-11. Single unified table; new-shipment rows render with a tinted background. Summary bucket renamed from `{ importCount, skipCount, errorCount }` to `{ updateCount, createCount, skipCount, errorCount }`. Row status enum `'import' | 'skip' | 'error'` becomes `'update' | 'create' | 'skip' | 'error'`. Client-side rendering and i18n keys update accordingly.

### Area 4 — Migration Ordering vs v1.9 Phase 32

**Options presented:**
- A. Phase 42 ships independently in parallel.
- B. Phase 42 waits for Phase 32.
- C. **Phase 42 ships first** (Phase 32 independent).

**Selected:** **C**.
**Decision:** D-12, D-13. Justification: Phase 42 unblocks LSP onboarding; Phase 32 is internal admin tooling. Migrations touch disjoint tables and are commutative. Phase 42 lands first via `feat/v1.11-shipment-po-optional` branch (auto-created at SPEC commit). Phase 32 continues independently on `fix/trz7-delete-user-fk`.

### Area 5 — Backfill Visibility

**Options presented:**
- A. **`RAISE NOTICE` with pair count before and after the INSERT, single migration, no manual gate.**
- B. Two-step deploy: schema first, backfill second, operator approves between.
- C. Trust the migration (no notices).

**Selected:** **A**.
**Decision:** D-14, D-15. Single migration. Two `RAISE NOTICE` statements bracket the backfill INSERT — preflight count of eligible pairs, post count of actual rows inserted (the diff catches any near-simultaneous race). Idempotency from `ON CONFLICT (purchase_order_id, shipment_id) DO NOTHING`.

---

## Schema 74 Patch Shape (Implied Decision)

The RLS OR-clause update was already locked in SPEC.md (SHIP-07). This discussion locked the patch shape:

- **D-16:** `drop policy if exists` + `create policy` (project convention) rather than `ALTER POLICY ... USING (...)`.
- **D-17:** Schema 74 source-of-truth file updated in lockstep so `supabase db diff` is a no-op post-deploy.

---

## Claude's Discretion (recorded for transparency)

The planner has discretion on these implementation details — captured in CONTEXT.md `<decisions>` "Claude's Discretion" subsection. Recorded here for completeness:
- TypeScript shape of `parsedRow.purchaseOrderId` field.
- Variable names, log message text in `upload-actions.ts`.
- Whether to introduce `kit.normalize_po_number(text)` helper function (recommended yes).
- Tinted background color hex (follow existing design system; pale amber if used in rate-card upload precedent, otherwise pale blue).
- Whether i18n keys for `'create'` and `'update'` get new entries or reuse existing.

---

## Deferred Ideas Captured

See CONTEXT.md `<deferred_ideas>`:
- Bulk-aware statement-level trigger optimization (if PO upload volumes climb past thousands per RPC).
- Soft-delete for `po_shipment_links`.
- `raw_po_reference` column (rejected after codebase scout — don't reintroduce).
- Manual UI for resolving ambiguous-match rows (SHIP-02).
- Backfill of historical shipments missing `po_number` entirely.
- Multi-PO upload via the milestone CSV (out-of-scope; v1.10 PO upload's responsibility).
- Linear ticket creation for Phase 42 (recommended at plan-phase if team uses Linear).

---

## No Scope Creep Encountered

The user offered no scope-creep suggestions during this discussion. All five answers were directly responsive to the gray-area questions.

---

## Outcome

CONTEXT.md ready for downstream:
- `gsd-phase-researcher` knows what to research (the SPEC + CONTEXT decisions reduce research surface significantly — the key unknown is design-system tint color for new-shipment preview rows).
- `gsd-planner` knows what's locked (D-01..D-17), what's discretionary, and what's explicitly deferred.

Next: `/gsd-plan-phase 42` (no flags) — recommend 1-2 plans.
