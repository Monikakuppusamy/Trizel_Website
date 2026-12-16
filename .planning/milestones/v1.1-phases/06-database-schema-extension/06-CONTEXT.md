# Phase 6: Database Schema Extension - Context

**Gathered:** 2026-03-06
**Status:** Ready for planning

<domain>
## Phase Boundary

MBL exists as a first-class database entity with hierarchy relationships fully modeled. Create master_bills table, extend shipment_containers with physical milestones, add hierarchy FKs, and extend audit/ETA tables for MBL-level entries. No UI, no queries, no actions — schema only.

</domain>

<decisions>
## Implementation Decisions

### MBL Status Lifecycle
- 5-state vessel-focused enum: `pending`, `departed`, `in_transit`, `arrived`, `closed`
- Status auto-derived from milestone dates via Postgres trigger:
  - ETD set, no ATD -> `pending`
  - ATD set, no ATA -> `departed`
  - ATA set -> `arrived`
  - All linked HBLs (shipments) have status='completed' -> `closed`
- Auto-close trigger: when all linked shipments reach 'completed', MBL status becomes 'closed'
- Trigger implemented in Phase 6 (DB-level, not app-level) to ensure consistency regardless of data entry method

### Container Milestone Duplication
- Keep existing milestone fields on `shipments` table (no migration, no breaking changes)
- Add same 3 fields to `shipment_containers`: `empty_pickup_date`, `container_loading_date`, `gate_in_date`
- Fields are independent — no auto-sync between shipment-level and container-level dates
- Shipment-level = HBL milestone view; container-level = per-container tracking for multi-container shipments

### MBL-to-Container Access Path
- No direct `master_bill_id` FK on `shipment_containers`
- Traverse hierarchy: container -> `shipment_id` -> `shipments.master_bill_id` -> `master_bills`
- Clean hierarchy: MBL -> HBL(shipment) -> Container

### Audit & ETA History Extension
- Extend existing `shipment_eta_history` and `shipment_audit_log` tables (no new tables)
- Add nullable `master_bill_id` FK referencing `master_bills(id)` on delete cascade
- Relax `shipment_id` to nullable
- CHECK constraint: exactly one of (`shipment_id`, `master_bill_id`) must be non-null
- ETA history tracks all 4 vessel milestones: ETD, ATD, ETA, ATA (expand `field_name` check constraint)
- Same RLS permissions: `shipments.view` for read, `shipments.manage` for write — no new permission types

### Schema File & Patterns (from user input)
- Schema file: `66-master-bills.sql` (64 and 65 are taken)
- Use `extensions.uuid_generate_v4()` not `gen_random_uuid()`
- RLS using `has_role_on_account()` + `is_account_owner()` + `can_manage_shipments()` / `can_view_shipments()`
- Nullable `master_bill_id` FK on `shipments` table
- Follow patterns from `63-shipment-tracking-core.sql`
- Migration timestamped via `pnpm --filter web supabase migration new`

### Claude's Discretion
- MBL table exact column types and constraints (varchar lengths, etc.)
- Index strategy for master_bills and new FK columns
- Whether mbl_number is unique per account or globally (recommend per-account)
- Additional MBL fields beyond core set (port_of_loading, port_of_discharge, booking_number) — add if useful
- Trigger implementation details for status auto-derivation
- Schema file internal organization and comments

</decisions>

<specifics>
## Specific Ideas

- MBL fields specified in roadmap: mbl_number, carrier, vessel, voyage, route, ETD/ATD/ETA/ATA
- Status enum should feel different from shipment_status — it's vessel-focused, not cargo-focused
- The auto-close trigger for MBL status is important: when all linked HBLs complete, MBL closes automatically

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `63-shipment-tracking-core.sql`: Table structure patterns, enum definitions, trigger patterns
- `64-shipment-tracking-permissions.sql`: `can_view_shipments()`, `can_manage_shipments()` functions — reuse for MBL RLS
- `65-shipment-tracking-rls-policies.sql`: RLS policy patterns for all CRUD operations
- `public.update_shipment_last_modified()`: Trigger pattern for `last_modified` tracking

### Established Patterns
- UUIDs: `extensions.uuid_generate_v4()` (not `gen_random_uuid()`)
- All tables have `account_id uuid references public.accounts(id) on delete cascade not null`
- RLS: `has_role_on_account(account_id)` for read, `can_manage_shipments(account_id)` for write, `is_account_owner(account_id)` for admin
- Grants: `revoke all` then `grant select, insert, update, delete to authenticated, service_role`
- Audit tables are append-only (no update/delete policies)
- Indexes prefixed with `idx_` + table name

### Integration Points
- `shipments` table: Add nullable `master_bill_id` FK column
- `shipment_containers` table: Add 3 physical milestone date columns
- `shipment_eta_history` table: Add `master_bill_id`, relax `shipment_id`, add CHECK constraint, expand field_name check
- `shipment_audit_log` table: Add `master_bill_id`, relax `shipment_id`, add CHECK constraint
- `app_permissions` enum: No changes needed (reuse existing shipments.* permissions)

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 06-database-schema-extension*
*Context gathered: 2026-03-06*
