# Phase 6: Dashboard Routing Restore - Context

**Gathered:** 2026-03-03
**Status:** Ready for planning

<domain>
## Phase Boundary

Restore role-based dashboard routing by removing the hardcoded PlatformDashboard override. Users land on the correct dashboard for their role and account type. No new dashboard features — cleanup only.

</domain>

<decisions>
## Implementation Decisions

### Routing logic
- Restore the commented-out conditional routing in `page.tsx` (lines 69-79) as-is — the logic already handles all scenarios correctly
- Remove the hardcoded `const DashboardComponent = PlatformDashboard;` override (line 61)
- Remove the `loadDashboardData` call and extra props (`accountType`, `accountId`, `userId`, `dashboardData`) — non-Platform dashboards only take `{ accountSlug }`

### Dashboard assignment by context
- **Shipper owner/admin on their own account** (e.g., Lovisa): FreightDashboard (the default fallback)
- **Customer role on an LSP account**: CustomerDashboard — shows rate cards assigned by that LSP
- **Vendor role**: VendorDashboard
- **Partner role**: PartnerDashboard
- This means DASH-02 should be updated: "FreightDashboard renders correctly for Lovisa shipper account" (not CustomerDashboard)

### Empty state handling
- Empty query results (zeros, empty tables) are acceptable — no special fallback or welcome content needed
- The goal is that FreightDashboard renders without errors, not that it shows rich data

### PlatformDashboard cleanup
- Keep the PlatformDashboard component file — do not delete it (useful for future demos/reference)
- Remove it from the routing logic only
- Clean up all unused imports from page.tsx: PlatformDashboard, loadDashboardData, AnalyticsDashboard, LogisticsOverview

### Claude's Discretion
- Whether to remove the `TODO: Restore original logic after demo` comment or replace with a note
- Order of cleanup operations

</decisions>

<specifics>
## Specific Ideas

- The commented-out routing code IS the target state — this is a restoration, not a redesign
- Lovisa is a shipper account; their users access their own shipper account directly (not via an LSP portal)

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `checkIsVendor`, `checkIsCustomer`, `checkIsPartner`: Role-check functions already exist in `_lib/server/`
- All dashboard components (`FreightDashboard`, `VendorDashboard`, `PartnerDashboard`, `CustomerDashboard`) already exist and take `{ accountSlug: string }`
- `loadTeamWorkspace`: Already used for workspace/account type resolution

### Established Patterns
- Dashboard components are server components that load their own data internally (via `getSupabaseServerClient()`)
- Each dashboard fetches its own user/workspace context — no need to pass from parent
- Prop interface: all non-Platform dashboards use `{ accountSlug: string }` only

### Integration Points
- `apps/web/app/home/[account]/page.tsx` — the single file that needs routing changes
- `_lib/server/dashboard-data.loader.ts` — import can be removed (only used by PlatformDashboard)

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 06-dashboard-routing-restore*
*Context gathered: 2026-03-03*
