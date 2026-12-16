# PO → LSP Assignment — "Assign ANY LSP" Amendments — Build Tracking

**Branch:** `feature/trizel-kt`
**Created:** 2026-06-16
**Status:** Implemented + e2e green (typecheck + lint clean)
**Depends on:** the shipped PO→LSP assignment + Model 2 shared-shipment features (see `PO_LSP_ASSIGNMENT_AND_SHARED_SHIPMENTS.md`).

This doc tracks a client-requested amendment so a fresh context can continue without re-deriving anything.

---

## 1. What the client asked for

Today assignment is **gated by rate-card matching** — a PO only surfaces LSPs that have an *approved rate-card lane matching the PO's route*; unmatched LSPs are excluded everywhere, and bulk compare requires same-route + shared matched lanes.

The client wants to **decouple assignment from matching**:

1. **List every LSP** the shipper works with — on the PO-list "Vendors" cell and the single-PO assign page — assignable **whether or not** a rate/lane exists or matches.
2. Add a **MATCHED** badge on lanes that genuinely match the PO route (alongside the existing **FASTEST** / **LOWEST COST** highlights). MATCHED shows only on matching lanes.
3. **Bulk (Compare & assign):** stop restricting selection to matched/same-route POs. Let the user select POs and assign them to **any** LSP in bulk, seeing each LSP's rate info even when no lane matches.

## 2. Approved product decisions (client-confirmed 2026-06-16)

