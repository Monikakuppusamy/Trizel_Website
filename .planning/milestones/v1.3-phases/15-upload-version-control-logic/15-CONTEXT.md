# Phase 15: Upload & Version Control Logic - Context

**Gathered:** 2026-03-10
**Status:** Ready for planning

<domain>
## Phase Boundary

Server actions for document upload, download, and version supersession. Includes file validation, signed URL generation, and exported validation constants for UI phases. No UI components — those are Phases 16-18.

</domain>

<decisions>
## Implementation Decisions

### Supersession flow
- One-step atomic: upload action auto-supersedes the previous active version and returns a response payload with `{ superseded: true, previousVersion: N, newVersion: N+1 }`
- No two-step confirmation flow — the upload action is a single call that handles everything
- UI phases (16-18) will do a lightweight pre-flight query to warn users before upload, but the actual supersede happens atomically in the upload action
- Previous version gets status = 'superseded', superseded_at = now(), superseded_by_id = new doc ID

### Download delivery
- Server action returning a signed URL (not an API route handler)
- Keeps it consistent with the rest of the shipments module pattern (all actions, no route handlers)
- UI phases call the action, receive a signed URL string, and open it in a new tab
- 1-hour expiry on signed URLs (per UPVC-06 requirement)

### File validation
- Server validates as the source of truth — rejects files over 20MB or unsupported MIME types with inline error
- Export a `DOCUMENT_VALIDATION_RULES` constants object (accepted MIME types array, max size in bytes) from a shared location so UI phases can import for client-side pre-validation
- Client-side validation is UX-only (fast feedback), server is authoritative
- Validation constants are NOT in the server action file itself — export from a shared constants file importable by both server and client

### Custom type handling
- Free text, max 100 characters (matches varchar(100) column constraint)
- Trim whitespace on save
- No uniqueness requirement per entity — same custom label can be used multiple times
- Required when document_type = 'other', ignored otherwise (matches existing CHECK constraint)

### Claude's Discretion
- Exact Zod schema structure for upload/download actions
- Error response format details (beyond the supersession warning payload)
- Internal transaction ordering for supersede + insert
- Whether to use a single server actions file or split upload/download into separate files
- Logging context structure

</decisions>

<specifics>
## Specific Ideas

- Supersession warning payload shape: `{ superseded: boolean, previousVersion: number, newVersion: number }` — UI phases will use this to show toast notifications
- Pre-flight query for UI: a separate lightweight action that checks if a document type already exists for an entity (returns `{ exists: boolean, currentVersion: number }`) — used by Phase 16-18 to warn before upload
- Follow the invoice upload pattern from `upload-actions.ts`: validate → upload to storage → insert DB record → cleanup on error
- Use `revalidatePath` after mutations for immediate UI updates

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `upload-actions.ts` (invoices): Multi-step upload pattern with validation → storage → DB → cleanup on error
- `shipper-profile-actions.ts`: Storage upload with `upsert`, file cleanup, permission checks via RPC
- `can_manage_shipments()` / `can_view_shipments()`: Permission functions from `schemas/64-shipment-tracking-permissions.sql`
- `enhanceAction` from `@kit/next/actions`: Standard action wrapper with auth + Zod validation
- `getLogger` from `@kit/shared/logger`: Structured logging with context objects

### Established Patterns
- Storage upload: `client.storage.from('bucket').upload(path, buffer, { contentType, upsert: false })`
- Signed URLs: `client.storage.from('bucket').createSignedUrl(path, 3600)` — 1hr expiry
- Permission checks: RPC call to `has_permission()` or direct `can_manage_shipments()` in RLS
- Server actions use `enhanceAction` with `{ auth: true, schema: ZodSchema }`
- File data passed as base64 in JSON payload (invoice upload pattern)

### Integration Points
- `shipment_documents` table: Insert new records, update status of superseded records
- `shipment-documents` storage bucket: Upload files with path `{account_id}/{entity_type}/{entity_id}/{timestamp}_{filename}`
- Partial unique index `idx_shipment_documents_active_unique`: Enforces one active doc per entity+document_type — must supersede before inserting new active version
- `revalidatePath('/home/[account]/shipments')`: Cache invalidation after mutations

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 15-upload-version-control-logic*
*Context gathered: 2026-03-10*
