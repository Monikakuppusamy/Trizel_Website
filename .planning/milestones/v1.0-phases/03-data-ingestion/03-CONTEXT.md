# Phase 3: Data Ingestion - Context

**Gathered:** 2026-02-28
**Status:** Ready for planning

<domain>
## Phase Boundary

Users can load shipment data in bulk via Excel/CSV upload with validation preview, manually override individual milestone dates with a traceable reason, and see a placeholder for future AI email extraction. Email auto-processing is deferred to Phase 4+.

Requirements: DGST-01 (Excel/CSV upload), DGST-02 (Validation preview), DGST-03 (AI email extraction — placeholder only), DGST-04 (Manual milestone override with reason).

</domain>

<decisions>
## Implementation Decisions

### Upload flow & access
- Both portals (LSP and Customer) can upload templates — not LSP-only
- Upload lives on a separate route: `/shipments/upload` with 3-state flow (empty → preview → confirmed)
- Entry points: "Upload Template" button in shipment list toolbar on both portals, plus drag-and-drop upload zone card on the LSP dashboard
- Template download is pre-filled with current shipment data (not blank headers only) — user modifies dates and re-uploads

### Email extraction scope
- AI email extraction (DGST-03) is DEFERRED to Phase 4+
- Build a placeholder card showing the designated org-specific email address and "Coming Soon" badge
- Email format: `shipment+{slug}@trizel.ai` — unique per organization for future auto-routing
- Placeholder card appears on BOTH portals (not LSP-only)

### Validation & error UX
- Unknown POs: marked as error row but allow partial import — valid rows can still be imported while error rows are skipped
- Chronological milestone violations (e.g., ETD after ETA): warning only, allow import (BR-15)
- Diff display: old → new inline format (e.g., "Mar 15 → Mar 22"), old value muted, new value bold
- ETD/ETA changes get a purple badge highlight in the preview
- Error rows: red background tint with reason text
- Skipped rows (no changes): muted "No changes" text
- Row-level checkboxes: users can deselect specific rows before importing for fine-grained control

### Milestone override interaction
- Pencil (✎) icon per milestone on the detail page timeline — subtle (muted until hover)
- Clicking opens an edit dialog (not inline edit)
- Calendar date picker (Shadcn) for new date selection
- Mandatory reason textarea with 10 character minimum (BR-09)
- Character count indicator below textarea
- Save button disabled until: new date differs from current AND reason ≥ 10 chars

### Milestone override permissions
- Customer portal: Owner and Admin roles only
- LSP portal: Owner, Admin, and Member roles

### Claude's Discretion
- Upload zone visual styling and drag-and-drop implementation details
- Preview table column layout and responsive behavior
- Loading states and skeleton design during parse/import
- Import reference number format (spec suggests IMP-{YYYYMMDD}-{seq})
- Error state handling and toast messaging
- Exact spacing, typography, and animation in the edit dialog

</decisions>

<specifics>
## Specific Ideas

- Spec reference: `.planning/specs/GSD_Shipment_Module_Day3.md` has detailed task breakdown and business rule references (BR-07 through BR-15)
- Template has 14 columns matching the 14 milestone fields in the shipments table (PO Number through Empty Return Date)
- ETD/ETA versioning (BR-13/BR-14) must be baked into both upload and manual override — insert into `shipment_eta_history` with correct `is_initial` flag
- All changes logged to `shipment_audit_log` with source='template' for uploads, source='manual' for overrides
- Phase and status auto-recalculate after any milestone update (atd set → in_transit, ata set → final_mile, etc.)

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `rate-card-upload.ts`: Existing CSV upload/parse pattern for rate cards — similar flow to adapt
- `shipment-detail-actions.ts`: Existing `enhanceAction` pattern with Zod schemas for shipment operations
- `milestone-timeline.tsx`: Client component with 3-phase grouped milestones — edit icons will attach here
- `shipment-table.tsx`: Reusable table component for preview display patterns
- `audit-log-tab.tsx`: Existing audit log display — overrides should appear here automatically
- `eta-history-tab.tsx`: Existing ETA history display — manual overrides to ETD/ETA should appear here

### Established Patterns
- Server actions use `enhanceAction` from `@kit/next/actions` with Zod validation
- File organization: `_components/` for client components, `_lib/server/` for server actions
- Tailwind semantic classes only — no hardcoded hex colors
- Phase colors: Origin `bg-blue-50`, In Transit `bg-amber-50`, Final Mile `bg-green-50`

### Integration Points
- `shipments` table: 14 milestone date fields to update via upload/override
- `shipment_audit_log` table: Insert change records with source and reason
- `shipment_eta_history` table: Track ETD/ETA versioning
- `shipment_containers` table: Not directly involved in Phase 3
- Shipment list page (`page.tsx`): Add upload button to toolbar
- LSP dashboard: Add upload zone card and email placeholder card
- Detail page milestone timeline: Add pencil edit icons

</code_context>

<deferred>
## Deferred Ideas

- AI email extraction with automatic milestone parsing — Phase 4+
- Lead time calculations and at-risk auto-flagging — Phase 4
- Export CSV/XLSX — Phase 5
- Bulk status update — v2

</deferred>

---

*Phase: 03-data-ingestion*
*Context gathered: 2026-02-28*
