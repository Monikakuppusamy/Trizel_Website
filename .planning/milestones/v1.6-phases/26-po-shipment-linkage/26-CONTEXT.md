# Phase 26: PO-Shipment Linkage - Context

**Gathered:** 2026-03-29
**Status:** Ready for planning

<domain>
## Phase Boundary

Connect saved POs to shipments with M:N relationship. Replace free-text PO number input in create-shipment dialog with autocomplete. Create PO detail page showing linked shipments with manual link/unlink capability.

</domain>

<decisions>
## Implementation Decisions

### Data model — junction table
- **D-01:** Create `po_shipment_links` junction table for M:N relationships between POs and shipments
- **D-02:** No FK on `shipments` table — all PO-shipment relationships go through the junction table only
- **D-03:** Keep `shipments.po_number` VARCHAR(50) as denormalized field for template-upload compatibility (forwarder uploads with raw PO numbers that may not match existing POs)
- **D-04:** Drop `UNIQUE(account_id, po_number)` constraint on shipments — it blocks split-container scenarios where one PO ships across multiple shipments

### Autocomplete UX — create shipment dialog
- **D-05:** Replace the plain `<Input>` for PO number with a Combobox component
- **D-06:** Search scope: active POs only (status = `active`), scoped to current account
- **D-07:** Result display per item: PO# + supplier + destination (e.g., "LOV32306 — Yihe Clothing — Melbourne DC")
- **D-08:** Allow free-text fallback — user can type a PO number that doesn't match any existing PO (template-upload compatibility)
- **D-09:** When user picks a PO from autocomplete: populate `po_number` field AND create a `po_shipment_links` record. When free-text: only populate `po_number`, no junction record

### PO detail page
- **D-10:** New route at `/purchase-orders/[id]` — distinct from existing `/purchase-orders/[id]/review`
- **D-11:** Shipments panel shows: shipment number, status, ETA, container count — read-only display
- **D-12:** Manual "Link Shipment" button — lets users search existing shipments and connect them retroactively (useful for shipments created before PO was uploaded, or via template upload)
- **D-13:** Unlink action to remove a PO-shipment link

### Multi-shipment behavior
- **D-14:** One PO can link to many shipments (split containers across multiple shipments)
- **D-15:** One shipment can link to many POs (consolidated shipments carrying goods from multiple POs)

### Claude's Discretion
- Junction table column names and indexes
- Combobox debounce timing and minimum search characters
- PO detail page layout — tab-based vs section-based
- Shipment search UX in the manual link flow
- RLS policies on `po_shipment_links` (follow existing patterns using `has_role_on_account`)

</decisions>

<specifics>
## Specific Ideas

- Autocomplete results format: "LOV32306 — Yihe Clothing — Melbourne DC" (PO# + supplier + destination)
- The existing `shipments.po_number` field is NOT removed — it stays as a denormalized text field for backward compatibility with forwarder template uploads
- Review page (`/[id]/review`) remains unchanged — the new detail page is a separate route
- `po_shipment_links` junction table follows the M:N pattern, not a simple FK

</specifics>

<canonical_refs>
## Canonical References

### PO Intake Spec
- `.planning/GSD_PO_Intake_Module.md` — Full PO intake module spec including LINK requirements (LINK-01 through LINK-03)
- `.planning/REQUIREMENTS.md` — Master requirements list

### Prior Phase Context
- `.planning/phases/24-data-model-storage/24-CONTEXT.md` — PO data model decisions (table schema, status enum, storage bucket, unique constraints)
- `.planning/phases/25-ai-assisted-extraction/25-CONTEXT.md` — Extraction and review screen decisions (SheetJS extraction, confidence scoring, save flow)

### Existing Schema Files
- `apps/web/supabase/schemas/70-purchase-orders-core.sql` — purchase_orders table definition
- `apps/web/supabase/schemas/63-shipment-tracking-core.sql` — shipments table with po_number field and UNIQUE constraint to drop

### Existing UI Components
- `apps/web/app/home/[account]/shipments/_components/create-shipment-dialog.tsx` — Current create-shipment form with free-text po_number input (lines 37-49 for schema, lines 126-143 for PO number field)
- `apps/web/app/home/[account]/purchase-orders/_components/po-list-client.tsx` — PO list page
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-queries.ts` — PO query functions (reusable for autocomplete endpoint)

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `po-queries.ts` — Has PO fetching functions scoped by account, can be extended for autocomplete search
- `po-status-badge.tsx` — Status badge component for PO status display
- `po-table.tsx` — PO table component patterns
- `create-shipment-dialog.tsx` — Current dialog to modify (replace Input with Combobox)

### Established Patterns
- Shipment creation uses `enhanceAction` server action pattern with Zod validation
- PO queries use `getSupabaseServerClient()` with RLS
- Combobox/autocomplete: check if `@kit/ui` has a Combobox or use Shadcn Command component
- Forms use `react-hook-form` + `zodResolver`

### Integration Points
- `create-shipment-dialog.tsx` — PO number input field replacement
- `shipment-actions.ts` / `shipment-mutations.ts` — Need to create junction record when PO is selected
- New PO detail page route at `/purchase-orders/[id]/page.tsx`
- New `po_shipment_links` table with RLS policies
- Migration to drop `UNIQUE(account_id, po_number)` on shipments

</code_context>

<deferred>
## Deferred Ideas

- Local pick PO scope — deferred per Chris, does not block this phase
- PO status transitions triggered by shipment events (e.g., auto-set PO to `shipped` when linked shipment departs) — future phase
- Bulk link/unlink operations — not needed for initial implementation

</deferred>

---

*Phase: 26-po-shipment-linkage*
*Context gathered: 2026-03-29*
