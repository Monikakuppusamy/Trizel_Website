# Phase 1: Shipment List & Core CRUD - Context

**Gathered:** 2026-02-25
**Status:** Ready for planning

<domain>
## Phase Boundary

Shipment list page with KPI summary cards, phase tabs, unified search, and multi-criteria filtering. Read-only in Phase 1 — no create/edit forms. Shipments enter the system via template upload (Phase 3). Row click navigates to detail page (Phase 2). Both Customer and LSP portals share the same list layout, with LSP showing additional placeholder cards.

**Deferred from original roadmap scope:**
- CORE-04 (create shipment) → Phase 3
- CORE-05 (edit shipment) → Phase 3+
- CORE-06 (duplicate PO validation) → Phase 3+
- CORE-07 (future date validation) → Phase 3+

**Retained:**
- CORE-01 (KPI cards)
- CORE-02 (phase tabs)
- CORE-03 (search)

</domain>

<decisions>
## Implementation Decisions

### KPI Summary Cards
- 4 cards in a horizontal row across the top of the page
- Metrics: Total Active, At Risk, Avg Origin Days, On-Time %
- Cards are display-only — not clickable filters
- Cards update when data changes (reflect current tab/filter state)

### Shipment Data Table
- 9-column data table: PO#, Shipment#, Container, Vessel, Destination, Phase, ETA, Target, Buffer
- Buffer column is color-coded: red (<=7 days), amber (8-14 days), green (15+ days)
- Row click navigates to shipment detail page (Phase 2 builds the destination)
- Server-side pagination (page controls below the table)

### Search Behavior
- Single unified search bar — matches across PO#, shipment#, container number, and vessel name
- Filter-as-you-type with 300ms debounce
- Search queries within the active tab (not across all shipments)
- Clearing search restores full tab results

### Phase Tabs
- Tabs: All Shipments | At Risk | Origin | In Transit | Final Mile
- Default tab on page load: All Shipments

### Filter Panel
- "Filters" button opens a multi-criteria panel
- Filter options: date range, destination, LSP/vendor, buffer status (red/amber/green), vessel name
- Filters combine with active tab and search

### Export Button
- "Export All" button is visible but disabled/placeholder in Phase 1
- Shows "Coming soon" state — full export ships in Phase 5 (PRTL-03)

### Empty States
- Friendly with guidance tone
- Tab with zero shipments: contextual message (e.g., "No at-risk shipments — all shipments are on track.")
- Search with no results: helpful hint (e.g., "No results for 'XYZ' — try a different search term.")

### LSP Portal Differences
- LSP portal shows Upload zone + Email processing card above the table
- These cards are visible but disabled in Phase 1 with "Coming soon" badges
- Upload/email functionality ships in Phase 3

### Claude's Discretion
- Loading skeleton design and transitions
- Exact spacing, typography, and color palette
- Table sort behavior (which columns sortable, default sort order)
- Pagination page size (25 or 50 rows)
- Filter panel animation and layout
- Mobile/responsive behavior

</decisions>

<specifics>
## Specific Ideas

- All UI decisions are based on the approved wireframe: `trizel-shipment-wireframe-all.html`
- Buffer column color coding is a key visual indicator — red/amber/green must be immediately scannable
- LSP portal and Customer portal share the same core list layout — LSP adds upload/email cards on top

</specifics>

<deferred>
## Deferred Ideas

- Create shipment form (CORE-04) — deferred to Phase 3 (data ingestion via template upload)
- Edit shipment fields (CORE-05) — deferred to Phase 3+
- Duplicate PO validation (CORE-06) — deferred to Phase 3+ (no creation in Phase 1)
- Future order date validation (CORE-07) — deferred to Phase 3+ (no creation in Phase 1)
- Export functionality — deferred to Phase 5 (PRTL-03)

</deferred>

---

*Phase: 01-shipment-list-core-crud*
*Context gathered: 2026-02-25*
