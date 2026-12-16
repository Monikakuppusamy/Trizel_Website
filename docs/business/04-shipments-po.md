# Shipments & Purchase Orders

Track every shipment from order placement to empty-container return in one place, with at-risk
flagging that surfaces delays before they become problems — and the purchase orders that shipments
fulfil. This doc covers the shipment hierarchy, milestones, at-risk logic, the PO module, and how POs
link to shipments.

**Last reviewed:** 2026-11-24 (TRZ-460: links the LSP party-role note; before that 2026-11-23 TRZ-526: the shipment email-address card is hidden while email ingestion is off; before that 2026-08-06)

> Prerequisite: [Accounts & RBAC](./01-accounts-rbac.md).
> Feature code: `apps/web/app/home/[account]/shipments/` and `.../purchase-orders/` (LSP read-only
> view: `.../assigned-pos/`). This is the "Lovisa/CEVA" track — Lovisa Holdings (shipper) is the
> primary customer.

---

## 1. What this module does

- **Shipments:** ocean-freight (FCL) tracking through a **14-milestone lifecycle**, organised in a
  hierarchy (MBL → HBL → Container → PO), with KPIs, at-risk flagging, document management, and
  CSV/Excel/email ingestion.
- **Purchase orders:** the orders a shipment fulfils. Bulk Excel upload, a status lifecycle, and
  **linking** to shipments (a PO can span multiple shipments and vice versa).

**Core value:** a customer sees the full journey of every order and gets warned about delays early.

---

## 2. Who does what

| Actor | Role(s) | What they do |
|-------|---------|--------------|
| **Shipper** (owner) | `owner`, `shipper_account_manager`, `shipper_operations_coordinator` | Upload shipments & POs, manage milestones, resolve unmatched POs, configure risk benchmarks, export. |
| **LSP** (assigned vendor) | `lsp_*` | View shipments shared with them, upload documents, submit shipment data; see assigned POs. |
| **Read-only** | `member`, `vendor`, `*_viewer` | View shipments/POs (`shipments.view`, `purchase_orders.view`). |

