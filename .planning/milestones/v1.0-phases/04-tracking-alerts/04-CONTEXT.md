# Phase 4: Tracking & Alerts - Context

**Gathered:** 2026-02-28
**Status:** Ready for planning
**Source spec:** .planning/specs/GSD_Shipment_Module_Day3b.md

<domain>
## Phase Boundary

Two features that add the "intelligence" layer to the Shipment module:

1. **Lead Time Engine + At-Risk Auto-Flagging** — Auto-calculate target delivery date from lead time benchmarks, auto-flag at-risk and delayed shipments on every milestone update (BR-03, BR-05, BR-06, BR-12)
2. **CSV/XLSX Export** — Download shipment data from both Customer and LSP dashboards

**Explicitly deferred:** Email notifications (TRCK-05) — moved to a future phase.
**Already built:** ETA change tracking (TRCK-01) and ETA history panel (TRCK-02) — satisfied by Phase 2 implementation (eta-history-tab.tsx, shipment_eta_history table, milestone-actions.ts writes).

</domain>

<decisions>
## Implementation Decisions

### Lead time settings UI
- Gear icon in the shipment dashboard header area — opens a Dialog (centered modal)
- Customer Owner/Admin only — LSP users do not see the gear icon at all (hidden, not read-only)
- Inline warning text under the form: "Saving will recalculate target delivery dates and at-risk flags for all shipments" — no extra confirmation dialog
- Form fields: Origin Days, P2P Days (optional), Destination Days, Risk Threshold Days, Lane Origin, Lane Destination
- Auto-creates default config on first access (origin=21, destination=7, threshold=7)

### At-risk visual treatment
- Badge in the status/phase column area — "At Risk" or "Delayed" badge next to existing phase badge
- Different severity colors: At Risk = amber/warning, Delayed = red/destructive
- Risk reason shown via tooltip on hover over the badge — keeps table clean
- KPI "At Risk" card shows combined count (at-risk + delayed together)

### Export UX & format
- Export dropdown button next to search bar in the dashboard action area — always visible
- Both CSV and XLSX formats available via dropdown
- All columns from spec (20+ milestone dates) — full data dump for power users
- Filename includes filter context: e.g., 'trizel-shipments-at-risk-2026-02-28.csv'
- Export respects current tab filter and search filter
- LSP export scoped to assigned shipments only (RLS)
- Empty state exports file with headers only

### Requirement coverage
- TRCK-01 (ETA change tracking): Already built in Phase 2 — milestone-actions.ts and upload-actions.ts write to shipment_eta_history
- TRCK-02 (ETA history panel): Already built in Phase 2 — eta-history-tab.tsx renders history on detail page
- TRCK-03 (Lead time config): This phase — Task 6.1 in spec
- TRCK-04 (At-risk auto-flagging): This phase — Task 6.2 in spec
- TRCK-05 (Email notifications): Deferred to future phase
- Export: Pulled forward from Phase 5 scope

### Claude's Discretion
- XLSX library choice (SheetJS/xlsx vs exceljs vs manual)
- Exact badge component styling and positioning
- Loading/progress UX during batch recalculation
- Error handling patterns for export failures

</decisions>

<specifics>
## Specific Ideas

- Risk engine must be called from all integration points: template import, manual milestone override, shipment creation, and lead time config save (batch)
- BR-03: target_delivery_date = order_placement_date + origin_days + (p2p_days ?? 0) + destination_days
- BR-05: At-risk when ETA > (target_delivery_date - risk_threshold_days)
- BR-06: Delayed when today > target_delivery_date AND status not delivered/completed
- All system-generated risk changes logged to shipment_audit_log with change_source='system'
- Lovisa-confirmed defaults: Origin=21d, Destination=7d

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `shipment_lead_time_config` table: Already exists with all needed columns (origin_days, p2p_days, destination_days, risk_threshold_days, lane_origin, lane_destination)
- `shipments.is_at_risk` + `shipments.risk_reason`: Boolean + text fields exist, currently unused
- `shipments.target_delivery_date`: Date field exists, never auto-calculated yet
- `shipment_audit_log` table: Established pattern for change tracking
- `shipment_eta_history` table + `eta-history-tab.tsx`: Full ETA versioning already working
- `ShipmentKpiCards`: Existing KPI card component on dashboard
- `ShipmentPhaseTabs`: Tab filtering component with 'at_risk' tab already defined
- `ShipmentTable`: Table component with badge styling patterns

### Established Patterns
- Server actions use `enhanceAction` from `@kit/next/actions` with Zod schemas
- Dashboard uses client-side state with `fetchShipmentsAction` for data refresh
- Milestone changes go through `milestone-actions.ts` (manual) and `upload-actions.ts` (bulk import)
- Shipment creation via `shipment-actions.ts`
- Download pattern established: template download in `upload-template-page.tsx` uses Blob + anchor click

### Integration Points
- `shipment-actions.ts` → call risk engine after `createShipment`
- `milestone-actions.ts` → call risk engine after `updateMilestone`
- `upload-actions.ts` → call risk engine after `confirmTemplateImport`
- `shipment-dashboard.tsx` → add export dropdown button and gear icon
- `lsp-shipment-dashboard.tsx` (if exists) → add export dropdown
- `shipment-queries.ts` → add `getLeadTimeConfig` query

</code_context>

<deferred>
## Deferred Ideas

- TRCK-05: Email notifications when milestones change or shipments become at-risk — future phase
- Scheduled daily batch recalculation (cron job for BR-06 delayed check) — could be added later
- Per-lane lead time configs (multiple configs per account based on origin/destination) — the table supports lane_origin/lane_destination but UI is single config for now

</deferred>

---

*Phase: 04-tracking-alerts*
*Context gathered: 2026-02-28*
