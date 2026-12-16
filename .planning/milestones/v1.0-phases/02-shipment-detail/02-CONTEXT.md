# Phase 2: Shipment Detail - Context

**Gathered:** 2026-02-27
**Status:** Ready for planning

<domain>
## Phase Boundary

Users can drill into any shipment from the list and see its full state: milestone timeline, containers, and change history. Detail page is read-only for milestones (editing comes in Phase 3). Container add/remove is in scope. Audit log displays all changes.

</domain>

<decisions>
## Implementation Decisions

### Detail page layout
- Tabbed layout with header card above tabs
- Tabs: Timeline, ETA History, Audit Log (no Containers tab)
- Header card shows rich summary: PO number, shipment number, status badge (read-only, colored by state), origin -> destination, order date, current ETA, container count, assigned LSP, notes preview
- Containers managed from a collapsible section within the header card — always accessible regardless of active tab
- Status badge is read-only — derived from milestones, not manually editable on this page
- Back navigation to shipment list

### Milestone timeline
- Vertical stepper visualization with connected dots/lines
- 13 milestones grouped into 3 phase sections with color-coded headers:
  - **Origin (blue, 7 milestones)**: Order Placement, Booking, Empty Pickup, Container Loading, Gate-In to Port, ETD, ATD
  - **In Transit (amber, 2 milestones)**: ETA, ATA
  - **Final Mile (green, 4 milestones)**: Customs Clearance, Target Delivery, Actual Delivery, Empty Return
- Each milestone row shows: milestone name, date (actual or planned), status icon (complete/pending/at-risk)
- All info visible per row — no expandable detail
- Timeline is read-only in Phase 2 — milestone editing deferred to Phase 3 (DGST-04)

### Audit log
- Data table format with columns: Date, User, Field Changed, Old Value, New Value, Reason
- Chronological order, newest first
- No filtering — simple table view
- Load more pagination: show last 20 entries, "Load more" button at bottom
- System-generated changes visually distinct from user changes (System badge or different styling)

### Claude's Discretion
- Exact spacing, typography, and color values
- Loading skeletons for each tab
- Empty state designs (no audit entries yet, no containers yet)
- ETA History tab layout and presentation
- Container add/remove form design (inline vs modal)
- Error state handling
- Mobile responsiveness approach

</decisions>

<specifics>
## Specific Ideas

- Route Map tab mentioned but explicitly deferred — not in Phase 2
- 13 milestones (not 14 as originally stated in roadmap) — confirmed list from spec
- Phase grouping colors: blue for Origin, amber for In Transit, green for Final Mile
- Tabs are specifically: Timeline, ETA History, Audit Log — this is the confirmed tab order

</specifics>

<deferred>
## Deferred Ideas

- Route Map tab — potential Phase 2 enhancement or later phase
- Milestone date editing — Phase 3 (DGST-04: manual override with reason)
- Audit log filtering (by field, user, date range) — future enhancement if needed

</deferred>

---

*Phase: 02-shipment-detail*
*Context gathered: 2026-02-27*
