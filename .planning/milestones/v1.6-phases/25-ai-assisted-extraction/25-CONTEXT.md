# Phase 25: AI-Assisted Extraction - Context

**Gathered:** 2026-03-28
**Status:** Ready for planning

<domain>
## Phase Boundary

Excel PO extraction and review flow — parse uploaded Excel files server-side using SheetJS cell mapping, pre-fill PO header + line items on a review screen with confidence highlighting, let user edit and save. Manual entry fallback when extraction fails. No AI/LLM integration, no multi-PO parsing, no filtering/search.

</domain>

<decisions>
## Implementation Decisions

### Extraction Approach
- **D-01:** SheetJS cell mapping (deterministic) — map known cell positions for header fields and iterate rows for line items. No AI/LLM needed since Lovisa template is consistent across all regions.
- **D-02:** Parsing happens server-side in a server action (per EXTR-01 requirement). File is already in Supabase Storage from Phase 24 upload.
- **D-03:** Extraction triggers automatically after file upload — no manual "Extract" button. Upload dialog redirects to review screen with pre-filled data.

### Confidence Scoring
- **D-04:** Completeness-based scoring — High = cell had a value matching expected format. Low = cell empty, unexpected format, or suspicious (e.g., PO number doesn't start with LOV). No fake AI confidence percentages.
- **D-05:** Low-confidence fields highlighted with yellow/amber border + warning icon on the review screen. Consistent with common form validation patterns.

### Review Screen Layout
- **D-06:** Dedicated review route at `/home/[account]/purchase-orders/[id]/review` — full page, not a dialog. Upload dialog redirects here after extraction completes.
- **D-07:** Split layout: editable form fields for PO header (PO#, revision, store, store#, country, po_type) at top, editable data table for line items below.
- **D-08:** Line items table supports inline cell editing — click any cell to edit directly in-place. Spreadsheet-like feel for reviewing 150+ rows.

### Extraction Failure & Manual Fallback
- **D-09:** On failure, navigate to the same review screen with empty fields + a warning banner: "Could not extract data from this file. Please enter PO details manually." The review screen IS the manual entry form.
- **D-10:** Line items added one-by-one via "+ Add Line Item" button that appends a blank row. Simple, works with inline editing.

### Draft Update Flow
- **D-11:** Phase 24 creates a Draft PO with `DRAFT-{timestamp}` po_number. Extraction updates the existing Draft record with real po_number, header fields, and inserts line items. One record through the whole lifecycle.
- **D-12:** Clicking "Save PO" on the review screen updates status from `draft` to `active`. User has reviewed and confirmed — data is ready. Single-step save+activate.

### Claude's Discretion
- SheetJS cell mapping coordinates (which cells map to which fields — requires reading a sample Lovisa Excel)
- Table component choice for inline-editable line items
- Form validation rules on the review screen
- Loading/progress states during extraction
- Line item delete capability on review screen

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### PO Domain Spec
- `.planning/GSD_PO_Intake_Module.md` — Full PO intake spec with Chris Arthur's field descriptions, volume info, and codebase pattern requirements

### Requirements
- `.planning/REQUIREMENTS.md` — EXTR-01 through EXTR-04 define this phase's requirements

### Phase 24 Context (predecessor)
- `.planning/phases/24-data-model-storage/24-CONTEXT.md` — Data model decisions, storage patterns, upload dialog design

### Existing Schema
- `apps/web/supabase/schemas/70-purchase-orders-core.sql` — `purchase_orders` and `purchase_order_line_items` tables (already created)
- `apps/web/supabase/schemas/72-purchase-orders-rls.sql` — RLS policies for PO tables
- `apps/web/supabase/schemas/71-purchase-orders-permissions.sql` — Permission enum for PO access
- `apps/web/supabase/schemas/73-po-documents-storage.sql` — Storage bucket for raw Excel files

### Existing PO Code (Phase 24 output)
- `apps/web/app/home/[account]/purchase-orders/page.tsx` — PO list page
- `apps/web/app/home/[account]/purchase-orders/_components/po-upload-dialog.tsx` — Upload dialog (extraction trigger point)
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-actions.ts` — Server action creating Draft PO (to be extended)
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-queries.ts` — PO list query
- `apps/web/app/home/[account]/purchase-orders/_lib/po-schemas.ts` — Zod schemas and types

### Excel Parsing Precedent
- `apps/web/app/home/[account]/rate-cards/_components/excel-upload.tsx` — Existing SheetJS usage pattern (client-side, but shows XLSX import/parsing)

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `xlsx` (SheetJS) library already installed in `apps/web` — cell reading, sheet iteration available
- Upload dialog (`po-upload-dialog.tsx`) already handles file selection + Storage upload — extraction hooks in here
- `createDraftPurchaseOrder` server action exists — needs extension to accept extracted fields
- `enhanceAction` wrapper pattern for server actions with auth + Zod validation
- DataTable component patterns from shipment list (sortable columns, pagination)

### Established Patterns
- Server actions use `enhanceAction` with Zod schema validation
- Supabase Storage files accessed via signed URLs (`createSignedUrl`)
- List pages: server component fetches, passes to client component
- Client components use `'use client'` directive with React hooks
- Forms use `react-hook-form` + `zodResolver` pattern

### Integration Points
- Upload dialog redirects to new `/purchase-orders/[id]/review` route after extraction
- Server action downloads file from Storage, parses with SheetJS, returns extracted data
- Draft PO record updated with extracted fields (po_number, revision, store, country, etc.)
- Line items inserted as batch into `purchase_order_line_items` table
- Save action updates PO status from `draft` to `active`

</code_context>

<specifics>
## Specific Ideas

- PO numbers are LOV-prefixed (e.g., `LOV32306`) — use this as a format validation for confidence scoring
- Lovisa template is consistent across all regions — cell positions are fixed, no need for AI
- 50-150+ line items per PO — inline cell editing essential for efficient review
- Sections in line items (Joinery, Logo/Signage, etc.) should preserve Excel row order via `sort_order` column
- Review screen doubles as manual entry form — same UI for both extracted and manual POs

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 25-ai-assisted-extraction*
*Context gathered: 2026-03-28*
