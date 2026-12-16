# Phase 11: Container Detail Page - Context

**Gathered:** 2026-03-08
**Status:** Ready for planning

<domain>
## Phase Boundary

Users can view container-specific physical milestones alongside inherited MBL vessel milestones and inherited HBL Final Mile milestones. New page at `/home/[account]/shipments/container/[container_id]`, navigated from clicking a container row on the MBL detail page. No new DB columns — all data sourced from existing tables.

</domain>

<decisions>
## Implementation Decisions

### URL & Route
- Route: `/home/[account]/shipments/container/[containerId]`
- Navigated from clicking container rows on MBL detail page (links already wired in Phase 9)
- Lookup container by UUID (container.id)

### Page Structure (top to bottom)
1. **Breadcrumb** — Home > Acme Logistics > Shipments > MAEU2602SHA001 > DSVSHA202600123 > MSKU7234561. MBL and HBL segments clickable.
2. **Back link** — "← Back to DSVSHA202600123" (back to parent HBL, not shipments list)
3. **Container Header Card** — dark card with container details
4. **Milestone Stepper** — three phase sections with physical and inherited milestones
5. **ETA Change History table** — filtered by container_id

### Container Header Card
- Row 1: Container number (24px bold white — NOT purple, purple reserved for MBL), Type (40HC/20GP), status pill top-right
- Row 2: SEAL #, PARENT HBL (blue, clickable → HBL detail), PARENT MBL (purple, clickable → MBL detail), PO (blue, non-clickable), DESTINATION
- Status pill: inherited from parent HBL status (`house_bills.status`) — no new status logic

### PO Display
- Display as blue text only — no underline, no cursor-pointer, not clickable (no PO detail page exists)
- Single PO: show as-is (e.g., "LOV-2024-0847")
- Multiple POs: comma-separated (e.g., "LOV-2024-0847, LOV-2024-0848")
- POs sourced from `shipment_container_pos` junction table

### Milestone Stepper — Three Phases
1. **Origin phase** (orange badge): 3 physical container milestones — Empty Pickup, Container Loading, Gate-In to Port
   - Container-specific, editable with pencil icons
   - Data from `shipment_containers` table (empty_pickup_date, container_loading_date, gate_in_date)
   - Edit uses existing MilestoneEditDialog pattern — same UX, no new dialog components
2. **In Transit phase** (blue badge): ETD/ATA inherited from parent MBL
   - Purple italic, no pencil icons (read-only)
   - Note: "🔗 Inherited from MBL: MAEU2602SHA001" with clickable MBL number
   - Data from `master_bills` table via parent HBL's master_bill_id
3. **Final Mile phase** (green badge): 4 milestones — Customs Clearance, Target Delivery, Actual Delivery, Empty Return
   - Inherited from parent HBL — purple italic, no pencil icons (read-only)
   - These are HBL-level milestones displayed on the container view, NOT new DB columns
   - Data from `house_bills` (shipments) table
   - Note: "🔗 Inherited from HBL: DSVSHA202600123" with clickable HBL number

### ETA Change History Table
- Columns: Date Changed, Field, Previous, New, Source (Template/Manual pill), Changed By
- Filtered by container_id from `eta_change_log` table
- Same table pattern as HBL detail ETA History tab

### Design Rules
- Dark theme: #0c0c0c bg, #161616 cards, #2a2a2a borders
- Container number: white (not purple)
- Parent MBL references: purple (#a78bfa) monospace, underlined, clickable
- Parent HBL references: blue, underlined, clickable
- PO references: blue text only, not clickable
- Inherited milestones: purple italic, no pencil icons
- Physical milestones: editable with pencil icons
- LSPs have full edit access (for physical milestones)

### Navigation Links
- PARENT HBL click → `/home/[account]/shipments/[hbl_id]`
- PARENT MBL click → `/home/[account]/shipments/mbl/[mbl_id]`
- Back link → parent HBL detail page

### Data Sources
- `shipment_containers` — container number, type, seal, empty_pickup_date, container_loading_date, gate_in_date
- `house_bills` (shipments) — parent HBL via container.house_bill_id; Final Mile milestone dates; status
- `master_bills` — parent MBL via HBL's master_bill_id; vessel milestones ETD/ATD/ETA/ATA
- `shipment_container_pos` — PO numbers via junction table
- `eta_change_log` — filtered by container_id

### Claude's Discretion
- Server component vs client component split (follow existing server page + client detail pattern)
- Exact stepper styling (adapt existing MilestoneTimeline component)
- Loading/error state handling
- Empty state for ETA Change History (no history entries)
- Whether to extend existing `getContainerDetail()` or create a new query function for the full page data
- How to pass inherited milestone data to the timeline component

</decisions>

<specifics>
## Specific Ideas

- Follow wireframe exactly — header card layout, milestone stepper sections, ETA history table are locked specs
- Container number always white, never purple (purple is MBL-only)
- Three distinct inheritance sources: physical milestones (container), vessel milestones (MBL), final mile milestones (HBL)
- Back link goes to parent HBL, not shipments list — this is hierarchy-aware navigation
- PO is display-only blue text, not a link — explicitly non-clickable

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `container-queries.ts`: `getContainerDetail(containerId, accountId)` — fetches container with parent shipment and MBL hierarchy, may need extension for POs and ETA history
- `mbl-detail.tsx`: Reference for header card pattern, dark theme styling, clickable entity references
- `shipment-detail-header.tsx`: Header card with metadata row, status pill, parent links — adapt for container
- `milestone-timeline.tsx`: Vertical timeline with phase groups, status dots, pencil edit, inherited milestone support (purple italic, no pencil) — already has inheritance pattern from Phase 10
- `milestone-edit-dialog.tsx`: Edit dialog for milestone dates — reuse directly for physical milestones
- `eta-history-tab.tsx`: ETA change history table — reuse directly with container_id filter
- `shipment-utils.ts`: `HIERARCHY_BADGE_COLORS`, `formatVesselMilestone()`, status display utilities

### Established Patterns
- Server page fetches data, passes to client component
- `getSupabaseServerClient()` + account slug → account ID lookup
- `AppBreadcrumbs` with `values` prop for custom segment labels
- Purple monospace for MBL references: `text-purple-400 font-mono`
- Permission check via membership role query for edit access

### Integration Points
- New route: `apps/web/app/home/[account]/shipments/container/[containerId]/page.tsx`
- New component(s): `_components/container-detail.tsx` in the container route directory
- Existing `getContainerDetail()`: Extend to include POs, ETA history, and HBL Final Mile dates
- MBL detail container links: Already point to `/home/${accountSlug}/shipments/container/${container.id}` (Phase 9)
- Parent HBL links: Navigate to existing shipment detail page

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 11-container-detail-page*
*Context gathered: 2026-03-08*
