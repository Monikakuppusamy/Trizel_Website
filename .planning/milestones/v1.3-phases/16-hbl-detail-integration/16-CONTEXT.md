# Phase 16: HBL Detail Integration - Context

**Gathered:** 2026-03-10
**Status:** Ready for planning

<domain>
## Phase Boundary

HBL detail page shows a collapsible documents section where users can view active documents grouped by type, upload new documents via a modal with drag-and-drop, and browse version history for each document type. This phase covers the HBL entity only — Container detail integration is Phase 17.

</domain>

<decisions>
## Implementation Decisions

### Documents placement
- Separate collapsible section below the existing header card, NOT a new tab
- Tabs (Timeline, ETA History, Audit Log) are for timeline/audit data; documents are a distinct entity type
- Follow the container-section.tsx collapsible pattern (useState + max-h-* CSS transition)
- Collapsed by default per HBLI-01

### Document list layout
- Accordion per document type — each type is a collapsible row
- Expanding a type reveals the version list (latest version first)
- Version rows show: version badge (e.g. "v2"), filename, size, upload date, uploaded by, download button
- Superseded versions are visually muted (reduced opacity) but still accessible with download buttons
- Active version row is full opacity; superseded rows use reduced opacity

### Upload modal UX
- Upload button opens a modal with document type selector (10 types + custom "other") and drag-and-drop file zone
- When pre-flight check detects an existing active document of the same type: show inline yellow warning banner inside the modal — "This will create version N, superseding the current version."
- No blocking confirmation dialog — inform and let user proceed or cancel
- File validation happens client-side first (size, MIME type) using the shared validation constants

### Empty state
- Minimal text prompt only: small muted text "No documents uploaded yet." with an Upload button below
- No illustration — consistent with sparse empty states elsewhere in shipments module

### Claude's Discretion
- Exact spacing and padding within the documents section
- Accordion animation style (can match container-section.tsx transition or use Radix Collapsible)
- Upload modal layout details (field ordering, button placement)
- Loading/skeleton states while documents are being fetched
- Error state presentation for failed downloads

</decisions>

<specifics>
## Specific Ideas

- Superseded versions should be visually distinguishable but not hidden — reduced opacity is the approach
- The yellow warning banner in upload modal should be informational, not blocking
- Keep empty state sparse and consistent with existing shipment module patterns

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `container-section.tsx`: Collapsible pattern with useState + max-h-* CSS transition — reuse for documents section
- `invoice-upload-section.tsx`: Full drag-and-drop pattern with base64 conversion via FileReader — reuse for upload modal
- `document-validation.ts`: Pure constants module (DOCUMENT_VALIDATION_RULES, DOCUMENT_TYPE_LABELS, DOCUMENT_TYPES) — import for client-side pre-validation
- `document.schema.ts`: Zod schemas (UploadDocumentSchema, CheckDocumentExistsSchema) — reuse for form validation
- `@kit/ui/collapsible`: Radix-based Collapsible components available as alternative to custom pattern

### Established Patterns
- Server actions use enhanceAction with Zod schemas and auth: true
- Upload uses base64 encoding (not direct Supabase client upload) — Pattern A from invoices
- Document queries return raw Supabase result (callers handle errors)
- Detail pages use parallel data fetching with Promise.all in server components

### Integration Points
- `shipments/[shipmentId]/page.tsx`: Server component where documents query will be added alongside existing getShipmentDetail + getShipmentContainers
- `document-actions.ts`: uploadDocumentAction, downloadDocumentAction, checkDocumentExistsAction ready from Phase 15
- `document-queries.ts`: getDocumentsByEntity() returns all docs for an entity ordered by type ASC, version DESC

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 16-hbl-detail-integration*
*Context gathered: 2026-03-10*
