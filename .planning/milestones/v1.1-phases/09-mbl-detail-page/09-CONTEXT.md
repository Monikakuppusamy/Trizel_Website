# Phase 9: MBL Detail Page - Context

**Gathered:** 2026-03-08
**Status:** Ready for planning

<domain>
## Phase Boundary

Users can view a complete MBL overview with vessel timeline, all linked HBLs, and container summary. This is a read-only drill-down page — no edit actions. ETA Change History belongs on HBL/Container detail (Phases 10-11), not here.

</domain>

<decisions>
## Implementation Decisions

### URL & Route
- Route: `/home/[account]/shipments/mbl/[mbl_number]`
- Navigated from clicking any MBL # in the shipment list (purple monospace text, already clickable from Phase 8)
- Lookup MBL by mbl_number (not UUID) since that's what's displayed and linked

### Page Structure (top to bottom)
1. **Breadcrumb + Back link** — Home > Acme Logistics > Shipments > MAEU2602SHA001 + "← Back to Shipments" link above the header card
2. **MBL Header Card** — dark card (#161616) with MBL details
3. **Milestone Stepper Card** — vertical stepper with 4 vessel milestones
4. **House Bills of Lading table** — card with linked HBLs
5. **Containers table** — card with all containers across linked HBLs

### MBL Header Card
- Large MBL number (24px bold white), carrier name, status pill (top-right)
- Second row: VESSEL, VOYAGE, route (e.g., SHA → MEL via SGP), HBL count, container count, PO count — all as labelled data points
- MBL number displayed in white (not purple) when it's the page title/header

### Milestone Stepper
- "In Transit" phase badge (or appropriate phase label based on status)
- Vertical stepper with 4 milestones: ETD, ATD, ETA, ATA
- Dates pulled from master_bills table
- No edit capability on this page — milestones are view-only here (edited via HBL/Container pages)
- No pencil icons on this page

### House Bills of Lading Table
- Card with count badge (blue "3" style)
- Each row: HBL EntityTag + HBL number (blue mono), forwarder name, container count, PO count, status pill, At Risk pill if applicable, → arrow
- Clickable → navigates to HBL detail (`/home/[account]/shipments/[hbl_id]`)
- At Risk rows have red background tint
- Empty state when no HBLs linked

### Containers Table
- Card with count badge (orange "5" style)
- Columns: Container #, Type (40HC/20GP), HBL (truncated, blue), Gate-In date, Loading date, Seal #, Status
- Monospace font for container numbers
- Clickable rows → navigate to Container detail page (`/home/[account]/shipments/container/[container_id]`, built in Phase 11)
- Containers come from all linked HBLs (flat list, not grouped by HBL)

### Design Rules
- Dark theme exactly as wireframe: #161616 cards, #2a2a2a borders, #0c0c0c bg
- MBL number always purple (#a78bfa) in any reference outside the header (e.g., breadcrumb)
- EntityTag components for MBL/HBL/Container labels (same component pattern as existing codebase)
- StatusPill component for all status badges
- LSPs have full edit access at all hierarchy levels (Nagi confirmed) — no read-only restriction
- But no edit actions on this page — it's a drill-down view only

### Exclusions (explicitly out of scope)
- No ETA Change History table — belongs on HBL/Container detail (Phases 10-11)
- No edit dialogs or edit buttons on MBL detail page
- No audit log tab

### Claude's Discretion
- Server component vs client component split (likely server page + client detail component)
- Exact stepper styling (follow existing MilestoneTimeline patterns where applicable)
- How to resolve mbl_number to MBL ID for data fetching (query by mbl_number + account_id)
- Empty state designs for zero HBLs or zero containers
- Loading/error state handling
- Whether to add a new page.tsx route or use catch-all

</decisions>

<specifics>
## Specific Ideas

- "Follow the wireframe exactly" — header card layout, table columns, stepper style are locked specs
- Container detail links go to `/home/[account]/shipments/container/[container_id]` — this route won't exist until Phase 11, but the links should be wired up (will 404 until then, that's fine)
- HBL detail links go to existing shipment detail page — already works from Phase 8
- Count badges: HBL count in blue, container count in orange, PO count can be green (matching entity badge colors)
- Route uses mbl_number in URL (not UUID) for human-readable URLs matching how MBL numbers appear in the UI

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `mbl-queries.ts`: `getMasterBill(id, accountId)` returns `MasterBillDetail` with linked_hbls, linked_containers, eta_history, audit_log — ready to consume
- `shipment-detail-header.tsx`: Header card pattern with status badge, metadata row, container section — adapt for MBL
- `milestone-timeline.tsx`: Vertical timeline with phase groups, status dots, pencil edit — adapt stepper (but simpler: 4 milestones, no edit)
- `shipment-utils.ts`: `ENTITY_BADGE_COLORS`, `formatStatus()`, badge color constants
- `global-search-bar.tsx`: EntityTag component for MBL/HBL/Container badges — reuse directly
- `shipment-detail-queries.ts`: `MilestoneItem` type and `MILESTONES_CONFIG` — reference pattern for vessel milestone config

### Established Patterns
- Server page fetches data, passes to client component (shipment detail page pattern)
- `getSupabaseServerClient()` + account slug → account ID lookup
- Permission check via membership role query (but not needed here — no edit actions)
- `ArrowLeft` back link + `AppBreadcrumbs` for page header
- `Card`/`CardContent` from @kit/ui for sections
- `Badge` from @kit/ui for status pills

### Integration Points
- New route: `apps/web/app/home/[account]/shipments/mbl/[mblNumber]/page.tsx`
- New component(s): `_components/mbl-detail.tsx` (or similar) in the mbl route directory
- Existing `mbl-queries.ts`: May need a `getMasterBillByNumber(mblNumber, accountId)` variant since route uses mbl_number not UUID
- Phase 8 MBL column links: Already point to `/home/${accountSlug}/shipments/mbl/${mblNumber}` — verify this matches
- Container detail links: Wire to `/home/[account]/shipments/container/[containerId]` (Phase 11 route)

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 09-mbl-detail-page*
*Context gathered: 2026-03-08*