- **A. LSP scope** = the shipper's **active LSP relationships** (`vendor_relationships` where `shipper_account_id = account` and the vendor is a linked LSP account). NOT every platform LSP. This guarantees `vendor_relationship_id` is always present → Model 2 shipment-sharing keeps working.
- **B. No-match display** = a single muted **"No rate for this route"** row per unmatched LSP (still Assign-able). Do **not** list the LSP's non-matching lanes as reference.
- **C. FASTEST / LOWEST COST** = computed **among matched lanes only** (comparable; same route). Unmatched LSPs never carry these badges.
- **D. Mixed-route bulk** = **allowed**, at **LSP level** (no per-lane table since cross-route rates aren't comparable); assigns all selected POs to the chosen LSP with `lane_pair_id = null`. Same-route bulk keeps the full per-lane comparison.
- **Multi-lane LSPs:** comparison stays **per-lane** — every matching lane is its own selectable row with FASTEST/LOWEST/MATCHED badges; the shipper assigns the exact lane.

## 3. Key fact — NO database change

`po_lsp_assignments.rate_card_id`, `lane_pair_id`, and `vendor_relationship_id` are already **nullable**, and `assignPoToLspAction` / `bulkAssignPosToLspAction` already accept null rate/lane and don't validate route match. **This is a read-query + UI change only.** Assignment of an unmatched LSP records `lsp_account_id` + `vendor_relationship_id` with `rate_card_id`/`lane_pair_id` = null; on accept the shipment is created & shared via `vendor_relationship_id` exactly as today.

## 4. Where the code lives (current)

- Server: `purchase-orders/_lib/server/po-assignment-queries.ts` (`getMatchingVendorLanesForPo`, ~563 lines — **do not grow**), `po-assignable-vendors.ts` (`getAssignableVendorsForPos`, batched list), `po-route-utils.ts`, `po-bulk-assignment-actions.ts`, `po-assignment-actions.ts`, `po-assignment-schemas.ts`.
- List multi-select hook: `purchase-orders/_lib/use-po-selection.ts`.
- UI: `purchase-orders/_components/` — `vendor-compare-table.tsx`, `vendor-comparison-drawer.tsx`, `po-vendors-cell.tsx`, `po-bulk-assign-bar.tsx`, `po-assignment-section.tsx`; single-PO page `purchase-orders/[id]/assign-vendor/` (`page.tsx` + `_components/assign-vendor-client.tsx`).

**Current exclusion points (where unmatched LSPs disappear):**
- `po-assignment-queries.ts` country filter (~L399–406) and `po-assignable-vendors.ts` per-PO filter (~L182–188) drop non-matching lanes; LSPs with zero matching lanes never appear.
- UI empty-states: `po-vendors-cell.tsx` (`options.length===0 → "—"`), `vendor-comparison-drawer.tsx` ("No matching vendor lanes"), `assign-vendor-client.tsx` ("No matching vendor lanes found"), `po-bulk-assign-bar.tsx` (disabled unless `sameRoute && sharedOptions.length>0`).

## 5. Implementation plan (build this)

### Server
- [ ] **NEW `po-lsp-directory.ts`** (keeps the >300-line query files untouched):
  - `getShipperLspDirectory(client, accountId)` → `LspDirectoryEntry[]` = `{ lsp_account_id, vendor_relationship_id, lsp_name, lsp_logo, has_rate_card }` from `vendor_relationships` (active, linked LSP account) + a light check for any approved/active rate card per relationship.
  - Pure `mergeLspRows(matched, directory)` → unified `LspAssignRow[]`: matched LSPs first (cheapest-first, options tagged `matched:true`), then unmatched LSPs as `{ rate_status: 'no_match_for_route' | 'no_rate_card' }`. Reused by single-PO, list cell, and bulk.
- [ ] Extend shared types: `matched: boolean` on lane options (set during merge); LSP-row `rate_status` union.
- [ ] Assign actions: confirm they pass through null lane/rate (they do); ensure UI always sends `vendorRelationshipId`.

### UI
- [ ] `vendor-compare-table.tsx` — add **MATCHED** badge per matched lane; render unmatched-LSP rows ("No rate for this route", muted) that are still **Assign**-able. FASTEST/LOWEST among matched only.
- [ ] `vendor-comparison-drawer.tsx` — drop the empty-state; always render the unified rows.
- [ ] `assign-vendor-client.tsx` (single PO) — show matched groups + unmatched LSP rows; remove "no matching lanes" block.
- [ ] `po-vendors-cell.tsx` — show all LSPs; label e.g. "4 LSPs · 2 matched"; open the unified drawer; no `—` empty state when LSPs exist.
- [ ] PO list page server — fetch `getShipperLspDirectory` once, pass down to the cell for merge.
- [ ] **Bulk** `use-po-selection.ts` + `po-bulk-assign-bar.tsx` — remove the `sameRoute && sharedOptions>0` gate; enable Compare & assign for any ≥1 selection. Same-route → per-lane unified table; mixed-route → LSP-level rows, assign with `lanePairId = null`.

### Tests & docs
- [ ] Extend e2e: assign an **unmatched** LSP (e.g. CIMC/Yusen — no rate card) from single-PO + list; MATCHED badge present only on matching lanes; bulk-assign a mixed-route selection at LSP level.
- [ ] Update this doc's status + the main handover doc when done.

## 6. Demo data note

Lovisa has 4 LSP relationships: **Seko** & **DP World** have AU rate cards (matched lanes); **CIMC** & **Yusen** have **no rate cards** → perfect to demo the "assign an LSP with no rate" path. Seed: `po-assignment-seed.sql` (+ lifecycle demo `po-lsp-lifecycle-demo-seed.sql`).

## 7. Files changed (as built)

**New**
- `_lib/lsp-assign-rows.ts` — client-safe types + pure helpers (`unmatchedLspsForOptions`, `lspLevelRows`, `matchedLspCount`).
- `_lib/server/po-lsp-directory.ts` — `getShipperLspDirectory(accountId)` (active LSP relationships + `has_rate_card`, admin-read behind a membership gate).
- `_components/unmatched-lsp-list.tsx` — renders assignable LSPs with no comparable lane.

**Edited**
- `_components/vendor-compare-table.tsx` — **MATCHED** badge on every matched lane row.
- `_components/vendor-comparison-drawer.tsx` — renders matched table + unmatched LSP list; empty-state only when truly no LSPs.
- `_components/po-vendors-cell.tsx` — lists all LSPs ("N LSPs · M matched"); assigns matched lane or unmatched LSP (lane null); `—` only when zero LSPs.
- `_components/po-table.tsx` / `po-list-client.tsx` / `page.tsx` — thread `lspDirectory`; a PO is bulk-selectable when unassigned + ≥1 LSP exists (matched lanes no longer required).
- `_components/po-bulk-assign-bar.tsx` — Compare & assign always enabled for ≥1 selection; same-route → per-lane table + unmatched; mixed-route → LSP-level rows (assign lane null).
- `[id]/assign-vendor/page.tsx` + `assign-vendor-client.tsx` — fetch directory; MATCHED badge on matched groups; "Other LSPs" section for unmatched (assign lane null).

`use-po-selection.ts`, `po-assignment-actions.ts`, `po-bulk-assignment-actions.ts`, `po-assignment-schemas.ts` — **unchanged** (already null-lane tolerant).

## 8. Progress log

- 2026-06-16 — Plan approved (4 product decisions confirmed). Doc created.
- 2026-06-16 — Implementation complete across server + all UI surfaces. `pnpm --filter web typecheck` clean; eslint 0 errors. Directory query validated against seed data (4 LSPs for Lovisa).
- 2026-06-16 — e2e added & passing (run via `BASE_URL=http://localhost:3100 … --no-deps --workers=1`):
  - NEW `apps/e2e/tests/po-assign-any-lsp.spec.ts` (2 tests): single-PO page lists matched (MATCHED badge) + unmatched LSPs and assigns an unmatched LSP (DB: `lane_pair_id`/`rate_card_id` null); list "Vendors" cell shows "N LSPs · M matched" and assigns an unmatched LSP. Targets **Yusen** (no AU lane → reliably unmatched).
  - EDITED `apps/e2e/tests/po-list-assignment.spec.ts`: the old "mixed-route selection disables bulk assign" test is now **"mixed-route selection allows LSP-level bulk assign"** (button enabled → drawer → assign Yusen → both POs pending with `lane_pair_id` null).
  - Existing `po-lsp-assignment.spec.ts` / matched-count assertions unaffected (matcher unchanged; matched set for the AU demo PO is still Seko + DP World).
