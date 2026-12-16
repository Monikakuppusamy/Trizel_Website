# Phase 13: Seed Data & Integration Verification - Context

**Gathered:** 2026-03-08
**Status:** Ready for planning

<domain>
## Phase Boundary

Final phase of v1.1 R1 Hierarchy Drill-Down. Make all 5 screens demo-ready for Lovisa/Tyrone: complete seed data with populated milestones, fix unlinked shipments bug, verify end-to-end navigation, zero regressions. No new features.

</domain>

<decisions>
## Implementation Decisions

### Seed data — DSVSHA240201 milestone dates
- Fill HBL-level milestone dates: booking_date = 2025-12-15, empty_pickup_date = 2026-01-05, container_loading_date = 2026-01-10, gate_in_date = 2026-01-13
- These dates already exist on the container record — mirror them to the HBL record so milestone bar shows filled dots
- Container MSKU7234561 should already have these via shipment-seed.sql — verify and fill any gaps

### Seed data — LOV-2024-0923 (at-risk)
- Set booking_date = 2026-02-20, empty_pickup_date = 2026-02-25
- No further dates — intentionally stalled to demonstrate at-risk state
- At-risk row should show red background tint and red progress dots in hierarchy view

### Unlinked shipments bug fix
- 3 unlinked HBLs (LOV-2024-0923, LOV-2024-1102, LOV-2024-1205) not rendering in hierarchy view
- This is the known bug from Phase 12 gap closure
- They must appear in the expanded "Unlinked Shipments" section
- Investigate query/render issue and fix

### Regression scope (narrow)
- Check ONLY: (1) FreightDashboard loads at /home/lovisa, (2) Shipments list loads at /home/acme-logistics/shipments, (3) pnpm typecheck passes
- Do NOT regression test: rate cards, template upload, export — out of scope
- Phase 7 Rate Card Data Cleanup is still queued — do not touch in Phase 13

### Definition of done
- All 5 screens render without errors (list, MBL detail, HBL detail, container detail, hierarchy view)
- Navigation between screens works in both directions
- Seed data shows populated milestone dots in hierarchy view
- At-risk row (LOV-2024-0923) shows red tint
- No console errors on any page
- pnpm typecheck clean

### Claude's Discretion
- Order of verification steps
- How to structure seed data SQL updates (single migration vs seed file update)
- Console error investigation approach

</decisions>

<specifics>
## Specific Ideas

- End-to-end flow: Shipments list (MBL column shows MAEU2602SHA001) -> Click HBL -> HBL detail (breadcrumb shows MBL, Parent MBL field) -> Click Parent MBL -> MBL detail (HBL table shows DSVSHA240201, containers table shows MSKU7234561) -> Click container -> Container detail (3-phase stepper, inherited milestones)
- Hierarchy view flow: Shipments list -> Hierarchy toggle -> MBL card with HBL rows, milestone bar with filled dots
- Demo audience: Lovisa and Tyrone — needs to be credible, not just technically correct

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `shipment-seed.sql`: Existing seed data with MBL MAEU2602SHA001, HBL DSVSHA240201, container MSKU7234561
- `hierarchy-queries.ts`: Server-side hierarchy data fetching (likely where unlinked shipments bug lives)
- `hierarchy-view.tsx`: Client component rendering MBL cards and unlinked section

### Established Patterns
- Seed data lives in `apps/web/supabase/seeds/shipment-seed.sql` (not migrations)
- Parallel queries with explicit error checks (Phase 12 decision)
- At-risk detection via risk-engine.ts

### Integration Points
- FreightDashboard at `/home/[account]/` — uses `loadDashboardData`
- Shipment list at `/home/[account]/shipments/` — `shipment-queries.ts`
- Hierarchy view at `/home/[account]/shipments/hierarchy/` — `hierarchy-queries.ts`
- MBL detail at `/home/[account]/shipments/mbl/[mblId]/`
- HBL detail at `/home/[account]/shipments/[shipmentId]/`
- Container detail at `/home/[account]/shipments/container/[containerId]/`

</code_context>

<deferred>
## Deferred Ideas

- Rate Card Data Cleanup (Phase 7) — still queued, do not touch in Phase 13
- Rate cards, template upload, export regression testing — out of scope for this phase

</deferred>

---

*Phase: 13-seed-data-integration-verification*
*Context gathered: 2026-03-08*
