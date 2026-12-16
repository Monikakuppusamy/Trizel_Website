# Phase 10: HBL Detail Enhancement - Context

**Gathered:** 2026-03-08
**Status:** Ready for planning

<domain>
## Phase Boundary

Enhance the existing HBL detail page to show parent MBL context and milestone inheritance when an HBL is linked to an MBL. No new pages — this modifies the existing `[shipmentId]` detail page, its header, breadcrumb, and milestone timeline.

</domain>

<decisions>
## Implementation Decisions

### Parent MBL Display
- Add "PARENT MBL" field to the header card metadata row (Row 2 of `shipment-detail-header.tsx`)
- Displays linked MBL number in purple (#a78bfa), underlined, cursor-pointer
- Clickable — navigates to MBL detail page (`/home/[account]/shipments/mbl/[mblId]`)
- Shows "--" when shipment is not linked to an MBL
- Existing fields stay unchanged: PO Number (large), Shipment #, Origin Port, Destination, Order Date, Current ETA, Containers, LSP

### Breadcrumb Hierarchy
- When linked to MBL, breadcrumb shows full hierarchy: Home > Acme Logistics > Shipments > MAEU2602SHA001 > DSVSHA202600123
- MBL segment is clickable — navigates to MBL detail page
- When unlinked, breadcrumb stays as-is (no MBL segment)

### Milestone Inheritance Notes
- In Transit phase milestones (ETA/ATA) are inherited from parent MBL
- Inherited milestones displayed in purple italic text
- Note below In Transit phase header: "Vessel milestones inherited from MBL: [MBL_NUMBER]" with link emoji prefix
- MBL number in the note is clickable (navigates to MBL detail)
- Inherited milestone dates are non-editable on the HBL page — no pencil icon (edit happens at MBL level)
- Three phase sections remain: Origin (7 milestones), In Transit (2, inherited), Final Mile (4)

### Existing Elements — No Changes
- Tabs stay as-is: Timeline | ETA History | Audit Log
- Containers collapsible section stays unchanged
- ETA History and Audit Log tab content untouched

### Data Sources
- Shipment detail already fetches MBL data via `shipment-detail-queries.ts` (`mbl_number`, `mbl_carrier`, `mbl_vessel`, `mbl_voyage`, `master_bill_id`)
- For inherited vessel milestones (ETD/ATD/ETA/ATA from MBL): need to extend query to also fetch MBL vessel milestone dates from `master_bills` table
- No new tables or schema changes needed

### Design Rules
- Dark theme, existing component patterns
- Parent MBL value: purple (#a78bfa), underlined, cursor-pointer
- Inherited milestone dates: purple italic
- No new components — reuse existing `MilestoneTimeline`, phase badges, `StatusPill` patterns
- LSPs have full edit access at all levels (but inherited milestones are read-only on HBL page by design)

### Claude's Discretion
- Exact placement of PARENT MBL field within Row 2 metadata (before or after existing fields)
- How to pass MBL vessel milestone dates to the MilestoneTimeline component (prop extension vs data merge)
- Whether inherited milestones replace or augment existing ETA/ATA fields on the shipment
- Loading state handling for MBL data fetch

</decisions>

<specifics>
## Specific Ideas

- Inherited milestone note format: "Vessel milestones inherited from MBL: MAEU2602SHA001" with link emoji
- MBL number always purple + monospace everywhere it appears (consistent with Phase 8 design language)
- Unlinked shipments must render exactly as they do today — zero regression

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `shipment-detail-queries.ts`: Already fetches `master_bill_id`, `mbl_number`, `mbl_carrier`, `mbl_vessel`, `mbl_voyage` — needs extension for vessel milestone dates (ETD/ATD/ETA/ATA from `master_bills`)
- `shipment-detail-header.tsx`: Header card with metadata Row 2 — add PARENT MBL field here
- `milestone-timeline.tsx`: Vertical timeline with phase groups, status dots, pencil edit — modify to support inherited (read-only, purple) milestones
- `MILESTONES_CONFIG`: 13-milestone config array with phase grouping — In Transit has ETA/ATA which become inherited
- `MblDetail` component (Phase 9): Reference for purple MBL number styling and link patterns

### Established Patterns
- Server page fetches data, passes to client component
- `AppBreadcrumbs` with `values` prop for custom segment labels (see MBL detail page: `values={{ [mblId]: mbl.mbl_number }}`)
- Purple monospace for MBL references: `text-purple-400 font-mono`
- `Link` from next/link for navigation between detail pages

### Integration Points
- `shipment-detail-queries.ts`: Extend `getShipmentDetail()` to also fetch MBL vessel milestone dates
- `shipment-detail-header.tsx`: Add PARENT MBL field to metadata row
- `milestone-timeline.tsx`: Add inherited milestone support (purple, italic, no pencil icon)
- `[shipmentId]/page.tsx`: Update breadcrumb `values` to include MBL number when linked

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 10-hbl-detail-enhancement*
*Context gathered: 2026-03-08*