Permission gates: `shipments.view` / `.manage` / `.admin`, `purchase_orders.view` / `.manage`.
Cross-account visibility (LSP sees a shipper's shipment) is granted through `vendor_relationships`
and enforced in RLS. See [RBAC](./01-accounts-rbac.md#5-who-can-do-what-role--capability-matrix).
A PO and a shipment each have one LSP and no origin or destination role: see
[LSP party roles](./10-lsp-party-roles.md).

---

## 3. The shipment hierarchy & milestones

```
Master Bill (MBL)  ── vessel-level: carrier, vessel, voyage, route, ETD/ATD/ETA/ATA
   └── House Bill (HBL) = a "shipment"  ── one row per HBL
         └── Container  ── physical milestones (empty pickup, loading, gate-in)
               └── Purchase Order(s)  ── M:N: a PO can span containers/shipments and vice versa
```

| Level | Table | Meaning |
|-------|-------|---------|
| **MBL** | `master_bills` | Master bill of lading; vessel milestones inherited down. Status auto-derived (`pending`/`departed`/`arrived`/`closed`) by trigger. |
| **HBL / shipment** | `shipments` | One row per house bill. Carries the 14 milestone dates, status, phase, PO link, risk fields. |
| **Container** | `shipment_containers` | FCL containers with their own physical milestones. |
| **PO link** | `po_shipment_links` | M:N junction to `purchase_orders`. |

**The 14 milestones** (date fields on `shipments`): order placement (the NOT-NULL anchor) → booking →
empty pickup → container loading → gate-in → ETD → ATD → ETA → ATA → customs clearance → target
delivery (system-calculated) → actual delivery → empty return.

**Status & phase:** `shipment_status` (`created → booked → in_transit → arrived → customs →
delivered → completed`, plus `cancelled`); `shipment_phase` (`origin → in_transit → final_mile`).
Both are auto-derived from which milestones are filled.

---

## 4. How shipments enter the system

Three paths, all funnelling into one shared parse→confirm core (`shipment-upload-core.ts`), grouped
by **HBL** (multiple CSV rows sharing an HBL = one shipment with many containers/POs):

1. **Manual CSV/XLSX upload** — a 17-column template (`po_number` and HBL required; milestone dates;
   ports). Existing shipments are matched by **HBL** (not PO). Download the template from the UI.
2. **Email ingestion** — forward a CSV/XLSX to **`shipment+<team-slug>@<ingest-domain>`**. **Gated by
   the `enableShipmentEmailIngestion` feature flag (off by default)**; when off the cron no-ops and
   the Shipments page hides the email-address card (it showed "Coming Soon" until TRZ-526). Sender must be allow-listed (account member or linked-LSP
   contact). Policy: import valid rows, report the rest; reply with an annotated attachment.
3. **Direct create** — single shipment via the create form.

On confirm, the system creates/updates shipments, resolves the MBL, links POs, adds containers, and
recalculates phase/status and the target-delivery date.

---

## 5. "At Risk" — how it works (important)

At-risk is computed **live** in the shipment list/KPIs — the older stored-flag engine is **frozen**.

- **Buffer days** = `target_delivery_date − ETA`. Positive = slack; negative = ETA is past target.
- **Tier** (`computeAtRiskTier`): delivered/completed → *on time*; buffer < 0 → **delayed**;
  0 ≤ buffer < **7 days** → **at risk**; buffer ≥ 7 → *on time*. The 7-day threshold is currently
  **hardcoded** (`AT_RISK_THRESHOLD_DAYS`).
- **Target delivery date** is still computed by the risk engine:
  `order_placement_date + origin_days + (p2p_days) + destination_days` (per-account benchmarks in
  `shipment_lead_time_config`).

> **Known divergence (tech debt):** the shipment **list and KPIs** use the live calculation, but the
> **hierarchy view, MBL detail, and exports** still read the old frozen `is_at_risk` column — so those
> surfaces currently show nothing at-risk. If someone asks "why doesn't the hierarchy flag risk," this
> is why (`risk-engine.ts` has the at-risk blocks commented out).

A separate **Buffer Status** filter (red ≤7 / amber 8–14 / green 15+) is a distinct concept from the
At Risk tier.

---

## 6. Purchase Orders

**Data model:** `purchase_orders` (unique `po_number` per account, system-owned `revision_number`,
store name/number, country, `po_type` = `ex_china`/`local_pick`, status) with
`purchase_order_line_items` (item no, description, qty, supplier, prices).

**Status lifecycle:** `po_status` = `draft → active → shipped → closed`.

**List page:** filtering, search (partial `po_number`), sorting and paging all run **in Postgres**,
50 rows per page. Filter, search and page state live in the URL (`?status=&po_type=&store=&country=
&date_from=&date_to=&q=&page=`), so a filtered view is shareable and the back button works; the
server component re-queries whenever that URL changes. Ordering is `created_at desc` with `id desc`
as a tiebreaker — bulk uploads write many rows in one transaction sharing a `created_at`, and
without the tiebreaker those ties reorder per query, so a row could appear on two pages or none.
The four stat cards are **account-wide counts** (`count: 'exact', head: true` per status) and
deliberately ignore the active filters — they describe the account, the list describes the filter.

> Bulk-select on the list selects the current page only. The per-PO assignability map
> (`getAssignableVendorsForPos`) is still fetched account-wide and unpaginated, so it inherits
> Supabase's 1000-row ceiling on accounts above that size — vendor cells degrade to "—" past it.

**Bulk upload** (`purchase-orders/upload`): an XLSX template (14 input columns) parsed by a pipeline
(`extractPoRows → validateRow → groupByPoNumber → parsePoUpload`), previewed grouped-by-PO with
inline per-row errors, then saved via the `confirm_po_upload_one` RPC — an **upsert keyed on
`(account_id, po_number)`** with a row lock, a monotonic revision counter, and **additive line-item
merge** (re-upload appends new items, preserves existing). Each upload records a
`po_upload_history` row.

---

## 7. PO ↔ shipment linking

A shipment references a PO; the link status tells you how confident that reference is
(`shipment_po_link_status`):

| Status | Meaning |
|--------|---------|
| **matched** | The shipment's `po_number` resolves to a real PO on file. |
| **unmatched** | The forwarder submitted a PO reference that isn't on file yet (raw value kept in `raw_po_reference`). |
| **no_po** | No PO reference at all. |

- **Auto-link:** a DB trigger (`kit.trg_purchase_orders_auto_link_shipments`) links shipments when a
  matching PO is uploaded — both existing `po_number` matches and `unmatched` shipments whose
  `raw_po_reference` normalises to the new PO (with an ambiguity guard). Normalisation
  (`kit.normalize_po_number` = upper+trim) has a **TS twin** (`normalizePoNumber`) that must stay in
  lockstep.
- **Manual resolution:** the shipper-only **Unmatched POs** page (`shipments/unmatched-pos`) lists
  `unmatched`/`no_po` shipments and lets a user assign the correct PO (`resolvePoMapping` →
  `kit.apply_po_mapping`, which sets the PO, flips status to `matched`, and creates the link).
- **Visibility:** by default the main shipment list **hides** `unmatched` shipments
  (`hideUnmatchedPoShipments` flag, on by default) — they still appear on the Unmatched POs page.

---

## 8. Documents & LSP visibility

Shipment documents (`shipment_documents`) attach polymorphically to an HBL or container, are
versioned (active/superseded/deleted, one active per entity+type), and stored in a private bucket
scoped by `account_id`. A **`visible_to_lsp`** flag controls whether a linked LSP can see (and
download) a document — enforced in both table RLS and the storage download policy. The shipper owner
sees everything; the LSP sees only docs marked visible.

Document types: 6 standard + 4 optional + custom; formats PDF/JPG/PNG/TIFF up to 20 MB.

---

## 9. Rules & gotchas

- **FCL ocean freight only** for now (no LCL, no air/rail). Template-based ingestion (no forwarder
  API).
- **Shipments group by HBL**, not PO (a PO can split across containers/shipments; the old unique
  `(account_id, po_number)` was dropped).
- **At-risk divergence** — list/KPIs live, hierarchy/MBL/export stale (see §5).
- **PO normalisation has two implementations** (SQL + TS) that must match.
- **Email ingestion is off by default** and per-environment domain-isolated in the webhook.
- **`order_placement_date` is the NOT-NULL anchor** for the whole milestone/target-date calculation.

---

## Key files & references

- Shipments: `apps/web/app/home/[account]/shipments/` — parse/confirm `_lib/server/shipment-upload-core.ts`,
  queries/KPIs `_lib/server/shipment-queries.ts`, risk `_lib/server/risk-engine.ts` + live calc
  `_lib/shipment-utils.ts`, mapping `_lib/server/mapping-actions.ts`, documents
  `_lib/server/document-actions.ts`, email `_lib/server/shipment-email-processor.service.ts`.
- Purchase orders: `apps/web/app/home/[account]/purchase-orders/` — upload
  `_lib/server/po-upload-actions.ts`, actions `_lib/server/po-actions.ts`, assignment
  `_lib/server/po-assignment-actions.ts`.
- Crons/webhooks: `apps/web/app/api/cron/process-shipment-emails/`, `apps/web/app/api/email/ingest/`.
- Tables: `shipments`, `shipment_containers`, `master_bills`, `shipment_documents`,
  `shipment_eta_history`, `shipment_audit_log`, `shipment_lead_time_config`, `purchase_orders`,
  `purchase_order_line_items`, `po_shipment_links`, `po_lsp_assignments`, `po_upload_history` → see
  [Data model](../database/01-data-model.md).
- History/roadmap: `.planning/` (the GSD milestone workflow for this track).

**Related:** [Rate cards](./02-rate-cards.md) · [Invoice audit](./03-invoice-audit.md) ·
[Accounts & RBAC](./01-accounts-rbac.md)
