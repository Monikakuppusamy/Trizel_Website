# TRZ-STD-001 v2.0 — Brainstorm & Codebase Reconciliation

Pre-implementation analysis. **No code until confirmed.** Specs live in `MalvinSCM/development_docs/` (outside repo).

## 1. What the standard is (3-stage workflow)
1. **Stage 1 — Business Intent (customer):** customer uploads PO + nominates the forwarder ("Shipment Allocation"). Status `OPEN`.
2. **Stage 2 — Execution Reality (forwarder):** allocated forwarder submits Shipment Execution Details (parties, routing, commercial terms, cargo/pallets). Status `CONFIRMED`. Includes an SLI authorisation checkbox (electronic signature audit).
3. **Stage 3 — Document generation:** Trizel auto-generates Commercial Invoice + Packing List + SLI (PDF + xlsx each) from the combined PO+execution data, stores them, distributes to the forwarder. Status `DOCUMENTS_GENERATED`.
4. Post-booking **Shipment Report** (vessel/container/B/L) = Phase 2 (schema now, UI later).

Core principle: **Intent vs Reality** stored separately; **single data entry → 3 consistent documents**; **multi-tenant by config, never Lovisa-specific**.

## 2. What the CI/PL excel samples revealed (anatomy of the target output)
Sample: `(SAF April Replen_SAF) - LOV33625 - CI PL - 1x20'GP.xlsx`. Sheets: Packing list, Commercial Invoice, Commercial Details, GC Pick List Check Sheet, Sheet1.

- **Packing List** header: STORE, STORE NO, COUNTRY, LOVISA REF#, PICK LIST REV. Columns: `Pallet ID | SKU | Description | Total QTY | Total CTN | NW(kg) | GW(kg) | L | W | H | Cube(CBM)` + a China-export declaration block (`序号/料号/商品编码(HS)/商品名称/申报要素/原产国/申报计量单位`). **Pallet ID, GW, dims, CBM appear ONLY on the first line of each pallet** (= the spec's `is_pallet_anchor`). Confirmed: 180×80×220 → CBM 3.168.
- **Commercial Invoice** header: SHIPPER/EXPORTER, SOLD TO, DELIVERY TO (multi-line addresses), INVOICE DATE, PALLET/CARTON COUNT, DOCUMENT/INVOICE #, SHIPPED(mode), WEIGHT, GOODS DESCRIPTION, INCOTERM, CARRIER, CBM. Line columns: `Country of Origin | Description | SKU | HTS(HS) | Units | Unit Cost | TOTAL`.
- **Commercial Details** sheet = **configuration master**: incoterm list + meanings, transport modes, carriers, consignment→HS reference, freight prepaid/collect, AND a full **entity address book** (Lovisa shipper/sold-to per destination country: ZA, PL, Kunshan, Qingdao, DE, CA, NZ, AU, VN, SG, MY, UK, HK, ES, TH…). → In Trizel these become **config tables** (customer entities per country, incoterms, carriers), NOT hardcoded.

PO upload templates also present (`PO_Upload_Template_v1.xlsx`, `PO_Upload_LOV33625.xlsx`): one-row-per-line-item, header repeated. Current columns: PO Number, Revision, Order Date, Store Name, Store No, Country, Currency, Supplier, Item No, Supplier Item No, Description, Qty, Unit Price, Pick Warehouse, Total. **Missing all the new TRZ fields** (incoterm/place, forwarder, ports, cargo-ready, HS, COO…) → Step 2 extends this.

## 3. CRITICAL — spec schema vs our ACTUAL schema (must adapt before any migration)
The spec's SQL assumes table names we do NOT have. Verified against local DB:

