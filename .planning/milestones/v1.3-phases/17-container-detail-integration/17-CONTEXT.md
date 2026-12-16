# Phase 17: Container Detail Integration - Context

**Gathered:** 2026-03-11
**Status:** Ready for planning

<domain>
## Phase Boundary

Container detail page shows two independent collapsible document sections: (1) uploadable container-specific documents and (2) read-only parent HBL documents as a cross-link. This phase covers the container entity only — LSP portal document zone is Phase 18.

</domain>

<decisions>
## Implementation Decisions

### Parent HBL docs display
- Reuse `DocumentsSection` component in read-only mode — add a `canUpload` prop (default `true`) that hides the Upload button when `false`
- Keep version history accordion and download buttons intact for parent HBL docs (read-only means no upload, not no interaction)
- No new component needed — single prop addition to existing `DocumentsSection`

### Section placement & ordering
- Container Documents section first, Parent HBL Documents section second
- Both sections placed below the milestone stepper, above ETA Change History
- Both sections collapse and expand independently (each has own `useState`)

### Parent HBL section header
- Header text includes the HBL number as a clickable link to the HBL detail page (CNTI-03)
- Format: "Parent HBL Documents — [HBL Number]" with HBL number as a `Link` to `/home/${accountSlug}/shipments/${shipmentId}`

### Data loading strategy
- Fetch both document sets server-side in `page.tsx` using parallel `Promise.all` alongside existing container detail + membership queries
- Pass documents as props to the container detail component — no client-side fetching for documents
- Document fetch is non-fatal — default to empty array on error (consistent with Phase 16 HBL pattern)

### Claude's Discretion
- Exact prop naming for the read-only flag (`canUpload`, `readOnly`, etc.)
- Whether to pass documents through `ContainerDetail` component or render sections directly in `page.tsx`
- Empty state text wording for parent HBL docs section
- Spacing between the two document sections

</decisions>

<specifics>
## Specific Ideas

- The `canUpload=false` pattern keeps the component simple — one boolean controls upload button visibility
- Server-side parallel fetch is consistent with how the HBL detail page loads documents (Phase 16)
- Parent HBL docs section shows active-only documents (the `getParentHblDocuments` query already filters for `status = 'active'`)

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `DocumentsSection` (`[shipmentId]/_components/documents-section.tsx`): Already accepts `entityType` prop — needs only a `canUpload` prop to support read-only mode
- `UploadDocumentModal` (`[shipmentId]/_components/upload-document-modal.tsx`): Only rendered when upload is enabled
- `getDocumentsByEntity()` (`_lib/server/document-queries.ts`): Returns all docs for a container entity — works as-is
- `getParentHblDocuments()` (`_lib/server/document-queries.ts`): Returns active-only HBL docs for cross-link display — already built in Phase 15

### Established Patterns
- Server-side parallel fetch with `Promise.all` in `page.tsx` (container detail already does this for container + membership)
- Non-fatal document fetch — default to empty array on error (Phase 16 pattern)
- `DocumentsSection` uses `documents` prop (array of `DocumentRow`) — same interface for both sections
- Container detail is `'use client'` component receiving all data as props from server page

### Integration Points
- `container/[containerId]/page.tsx`: Add document queries to existing `Promise.all` — pass results as props to `ContainerDetail`
- `ContainerDetail` component: Add two `DocumentsSection` instances between milestone stepper and ETA history
- `DocumentsSection`: Add `canUpload` boolean prop — conditionally render Upload button and `UploadDocumentModal`
- Parent HBL link in section header uses `container.shipment_id` and `container.parent_shipment.shipment_number`

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 17-container-detail-integration*
*Context gathered: 2026-03-11*
