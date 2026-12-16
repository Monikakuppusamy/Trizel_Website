# Phase 12: LSP Hierarchy View - Context

**Gathered:** 2026-03-08
**Status:** Ready for planning

<domain>
## Phase Boundary

Read-only MBL-grouped hierarchy page at `/home/[account]/shipments/hierarchy` for LSP users. Displays shipments organized by MBL with nested HBL rows, mini milestone progress bars, and at-risk highlighting. No edit actions, no pencil icons. Upload area is a visual placeholder only (no functionality). Accessible via a toggle button on the existing Shipments page header (LSP accounts only).

</domain>

<decisions>
## Implementation Decisions

### Navigation Entry Point
- Add a "Hierarchy" toggle button in the Shipments page header — NOT a new tab in ShipmentPhaseTabs (those are status filters)
- Implement as a separate route: `/home/[account]/shipments/hierarchy`
- Button labeled "Hierarchy" navigates between list view and hierarchy view
- On the hierarchy page, show a matching "List" button that navigates back to `/home/[account]/shipments`
- LSP accounts only — do not show the toggle button for shipper/customer portal accounts

### Page Layout (top to bottom)
1. **Page header** — Title: "Hierarchy View" (18px bold white), Subtitle: "Read-only view — navigate shipments by MBL, HBL, Container, or PO", top-right badge: READ ONLY (small, muted, card background)
2. **MBL Group cards** — one card per MBL, ordered by `created_at` descending (most recent first)
3. **Unlinked Shipments section** — collapsible section at bottom for HBLs without a parent MBL, count badge, default collapsed
4. **Upload area placeholder** — dashed border box with upload icon, text "Upload Milestone Template", note about read-only. Visual only — no upload functionality

### MBL Group Card
- Card header row: MBL entity tag (purple) + MBL number (white monospace, NOT purple) + Carrier + Route (SHA → MEL) + status pill right-aligned
- Inside card: HBL rows, one per house bill linked to this MBL
- MBL number clickable → MBL detail page (`/home/[account]/shipments/mbl/[mblId]`)

### HBL Rows (inside MBL card)
- HBL entity tag (blue) + HBL number (blue monospace, clickable → HBL detail) + container count + status pill + "At Risk" pill if applicable + ETA date (right-aligned)
- Below each HBL row: horizontal mini milestone progress bar
- At-risk HBLs: red background tint on the row (`bg-red-500/5`)
- HBL number click → `/home/[account]/shipments/[hbl_id]`

### Mini Milestone Progress Bar (per HBL)
- 7 dots (10px circles) connected by lines, horizontal layout
- Dots map to these `house_bills` fields (in order): `booking_date`, `empty_pickup_date`, `container_loading_date`, `gate_in_date`, `etd`, `atd`, `eta`
- Labels below each dot (8px): Booking, Pickup, Loading, Gate-In, ETD, ATD, ETA
- Dates below labels when available
- Dot states:
  - **Done (green)**: date field is non-null and in the past
  - **Active (blue-outlined)**: date field is non-null and in the future (next upcoming)
  - **At-risk (red)**: done or active dot on an at-risk HBL
  - **Pending (gray)**: date field is null
- Do NOT query a separate milestones table — use fields directly from `house_bills`

### Unlinked Shipments Section
- Collapsible section at bottom, default collapsed
- Header: "Unlinked Shipments" with count badge
- Contains HBL rows (same format as inside MBL cards) for shipments where `master_bill_id` is NULL

### Upload Area Placeholder
- Dashed border box with upload icon
- Text: "Upload Milestone Template" + "Drop your XLSX template here to update milestones for your assigned HBLs"
- Note: "Hierarchy view is read-only. Milestone updates via template upload only."
- Visual placeholder only — no upload functionality in Phase 12

### Design Rules
- Dark theme: #0c0c0c bg, #161616 cards, #2a2a2a borders
- Read-only — no pencil icons anywhere on this page
- MBL numbers: white monospace in card headers (not purple)
- HBL numbers: blue monospace, clickable
- Status pills: match existing `STATUS_VARIANTS` pattern
- Entity tags: MBL=purple bg, HBL=blue bg (same as Phase 8 entity badges)
- At-risk rows: red background tint + red "At Risk" pill

### Access Control
- LSP portal only — hide the Hierarchy toggle button for customer/shipper accounts
- Check `accountType === 'lsp'` to conditionally render the toggle
- RLS already scopes data to the LSP's account — no additional access control needed
- No new RLS policies required

### Data Sources
- `master_bills` — MBL number, carrier, vessel, voyage, route, status, created_at (for ordering)
- `house_bills` (shipments table) — linked via `master_bill_id`, all milestone date fields for progress bar
- `shipment_containers` — container count per HBL (COUNT query)
- No new tables or schema changes

### Claude's Discretion
- Server component vs client component split (follow existing server page + client component pattern)
- Exact toggle button styling (likely a `Button` variant with icon)
- How to query MBLs with their nested HBLs efficiently (single query with joins or parallel queries)
- Loading state / skeleton for the hierarchy page
- Empty state when no MBLs exist
- Whether to paginate MBL cards or show all (likely show all for v1)
- Exact spacing between progress bar dots and labels

</decisions>

<specifics>
## Specific Ideas

- Progress bar dots are 10px circles connected by lines — not a standard Progress component, needs custom implementation
- Labels below dots at 8px font size — very small, purely informational
- MBL card layout follows wireframe exactly: entity tag + number + carrier + route + status in header row
- "Unlinked Shipments" section provides a catch-all so no shipments are hidden from the view
- Upload area is explicitly non-functional — visual placeholder for future milestone template upload feature
- READ ONLY badge in page header reinforces that this is a navigation/viewing tool, not an editing surface

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `shipment-dashboard.tsx`: Main shipments page — add Hierarchy toggle button here (conditionally for LSP)
- `shipment-table.tsx`: At-risk row highlighting pattern (`bg-red-500/5`), status badge variants, date formatting
- `mbl-detail.tsx`: MBL card header pattern, HBL row layout with at-risk highlighting, entity tags
- `shipment-utils.ts`: `ENTITY_BADGE_COLORS`, `formatStatus()`, `HIERARCHY_BADGE_COLORS`
- `global-search-bar.tsx`: Entity tag badges (MBL=purple, HBL=blue) — reuse directly
- `Badge` from `@kit/ui/badge`: Status pills with existing variants (default, destructive, secondary, etc.)
- `milestone-timeline.tsx`: Date formatting (`formatMilestoneDate`), milestone status logic

### Established Patterns
- Server page fetches data, passes to client component
- `getSupabaseServerClient()` + account slug → account ID lookup
- Dark theme hex values: #0c0c0c, #161616, #2a2a2a
- Purple monospace for MBL references: `text-purple-400 font-mono`
- Blue monospace for HBL numbers: `text-blue-400 font-mono`
- Collapsible sections: `ChevronDown`/`ChevronUp` toggle pattern (see container-section.tsx)

### Integration Points
- New route: `apps/web/app/home/[account]/shipments/hierarchy/page.tsx`
- Modify: `shipment-dashboard.tsx` — add Hierarchy toggle button (LSP only)
- New query: Fetch MBLs with nested HBLs for the hierarchy view (account-scoped)
- Existing queries: `master_bills` and `house_bills` tables already have RLS policies

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 12-lsp-hierarchy-view*
*Context gathered: 2026-03-08*
