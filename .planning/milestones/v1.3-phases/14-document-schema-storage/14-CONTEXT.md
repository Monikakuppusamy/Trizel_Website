# Phase 14: Document Schema & Storage - Context

**Gathered:** 2026-03-10
**Status:** Ready for planning

<domain>
## Phase Boundary

Database infrastructure for document management: shipment_documents table with polymorphic entity linking (HBL/Container), 3 enums, version control columns, soft delete columns, and a private Supabase Storage bucket with RLS. No UI, no upload logic, no server actions.

</domain>

<decisions>
## Implementation Decisions

### Document types enum
- 6 standard: `bill_of_lading`, `packing_list`, `commercial_invoice`, `arrival_notice`, `delivery_order`, `customs_entry`
- 4 optional: `certificate_of_origin`, `dg_declaration`, `insurance_certificate`, `fumigation_certificate`
- 1 catch-all: `other` (requires `custom_type_label` text field on the table — nullable, only used when type = other)

### Storage path structure
- Pattern: `{account_id}/{entity_type}/{entity_id}/{timestamp}_{filename}`
- Entity type values in path: `house_bill` or `container`
- Timestamp prefix prevents filename collisions on re-upload of same file
- Account ID as first segment enables RLS validation (matches existing account_image bucket pattern)

### Document permissions
- Reuse existing `shipments.view` and `shipments.manage` permissions — no new enum values needed
- Documents are part of the shipments module, not a separate subsystem
- RLS policies use `has_permission()` with existing shipments permissions, same as shipments/containers tables

### Soft delete scope
- Soft delete (deleted_at, deleted_by) is strictly for Trizel super admin only
- Account owners cannot soft-delete documents — they can only supersede via re-upload
- RLS for soft delete operations must check `public.is_super_admin()`
- Hard delete is not implemented (out of scope, deferred to admin panel build)

### Claude's Discretion
- Schema file numbering (where to place in schemas/ directory)
- Index strategy for the shipment_documents table
- Exact CHECK constraints for version control columns
- Trigger implementation for auto-deriving version numbers

</decisions>

<specifics>
## Specific Ideas

- Entity type values in the `document_entity_type` enum should be `hbl` and `container` (matching existing hierarchy terminology)
- Storage path entity_type uses `house_bill` and `container` (readable folder names in bucket)
- Follow the exact RLS pattern from `schemas/65-shipment-tracking-rls-policies.sql` for consistency

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `schemas/16-storage.sql`: Account image bucket with `kit.get_storage_filename_as_uuid()` — pattern for bucket creation and storage RLS
- `schemas/64-shipment-tracking-permissions.sql`: `can_view_shipments()` and `can_manage_shipments()` functions — reuse for document RLS
- `schemas/63-shipment-tracking-core.sql`: Shipments table structure — `account_id` FK pattern, enum definitions, timestamp columns

### Established Patterns
- Enum creation: `create type public.X as enum (...)` in schema files (see `shipment_status`, `mbl_status`)
- RLS policies: `has_permission()` + `has_role_on_account()` for SELECT, `has_permission()` + `is_account_owner()` for INSERT/UPDATE
- Table grants: `revoke all` then `grant select, insert, update, delete` to authenticated + service_role
- Polymorphic FK: Decided as `entity_id` + `entity_type` columns with CHECK constraint (from STATE.md)

### Integration Points
- `public.shipments` table: HBL entities (entity_type = 'hbl', entity_id references shipments.id)
- `public.shipment_containers` table: Container entities (entity_type = 'container', entity_id references shipment_containers.id)
- `public.accounts` table: account_id FK for multi-tenant scoping
- `public.is_super_admin()`: Used for soft delete RLS policy

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 14-document-schema-storage*
*Context gathered: 2026-03-10*
