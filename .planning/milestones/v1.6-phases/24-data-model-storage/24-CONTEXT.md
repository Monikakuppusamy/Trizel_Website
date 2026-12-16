# Phase 24: Data Model & Storage - Context

**Gathered:** 2026-03-28
**Status:** Ready for planning

<domain>
## Phase Boundary

PO data foundation — `purchase_orders` and `purchase_order_line_items` tables with RLS, a `po-documents` storage bucket for raw Excel files, and a basic list page showing uploaded POs. No AI extraction, no shipment linkage, no status management beyond Draft.

</domain>

<decisions>
## Implementation Decisions

### Navigation
- **D-01:** Purchase Orders is a top-level sidebar item at `/home/[account]/purchase-orders/` — same level as Shipments, Invoices
- **D-02:** Sidebar order: Dashboard > Purchase Orders > Shipments (chronological workflow — POs come before shipments)
- **D-03:** All team members can view POs; upload restricted to Owner/Admin via permission check
- **D-04:** Customer accounts only for Phase 24 — LSP accounts do not see POs yet

### Upload & List UX
- **D-05:** Upload triggered by button on list page that opens a dialog/sheet with file drop zone (no dedicated upload route)
- **D-06:** Multiple file uploads allowed in one dialog session. Each file creates one Draft PO record
- **D-07:** Multi-PO parsing within a single file is Phase 25 work — Phase 24 keeps it 1 file = 1 Draft PO
- **D-08:** After upload, PO record created in Draft status with filename only — no manual field entry required in Phase 24
- **D-09:** List columns: PO#, Store, Country, Status, Upload Date, PO Type, Line Item Count (richer than minimal DATA-04 requirement)
- **D-10:** No filtering/search on list in Phase 24 — that's Phase 27

### Storage
- **D-11:** New `po-documents` private storage bucket — separate from `shipment-documents`
- **D-12:** Account_id path isolation (same pattern as shipment-documents bucket)
- **D-13:** Accepted file types: `.xlsx` and `.xls` only (Excel only, PDF out of scope per v1.6 constraints)
- **D-14:** File size limit: 10MB (Lovisa POs typically under 1MB, 10MB gives headroom)

### Schema
- **D-15:** PO status as database enum with all values upfront: `draft`, `active`, `shipped`, `closed` — Phase 24 only uses `draft`
- **D-16:** `po_type` as database enum: `ex_china`, `local_pick`
- **D-17:** Line items `section` field is free text VARCHAR — not enum (Lovisa has 6+ section types, may add more)
- **D-18:** Unique constraint on `(account_id, po_number, revision)` — allows same PO number with different revisions as separate records
- **D-19:** All tables scoped with `account_id` FK + RLS (standard multi-tenant pattern)

### Claude's Discretion
- Index design beyond the unique constraint and FK indexes
- RLS policy naming and structure (follow existing codebase conventions)
- Dialog component choice (Sheet vs Dialog vs custom)
- Empty state design for PO list when no POs exist yet

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### PO Domain Spec
- `.planning/GSD_PO_Intake_Module.md` — Full PO intake spec with Chris Arthur's field descriptions, volume info, and codebase pattern requirements

### Requirements
- `.planning/REQUIREMENTS.md` — DATA-01 through DATA-04 define this phase's requirements

### Existing Patterns to Follow
- `apps/web/supabase/schemas/63-shipment-tracking-core.sql` — Table creation pattern with RLS, timestamps, user tracking
- `apps/web/supabase/schemas/65-shipment-tracking-rls-policies.sql` — RLS policy patterns for account-scoped data
- `apps/web/supabase/schemas/69-shipment-documents-storage.sql` — Storage bucket creation with account_id path isolation
- `apps/web/supabase/schemas/51-inaudit-permissions.sql` — Permission enum extension pattern
- `apps/web/app/home/[account]/shipments/page.tsx` — List page pattern (server component)
- `apps/web/app/home/[account]/shipments/_components/shipment-table.tsx` — Table component pattern
- `apps/web/app/home/[account]/shipments/_components/shipment-empty-state.tsx` — Empty state pattern

### Sidebar Configuration
- `apps/web/app/home/[account]/_components/` — Sidebar navigation components (for adding PO nav item)

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- Shipment table component pattern (DataTable with columns, sorting, pagination)
- Storage upload patterns from shipment-documents (drag-and-drop, file validation)
- Empty state component pattern from shipments
- `enhanceAction` wrapper for server actions with auth + Zod validation
- Team account workspace context for account_id access

### Established Patterns
- Tables use `trigger_set_timestamps` and `trigger_set_user_tracking` triggers
- RLS policies use `has_role_on_account()` and `has_permission()` helper functions
- Storage buckets validate access using `account_id` in path structure
- List pages: server component fetches data, passes to client table component
- Permission enums defined in `51-inaudit-permissions.sql`

### Integration Points
- Sidebar navigation config (add Purchase Orders item before Shipments)
- Team account layout (route accessible under `/home/[account]/`)
- Permission system (may need `purchase_orders.view` and `purchase_orders.manage` permissions)
- Storage bucket registration in schema file

</code_context>

<specifics>
## Specific Ideas

- PO numbers are LOV-prefixed (e.g., `LOV32306`) — consistent format across all regions
- Each PO = one store fitout with 50-150+ line items
- Multiple suppliers per PO (Chan Iang, Wuxi Longma, Zimmerman, Lintel)
- Sections in line items: Joinery, Logo/Signage, Lightbox, Tiling, Acrylics, Back of House
- Volume: ~250 POs/year ex-China, ~50-75 local picks
- Peak seasons: Sep/Oct (Christmas) and EOFY (Mar/Apr)

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 24-data-model-storage*
*Context gathered: 2026-03-28*
