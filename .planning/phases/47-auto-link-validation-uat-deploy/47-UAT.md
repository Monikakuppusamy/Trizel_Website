# Phase 47 — Local UAT Checklist

**Purpose:** Manual browser walkthrough of all 5 ROADMAP §47 SC#3 UAT scenarios. Required gate before Phase 47 → QA push (plan 47-07).

**Discipline:** No screenshots required (consistent with Phase 45/46 UAT pattern, D-14). Tick the box, fill the "Observed" column with one sentence per scenario.

**Environment:** Local dev. App at `http://localhost:3000`. Supabase Studio at `http://localhost:54323`. Run against the team account that owns Lovisa-side workflows (typically slug `lovisa` or `acme-logistics` — substitute as appropriate).

---

## Pre-UAT Setup

- [ ] **STEP 1:** Pull the latest branch and run `pnpm --filter web dev` (port 3000).
- [ ] **STEP 2:** Confirm Supabase is running locally: `pnpm supabase:web:start`.
- [ ] **STEP 3:** Edit `.planning/phases/47-auto-link-validation-uat-deploy/fixtures/47-uat-seed.sql` and replace `:account_id` with your local team-account UUID (lookup query embedded in the file).
- [ ] **STEP 4:** Paste the edited 47-uat-seed.sql into Supabase Studio SQL Editor. Confirm the verification SELECTs (commented at bottom of the file) return the expected POs and the one Unmatched shipment.
- [ ] **STEP 5:** Sign into the app as a Lovisa admin (a user who has `shipments.manage` and `purchase_orders.manage` on this account).

---

## Scenario Checklist

| # | Scenario | Action | Expected | Observed | Pass? |
|---|----------|--------|----------|----------|-------|
| (a) | **Happy path — valid PO** | Upload a shipment-milestone CSV row with `PO Number = LOV-EXIST` (seeded). | Shipment row appears on Shipment List. NO pill in PO column. Detail page shows `po_number = LOV-EXIST`. `raw_po_reference` empty. `po_link_status = 'matched'` in DB. | _fill in_ | [ ] |
| (b) | **Unmatched PO** | Upload a shipment-milestone CSV row with `PO Number = LOV-XTEST` (NOT seeded — no matching PO exists). | Shipment imports successfully (NOT rejected). Amber `Unmatched` pill on Shipment List PO column. Amber pill on Detail page. `raw_po_reference = 'LOV-XTEST'` shown inline beside the pill. `po_link_status = 'unmatched'` in DB. | _fill in_ | [ ] |
| (c) | **Blank PO** | Upload a shipment-milestone CSV row with `PO Number = ''` (empty). | Shipment imports successfully. Grey `No PO` pill on Shipment List + Detail. `raw_po_reference` empty (NULL). `po_link_status = 'no_po'` in DB. | _fill in_ | [ ] |
| (d) | **Mapping view manual resolve** | Navigate to `/home/[account]/shipments/unmatched-pos`. Pick the (b) shipment row. In the PO typeahead combobox, select an existing PO (e.g., `LOV-PRESEED`). Click Confirm. | Row drops off the unmatched-pos queue on the next render. Amber pill cleared on Shipment List for that row. Detail page shows the assigned `po_number`. `po_link_status = 'matched'` in DB. One new `po_shipment_links` row exists. `updated_by = your user uid` on the shipment row (RESEARCH §12). | _fill in_ | [ ] |
| (e) | **Auto-link via PO upload** | The seed already created an Unmatched shipment with `raw_po_reference = 'LOV-XTEST2'` (Pre-UAT step 4). Now upload a PO batch CSV containing a row with `po_number = LOV-XTEST2` (any valid revision, status, etc.). | After PO upload completes, navigate to Shipment List or Detail for the previously-unmatched shipment. Amber pill is GONE — without you visiting `/unmatched-pos`. `po_link_status = 'matched'` in DB. Exactly one `po_shipment_links` row exists for the (PO `LOV-XTEST2`, shipment) pair. `updated_by` on the shipment is NULL (D-09 — trigger path does not set it). | _fill in_ | [ ] |

---

## Sign-Off

- [ ] All 5 scenarios pass.
- [ ] No regressions observed in unrelated areas of the app.
- [ ] Tester: ____________________
- [ ] Date: ____________________

If any scenario fails, STOP — do not proceed to QA push (plan 47-07). File the failure detail in this same file under a `## Failures` heading and trigger a bug-fix loop.

---

## Notes

- Pill colors: amber = `Unmatched`, grey = `No PO` (Phase 45 D-?? labels — confirm against `_components/shipment-list-row.tsx` if the colors look off).
- `raw_po_reference` is stored verbatim (no trim, no upper-case) — Phase 43 D-04. Compare against `kit.normalize_po_number(raw_po_reference)` = `kit.normalize_po_number(po_number)` for matching semantics.
- D-09 quirk: `updated_by` is NULL after auto-link (trigger path) but set after manual resolve (user path). This is intentional — auto-link is a system action.
