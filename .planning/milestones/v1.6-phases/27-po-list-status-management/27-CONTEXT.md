# Phase 27: PO List & Status Management - Context

**Gathered:** 2026-03-29
**Status:** Ready for planning

<domain>
## Phase Boundary

POs get a full managed lifecycle — status transitions, filtering/search on the list page, full line item detail view grouped by section, and an audit trail for all status changes and header field edits. This phase enhances the existing PO list page (Phase 24) and PO detail page (Phase 26) with the remaining MGMT-01 through MGMT-04 requirements.

</domain>

<decisions>
## Implementation Decisions

### Status Lifecycle (MGMT-01)
- **D-01:** Status transitions: draft→active (via Save on review — already built), active→shipped (manual), active→closed (manual), shipped→closed (manual). No reverse transitions — closed is terminal.
- **D-02:** Status change triggered via dropdown on the status badge — click badge opens dropdown showing only valid next states.
- **D-03:** All status transitions require a simple confirmation dialog: "Change status from [current] to [next]?" with Cancel/Confirm buttons.
- **D-04:** No approval workflow needed — Lovisa context is ~250 POs/year, small team, Property team uploads directly.

### Filter & Search (MGMT-02)
- **D-05:** Client-side filtering — load all POs once, filter in-browser. Works well for ~250 records and consistent with current PO list which loads all at once.
- **D-06:** Filter panel: collapsible panel (reference: `shipment-filter-panel.tsx` pattern) with filters for status (multi-select), po_type (ex-China | local pick), store, country, date range (upload date).
- **D-07:** Search bar: always-visible inline input in the toolbar row (next to Upload button). Searches by PO number (prefix match on LOV) and supplier name.
- **D-08:** URL persistence preferred — consistent with shipments pattern. Filter state reflected in URL query params.

### Line Items Display (MGMT-03)
- **D-09:** Collapsible sections on detail page — line items grouped by `section` field with expand/collapse per section. Matches spreadsheet familiarity from Lovisa's Excel POs.
- **D-10:** Section headers show summary totals: section name + item count + total price (e.g., "Joinery (12 items, $45,230)").
- **D-11:** Line items are read-only on the detail page. Editing happens on the review page (`/[id]/review`). Keeps detail page clean and audit-safe.
- **D-12:** Line items section goes below the existing summary card + linked shipments on the detail page.

### Audit Trail (MGMT-04)
- **D-13:** New `po_audit_log` table following the same pattern as `shipment_audit_log`: id, account_id, purchase_order_id, field_name, old_value, new_value, changed_by, change_source, reason, created_at.
- **D-14:** Track status changes (who, when, from→to) and header field edits (when user edits PO number, store, country, etc. on review page and re-saves). Line item edits are NOT individually tracked.
- **D-15:** Audit trail displays as a collapsible section at the bottom of the detail page (below line items). Collapsed by default. Consistent with how documents section works on HBL detail pages.

### Claude's Discretion
- Column widths and responsive breakpoints for the line items table
- Filter panel layout and spacing details
- Audit log entry formatting (timestamp format, user display)
- Whether to add "last updated" or "last status change" column to the PO list table

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### PO Module Spec
- `.planning/GSD_PO_Intake_Module.md` — Full v1.6 PO intake spec with Lovisa context, PO format details, codebase patterns

### Existing PO Code (Phases 24-26)
- `apps/web/app/home/[account]/purchase-orders/page.tsx` — Current PO list server component
- `apps/web/app/home/[account]/purchase-orders/_components/po-list-client.tsx` — Current list client (no filtering)
- `apps/web/app/home/[account]/purchase-orders/_components/po-table.tsx` — Current table component
- `apps/web/app/home/[account]/purchase-orders/_components/po-detail-client.tsx` — Current detail page (summary + linked shipments only)
- `apps/web/app/home/[account]/purchase-orders/_components/po-status-badge.tsx` — Status and type badge components
- `apps/web/app/home/[account]/purchase-orders/_lib/po-schemas.ts` — Zod schemas and types
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-queries.ts` — Server queries
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-actions.ts` — Server actions

### Reference Patterns
- `apps/web/app/home/[account]/shipments/_components/shipment-filter-panel.tsx` — Filter panel pattern to follow
- `apps/web/supabase/schemas/63-shipment-tracking-core.sql` §L135-146 — `shipment_audit_log` table schema (pattern for po_audit_log)
- `apps/web/supabase/schemas/65-shipment-tracking-rls-policies.sql` — RLS policies for audit log

### Requirements
- `.planning/REQUIREMENTS.md` — MGMT-01 through MGMT-04
- `.planning/ROADMAP.md` — Phase 27 success criteria

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `PoStatusBadge` / `PoTypeBadge`: Already render status/type with color coding — extend for dropdown trigger
- `PoTable`: Existing table with all columns — add filter integration
- `PoDetailClient`: Existing detail layout — extend with line items and audit sections
- `shipment-filter-panel.tsx`: Collapsible filter panel with clear-all — adapt for PO filters
- `@kit/ui/table`: Shadcn table components used consistently across the app
- `@kit/ui/select`, `@kit/ui/input`: Filter form components

### Established Patterns
- Server component fetches → client component renders (all PO pages follow this)
- `enhanceAction` for server actions with auth + Zod validation
- RLS via `has_role_on_account(account_id)` for team-scoped data
- `trigger_set_timestamps` and `trigger_set_user_tracking` for created_at/updated_at/created_by/updated_by

### Integration Points
- PO detail page (`/purchase-orders/[id]/page.tsx`): Add line items query + audit log query to parallel fetch
- PO list page (`page.tsx`): Already loads all POs — pass to enhanced client with filter state
- PO review page save action: Instrument with audit log writes for header field changes
- Status change: New server action that validates transition, updates status, writes audit log entry

</code_context>

<specifics>
## Specific Ideas

- Lovisa PO sections include: Joinery, Logo/Signage, Lightbox, Tiling, Acrylics, Back of House — these are the section groupings to expect
- PO numbers follow LOV prefix pattern (e.g., LOV32306) — search should support prefix matching
- ~250 POs/year ex-China, ~50-75 local picks — client-side filtering is appropriate for this volume
- Save = Active is a single-step flow (no draft state for Lovisa) — draft→active transition is already handled by the review save action

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 27-po-list-status-management*
*Context gathered: 2026-03-29*
