# Phase 18: LSP Portal Document Zone - Context

**Gathered:** 2026-03-11
**Status:** Ready for planning

<domain>
## Phase Boundary

LSP dashboard gets a document upload zone where LSP users can select a target HBL or Container from their assigned entities and upload documents. Documents uploaded here appear on the corresponding HBL or Container detail page. No new server actions or upload logic — reuses Phase 15-16 components.

</domain>

<decisions>
## Implementation Decisions

### Upload zone placement
- Separate section below the existing template upload card in `shipment-dashboard.tsx`
- Same dashed-border card pattern as the template upload card
- Only rendered for LSP accounts (existing `accountType === 'lsp'` conditional)
- Clean, focused card: entity selector dropdowns and an "Upload Document" button — no stats or recent uploads list

### Entity selector UX
- Two-step dropdown flow: select HBL first, then optionally select a container from that HBL
- HBL dropdown shows: HBL # + shipment # (e.g. "HBL-12345 (SHIP-2024-001)")
- Container dropdown shows: container # + type (e.g. "MSKU1234567 (40HC)")
- Selecting an HBL enables the upload button immediately — target defaults to HBL
- Picking a container from the second dropdown switches the upload target to that container
- No search needed — standard dropdowns are sufficient for LSP entity counts
- Container dropdown only appears after an HBL is selected, populated with that HBL's containers
- Both dropdowns pre-filtered to show only entities assigned to the LSP's account (RLS handles this)

### Upload flow
- Reuse existing `UploadDocumentModal` from Phase 16 — no new upload component
- "Upload Document" button opens the modal, passing the selected entity ID and entity type
- Modal handles document type selection, drag-and-drop, pre-flight version check, and upload — all existing behavior

### Post-upload behavior
- Success toast notification on dashboard after upload completes
- Stay on the dashboard — no navigation to entity detail page
- Dashboard does not show the uploaded document inline — user navigates to entity detail page to see it

### Claude's Discretion
- Exact card layout and spacing within the upload zone
- Loading state for entity dropdowns while data is fetched
- Empty state if LSP has no assigned HBLs
- Whether to fetch entities client-side or server-side (performance tradeoff for LSP entity volume)
- Error handling for entity fetch failures

</decisions>

<specifics>
## Specific Ideas

- Follow the same dashed-border card pattern from the template upload section for visual consistency
- Two-step dropdown is intuitive: HBL is the primary entity, container is secondary/optional
- No search is needed because LSP entity counts are manageable with standard dropdowns

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `UploadDocumentModal` (`[shipmentId]/_components/upload-document-modal.tsx`): Full drag-and-drop upload with type selector, pre-flight check, and version warning — reuse as-is
- `uploadDocumentAction` / `checkDocumentExistsAction` (`_lib/server/document-actions.ts`): Server actions for upload and pre-flight — no changes needed
- `document-validation.ts`: DOCUMENT_VALIDATION_RULES, DOCUMENT_TYPE_LABELS constants — importable for client-side validation
- Template upload card pattern in `shipment-dashboard.tsx` (lines 122-142): Dashed-border card with `<If condition={accountType === 'lsp'}>` — placement reference

### Established Patterns
- LSP-only conditional rendering: `<If condition={accountType === 'lsp'}>` in shipment-dashboard.tsx
- Server actions use `enhanceAction` with `{ auth: true, schema: ZodSchema }`
- Upload uses base64 encoding pattern (not direct Supabase client upload)
- Entity queries via Supabase client with RLS filtering (account-scoped)

### Integration Points
- `shipment-dashboard.tsx`: Add document upload zone section below existing template upload card
- `shipments` table: Query LSP's assigned HBLs (RLS-filtered by account_id)
- `shipment_containers` table: Query containers for a selected HBL (via shipment_id FK)
- `UploadDocumentModal`: Pass entityId and entityType from selected dropdown values
- Toast via `@kit/ui/sonner` for success notification

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 18-lsp-portal-document-zone*
*Context gathered: 2026-03-11*
