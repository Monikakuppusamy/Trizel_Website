# Phase 7: Server-Side Queries & Actions - Context

**Gathered:** 2026-03-06
**Status:** Ready for planning

<domain>
## Phase Boundary

All data access functions for MBL, Container, and hierarchy search so UI phases (8-12) can consume them. Includes MBL CRUD actions with audit trail. No UI components, no routes, no pages — server-side data layer only.

</domain>

<decisions>
## Implementation Decisions

### File Organization
- All new files live in `shipments/_lib/server/` alongside existing shipment files
- Split by entity, matching existing pattern:
  - `mbl-queries.ts` — getMasterBill(id), getMasterBills(accountId)
  - `mbl-mutations.ts` — createMasterBill, updateMasterBill (pure DB operations)
  - `mbl-actions.ts` — enhanceAction wrappers for MBL CRUD
  - `container-queries.ts` — getContainerDetail(containerNumber, accountId)
  - `hierarchy-search.ts` — globalHierarchySearch(query, accountId)
- MBL queries stay in `shipments/_lib/server/` permanently — even after Phase 9 creates the MBL route, all tracking data access lives in one place
- Extend existing `shipment-utils.ts` for MBL/hierarchy utility functions (status display helpers, badge colors, vessel milestone formatting) — no new utils file

### Global Search Design
- **Strategy:** 4 parallel Supabase `.ilike()` queries across master_bills.mbl_number, shipments.shipment_number, shipment_containers.container_number, shipments.po_number — merge and sort in JS
- **Result shape:** Typed discriminated union — `{ type: 'mbl'|'hbl'|'container'|'po', id: string, label: string, subtitle: string, badgeColor: string, href: string }`
- **Sorting:** Exact match first, then prefix match, then contains match. Within same rank tier: MBL > HBL > Container > PO
- **Limit:** Global limit of 10 results total across all entity types (no per-type limits)
- All queries scoped by account_id, RLS enforced

### MBL Query Depth
- **getMasterBill(id):** Deep parallel queries following getShipmentDetail pattern — parallel fetch of MBL row + linked HBLs (shipments where master_bill_id=X) + containers (via shipment_id join) + ETA history + audit log. Returns rich MasterBillDetail type
- **getMasterBills(accountId):** Full with nested HBLs — returns MBL rows with nested HBL summaries (id, number, status, is_at_risk). LSP hierarchy view (Phase 12) needs this for grouped cards
- **getContainerDetail:** Full hierarchy traversal up — includes parent shipment (HBL number, status) AND parent MBL (mbl_number, carrier, vessel milestones for inheritance display). Traverse via shipment, not direct FK

### Existing Query Updates
- Update getShipmentDetail in this phase to join master_bills when master_bill_id is set — return mbl_number, carrier, vessel/voyage in the ShipmentDetail type. Small change, needed by Phase 10

### Patterns (from user arguments — locked)
- Server components fetch data and pass as props to client components
- Client components only import types (not values) from server modules
- Pure utilities in shared `*-utils.ts` files (no 'server-only' import)
- Use `enhanceAction` for all server actions with Zod schemas
- All queries scoped by `account_id`
- Follow existing patterns in `shipment-queries.ts` and `shipment-actions.ts`

### Claude's Discretion
- MBL CRUD scope: which fields are editable, link/unlink shipment action design, audit trail integration, business rule validation
- Exact TypeScript interface shapes for MasterBillDetail, MasterBillListItem, ContainerDetail, HierarchySearchResult
- Whether getMasterBills needs pagination or returns all MBLs for the account
- Container query: lookup by container_number + account_id vs container ID
- Error handling patterns (throw vs return error objects)

</decisions>

<specifics>
## Specific Ideas

- Badge colors from spec: MBL=purple, HBL=blue, Container=gray, PO=green — these should be constants in shipment-utils.ts
- Search subtitle should show context: "MBL: MAEU12345" or "Container on HBL-001" — enough for user to identify the entity
- MBL list query with nested HBLs is important for Phase 12 LSP hierarchy view — each MBL card shows its HBL rows with milestone progress bars

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `shipment-queries.ts`: Pattern for list queries with filters, KPI aggregation, pagination, buffer status
- `shipment-detail-queries.ts`: Pattern for detail queries with parallel fetches (shipment + container count), MILESTONES_CONFIG array, MilestoneItem type
- `shipment-actions.ts`: Pattern for enhanceAction wrappers with Zod schemas, account access check before query
- `shipment-mutations.ts`: Pattern for business rule validation (BR-01 date check, BR-11 duplicate check) before DB insert/update
- `shipment-detail-actions.ts`: Pattern for audit log and ETA history queries with user name resolution via accounts join
- `shipment-utils.ts`: Pure utility functions (computeBufferDays, getBufferStatus) — extend this for MBL utilities

### Established Patterns
- `getSupabaseServerClient()` for all DB access
- `Tables<'table_name'>` for type inference from generated types
- `Promise.all([...])` for parallel queries (used in getShipmentKpis, getShipmentDetail)
- `'server-only'` import guard on query files, `'use server'` on action files
- Account access check pattern: query accounts table first, throw if not found
- `revalidatePath()` after mutations for cache invalidation
- User name resolution: collect unique user IDs, batch query accounts table, build nameMap

### Integration Points
- `shipments` table: master_bill_id FK (nullable) — join to master_bills for MBL data
- `shipment_containers` table: new physical milestone fields (empty_pickup_date, container_loading_date, gate_in_date)
- `shipment_eta_history`: supports MBL entries via master_bill_id FK (XOR with shipment_id)
- `shipment_audit_log`: supports MBL entries via master_bill_id FK (XOR with shipment_id)
- `ShipmentDetail` type: needs extending with MBL fields (mbl_number, carrier, vessel, voyage)

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 07-server-side-queries-actions*
*Context gathered: 2026-03-06*