| Spec assumes | Reality in our codebase |
|---|---|
| `purchase_order_lines` | **`purchase_order_line_items`** |
| `lsp_accounts`, `customer_accounts` | single **`accounts`** table + `account_type` ('lsp'/'shipper'/'customer') + **`vendor_relationships`** linking shipper↔LSP |
| `containers` | **`shipment_containers`** |
| `shipment_orders` (new) | not present — but overlaps our **`shipments`** + **`po_shipment_links`** (PO↔shipment M:N already exists) |
| "Shipment Allocation" / `allocated_forwarder_id` | **already built** as **`po_lsp_assignments`** (assign PO→LSP, accept/decline, + this session's "assign ANY LSP"). FK must point to `accounts(id)` not `lsp_accounts(id)`. |
| `shipment_execution_details`, `cargo_lines`, `sli_authorisations`, `generated_documents` | genuinely **NEW** |

**Biggest overlap:** the spec's "Shipment Allocation" === our PO→LSP assignment feature. Allocation is currently a *post-upload assign action* (`po_lsp_assignments`), whereas the spec wants it as a *PO-upload field* (`allocated_forwarder_id`). Must reconcile (see Q below). Likewise `shipment_orders` vs our `shipments`.

## 4. Answers to spec's "before you build" questions (pre-filled from codebase)
1. Table names → see §3 (adapt all spec SQL: `purchase_order_line_items`, `accounts`+`vendor_relationships`, `shipment_containers`).
2. Doc-gen libs → **already have `exceljs`, `jspdf`, `xlsx`** in `apps/web`. NO Puppeteer. Decision: jsPDF (present, weaker layout) vs add Puppeteer/Playwright HTML→PDF (better invoice fidelity). Recommend HTML→PDF for invoice-grade output.
3. Supabase Storage → **in use** (`shipment-documents` bucket, account-scoped paths, Model 2 work). Reuse same pattern.
4. PO upload upsert → endpoint EXISTS (`purchase-orders/_lib/server/po-upload-actions.ts` + `po-upload-page-actions.ts`, smart-review pattern). **Need to confirm upsert-on-PO-number** (TODO: read it).
5. Generated `STORED` column → **Postgres 17.6 → supported.** CBM as generated column works natively.
6. Existing allocation logic → `po_lsp_assignments` (this session's work). Big overlap — do not duplicate.

## 5. New build vs reuse
- **Reuse/extend:** PO upload (extend), allocation (`po_lsp_assignments`), shipments + `po_shipment_links`, `shipment_containers`, Supabase storage, notifications, carrier panel (`vendor_relationships`), smart-review upload UI.
- **New:** `shipment_execution_details` + `cargo_lines` (forwarder cargo/pallet submission + upload + form), `sli_authorisations`, `generated_documents`, **document generation engine** (CI/PL/SLI → PDF+xlsx), forwarder work-queue + execution-details portal, config tables for customer entities/incoterms.

## 6. Open decisions (need answers before building)
- **D1 — shipment_orders vs shipments:** create the new first-class `shipment_orders` entity (per spec, future non-PO shipments) OR map onto existing `shipments`? (Recommend: thin new `shipment_orders` to honour the standard + future-proofing, linked to `shipments` for tracking.)
- **D2 — allocation reconciliation:** keep allocation as `po_lsp_assignments` (accept/decline flow) and treat `allocated_forwarder_id` as a denormalised pointer, OR move allocation onto the PO/shipment_order row? How does the accept/decline lifecycle fit the spec's OPEN→CONFIRMED?
- **D3 — PDF engine:** jsPDF vs Puppeteer/Playwright HTML→PDF.
- **D4 — customer/forwarder portal:** which existing routes host the forwarder "execution details" + "work queue"? (We have `assigned-pos` for LSPs already — natural home.)
- **D5 — config tables:** model customer entity address-book + incoterms + consignment/HS reference as new config tables (multi-tenant) vs reuse existing.
- **D6 — scope/sequence:** spec is a 12-week plan. Confirm we do Phase 1 in the spec's order (schema → PO upload → execution details → doc gen → distribution), and which 🔵 schema-only items to migrate now.

## 7. What ELSE we likely need (gaps beyond the spec text)
- Supplier master (CI lines reference Supplier per line — `Wuxi Longma`, `Ezidone`); spec assumes "registered supplier" exists.
- Chinese customs declaration columns on the packing list (序号/申报要素/计量单位) — sample includes them; decide if Trizel PL output must reproduce them (China-export specific → config per origin country).
- HS/HTS code reference + UoM list as config.
- Multi-currency + totals rollups on CI; pallet rollups on PL (spec has the rules).
- RLS for all new tables (account-scoped, party-aware like Model 2).
- Idempotent re-generation + document versioning (`superseded_by` already in `generated_documents`).

## 8. PO vs Shipment Order — discussion (2026-06-17)
**Difference:**
- **PO = Business Intent / procurement** — what was ordered + where. Customer-owned. SKUs, qty, unit price, supplier, HS/COO, store, currency.
- **Shipment Order = Execution Reality / consignment** — the physical unit a forwarder books, packs, documents. Allocated forwarder, routing, parties, cargo/pallets, CI/PL/SLI. Lifecycle OPEN→CONFIRMED→DOCS→IN_TRANSIT→DELIVERED.

**M:N is real and proven by the Lovisa files:** `LOV33834` → `40'GP 1` + `40'GP 2` (one PO → two shipment orders); `LOV33625` → `20'GP` + `40'GP`. Consolidation (2 POs → 1 SO) = standard freight cost-saving.

**Decision: LSP should work against the Shipment Order, not the raw PO.** The LSP `assigned-pos` view evolves into a "Shipment Orders" work queue (each SO references its PO(s)). Execution Details + cargo + documents attach to the SO.

**M:N handled at two levels:** header junction (`po_shipment_links` / `shipment_order_pos`) for consolidation; line-level (`cargo_lines.po_line_id`) for split (distribute a PO line's qty across SOs). Split/consolidate is an Execution-Reality decision → **forwarder** does it at packing time. Default: 1 PO → 1 SO at allocation.

**Documents generate per Shipment Order** (one CI/PL/SLI per consignment; a consolidated SO lists both POs' lines).

**KEY OPEN DECISION (D1, blocks schema):**
- Option A — **reuse `shipments` as the Shipment Order** (extend + add `shipment_execution_details`/`cargo_lines`). Least duplication; M:N + LSP-sharing + containers already exist. (Recommended for Phase 1.)
- Option B — add a thin new `shipment_orders` entity above `shipments` (stricter Intent/Reality separation, future non-PO shipments).
We have 3 overlapping entities already (`po_lsp_assignments` = allocation, `shipments` = tracking, proposed `shipment_orders`) — must not end with three.

Still to brainstorm next: the LSP "Shipment Order" screen + split/consolidate flow; execution-details capture; document granularity confirmation.
