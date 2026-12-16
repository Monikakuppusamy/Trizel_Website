# Phase 8: Shipment List Enhancements - Context

**Gathered:** 2026-03-07
**Status:** Ready for planning

<domain>
## Phase Boundary

Add MBL # column to shipment table and replace existing search bar with global hierarchy search. Users can see MBL relationships and search across all hierarchy levels (MBL/HBL/Container/PO) from the shipment list page. No new detail pages — those are Phases 9-11.

</domain>

<decisions>
## Implementation Decisions

### Table Columns (exact order, non-negotiable)
- Column order: PO # | Shipment # (HBL) | MBL # | Container | Destination | Status | Phase | ETD | ETA | At Risk | Buffer
- Grid template: 110px 120px 140px 110px 100px 85px 80px 90px 90px 70px 50px
- **Drop Target column** — wireframe excludes it, keep Buffer only
- **Rename header** "Shipment #" to "Shipment # (HBL)" for clarity
- New MBL # column: purple text (#a78bfa), monospace font, links to MBL detail page
- Unlinked shipments show "--" in MBL # column
- Status column uses StatusPill component (Badge with variant)
- Phase column uses plain colored text (not badge)

### MBL Column Data Source
- **JOIN in list query** — extend existing shipment list query to LEFT JOIN master_bills, return mbl_number + master_bill_id as 2 new fields on ShipmentListItem
- **Click behavior**: stopPropagation on MBL link — clicking MBL # navigates to MBL detail, clicking anywhere else navigates to HBL detail

### Global Search (Unified Search Bar)
- **Replaces existing ShipmentSearchBar** entirely — the inline bar becomes the global search trigger
- **Cmd+K focuses the inline bar** (not a separate overlay) — single search surface, keyboard accessible
- **Dropdown only** — typing shows entity results in dropdown, table below is NOT filtered. Search = navigation, tabs = filtering
- All search results always navigate to the entity's detail page (even HBLs)
- Uses existing `globalHierarchySearch()` from Phase 7 via a server action wrapper
- Minimum 2 characters before results appear (matches existing MIN_QUERY_LENGTH)

### Search Dropdown Visual (from wireframe)
- Results grouped by entity type (MBL, HBL, Container, PO) with EntityTag badges
- EntityTag colors: MBL=purple, HBL=blue, Container=gray, PO=green (locked in Phase 7)
- Each result shows: EntityTag + reference number + description/subtitle + StatusPill + arrow
- Placeholder: "Search by PO #, shipment #, MBL #, or container..."

### Search Interaction
- **Simple keyboard navigation**: Arrow keys move highlight, Enter navigates to selected result, Esc closes dropdown
- No group cycling (Tab between groups) — flat list navigation only
- **Empty until typing** — palette opens with just input and placeholder, results appear after 2+ characters
- **No-results state**: "No results found" + hint: "Try searching by MBL #, shipment #, container #, or PO #"
- Debounce: 300ms (match existing debounce timing)

### Dark Theme (App-Wide)
- **App-wide dark theme via CSS variables** — update dark theme CSS vars in globals.css
  - --background: #0c0c0c
  - --card: #161616
  - --border: #2a2a2a
  - Row hover: #1c1c1c
- Force `class="dark"` as default, but **keep theme toggle** functional (default dark, user can switch to light)
- Shadcn semantic classes automatically resolve to dark colors — no hard-coded hex in components
- **Table header styling scoped to shipment table only**: uppercase, 11px, #888 text, letter-spacing: 0.3px

### Layout Elements (from wireframe)
- Tabs: All Shipments | At Risk | Origin | In Transit | Final Mile
- Filters bar: Filters pill below search
- Action buttons: Upload Template | + Create Shipment | Export
- KPI cards (4): Total Active, At Risk, Avg Origin Days, On-Time %
- All existing tab filtering, KPI cards, export functionality must work without regression

### Claude's Discretion
- Debounce implementation details for search dropdown
- Loading spinner/skeleton while search results load
- Exact dropdown positioning and max-height/scroll behavior
- Whether to use cmdk library or custom dropdown component
- StatusPill component implementation (reuse Badge or create new)
- Transition/animation for dropdown appearance
- How to handle the search action wrapper (server action vs API route)

</decisions>

<specifics>
## Specific Ideas

- MBL values always purple (#a78bfa) + monospace throughout the app — this is a design language decision, not just for the table
- "Follow the wireframe exactly. No deviations." — treat wireframe column order, grid template, and styling rules as locked specs
- Search dropdown should feel responsive — no perceived lag between typing and results
- Existing ShipmentSearchBar component gets replaced, not wrapped — clean replacement

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `hierarchy-search.ts`: `globalHierarchySearch(query, accountId, accountSlug)` — returns `HierarchySearchResult[]` with type, label, subtitle, badgeColor, href. Ready to consume.
- `shipment-search-bar.tsx`: Current inline search with debounce — will be replaced by new unified search component
- `shipment-table.tsx`: Current table with 11 columns — needs MBL # column added, Target column removed, header renamed
- `shipment-queries.ts`: `ShipmentListItem` type and `getShipments()` query — needs LEFT JOIN to master_bills for mbl_number + master_bill_id
- `shipment-dashboard.tsx`: Orchestrates search, tabs, table, KPIs, filters — search state management lives here
- `shipment-utils.ts`: Badge colors for entity types already defined in Phase 7 constants

### Established Patterns
- Server components fetch data, pass as props to client components
- `'use client'` directive on interactive components
- `enhanceAction` for server actions with Zod schemas
- Debounced search with 300ms delay (existing ShipmentSearchBar)
- `fetchShipmentsAction` for server-side data fetching with tab/filter params

### Integration Points
- `shipment-queries.ts`: Add LEFT JOIN to master_bills in getShipments query
- `ShipmentListItem` type: Add `mbl_number: string | null` and `master_bill_id: string | null`
- `shipment-dashboard.tsx`: Replace ShipmentSearchBar with new GlobalSearchBar component
- `shipment-table.tsx`: Add MBL # column, remove Target column, update column order
- `globals.css`: Update dark theme CSS variables for app-wide dark mode
- Root layout or theme provider: Set dark as default theme

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 08-shipment-list-enhancements*
*Context gathered: 2026-03-07*
