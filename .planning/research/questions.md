# Research Questions

Open questions for plan-phase to investigate. Answered questions move to the relevant note or are absorbed into a SPEC/PLAN.

---

## v1.11 — Shipment Upload PO Optional + Deferred Linking (Phase 42)

Scoped: most design questions answered in `.planning/notes/po-shipment-deferred-linking-design.md`. The remaining items are **discovery / implementation context**, not unresolved decisions.

### Q1. Where does the shipment upload server action live?

We need the file path and the exact insert path to `po_shipment_links` (or whatever it inserts to today) so we know where to add the eager-resolve logic. Likely candidates:
- `apps/web/app/home/[account]/shipments/upload/...` (route)
- `apps/web/app/home/[account]/shipments/_lib/server/...` (action)
- May involve a parser similar to the v1.10 PO upload's `parsePoUpload()` flow (`extractRows → validateRow → group/save`).

### Q2. Migration ordering across the three Supabase environments

Per `.planning/codebase/CONCERNS.md` and existing memory: Dev (`fdzlhlgcytfcmgyelgme`), QA (`quphjipmrzdzfdjmktsb`), Prod (`kobqncidlxkzzsukdpzp`) have known schema drift. The migration touches `po_shipment_links` (drop NOT NULL on `po_id`, add `raw_po_reference`, add partial unique index, add trigger) — plan-phase should:
- Verify current `po_shipment_links` shape in each env (Prod is the source of truth) before authoring the migration.
- Confirm no FK or check constraint depends on `po_id` being NOT NULL.
- Use the defensive migration pattern (`IF NOT EXISTS`, drop-and-recreate trigger) consistent with prior milestones.

### Q3. Trigger placement — POs table or `po_shipment_links` table?

Two viable shapes:
- **Trigger on POs.** AFTER INSERT OR UPDATE OF po_number — selects + updates matching `po_shipment_links` rows. Conceptually clean: "when a PO appears, look for waiting links."
- **Trigger on `po_shipment_links`.** Doesn't fit deferred resolution — link rows are inserted *before* their PO exists.

Almost certainly the first, but plan-phase should verify nothing in the existing PO-side trigger landscape interferes (TRZ-72 reset the link-side trigger, not the PO-side).

### Q4. Performance shape — is row-level fine at peak?

User confirmed row-level acceptable at current volumes. Plan-phase should still check:
- Index on `po.po_number` (or its normalized form) — needed to keep eager-resolve at upload time fast.
- Index on `po_shipment_links.raw_po_reference` (normalized) — needed for the trigger's reverse lookup.
- Whether bulk PO upload (v1.10 multi-PO) fires the trigger N times per upload — that's the realistic peak, not single-PO save.
