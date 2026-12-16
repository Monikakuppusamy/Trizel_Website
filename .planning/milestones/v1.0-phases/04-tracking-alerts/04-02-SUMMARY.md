---
phase: 04-tracking-alerts
plan: 02
subsystem: shipment-tracking
tags: [risk-engine, ui, permissions, badges, tooltips]
dependency_graph:
  requires: ["04-01"]
  provides: ["risk-engine-integration", "at-risk-ui", "lead-time-settings-ui"]
  affects: ["shipment-list", "shipment-dashboard", "milestone-updates", "template-import"]
tech_stack:
  added: []
  patterns: ["tooltip-on-badge", "server-side-permission-check", "risk-engine-call-after-mutation"]
key_files:
  created: []
  modified:
    - apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts
    - apps/web/app/home/[account]/shipments/_components/shipment-table.tsx
    - apps/web/app/home/[account]/shipments/_lib/server/shipment-mutations.ts
    - apps/web/app/home/[account]/shipments/_lib/server/milestone-actions.ts
    - apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts
    - apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx
    - apps/web/app/home/[account]/shipments/page.tsx
decisions:
  - "Tooltip wraps badge (not badge wraps tooltip) — avoids nested interactive elements"
  - "canManageSettings computed server-side in page.tsx — avoids client-side RLS calls"
  - "Export button tooltip updated from 'Phase 5' to 'coming soon' per CONTEXT.md clarification"
metrics:
  duration: "3 min"
  completed_date: "2026-02-28"
  tasks: 3
  files_modified: 7
---

# Phase 04 Plan 02: Risk Engine Integration and At-Risk UI Summary

**One-liner:** Wired risk engine into all mutation points (create, milestone override, template import) and added amber/red badge+tooltip at-risk treatment with Customer-only lead time settings gear icon.

## Tasks Completed

| # | Task | Commit | Files |
|---|------|--------|-------|
| 1 | Add at-risk/delayed badges with tooltip to shipment table | d50564ef | shipment-queries.ts, shipment-table.tsx |
| 2 | Wire risk engine into createShipment, updateMilestone, confirmTemplateImport | abadf515 | shipment-mutations.ts, milestone-actions.ts, upload-actions.ts |
| 3 | Integrate lead time settings dialog and permission check | 65440173 | shipment-dashboard.tsx, page.tsx |

## What Was Built

### Task 1: At-Risk/Delayed Badges

- Added `risk_reason: string | null` to `ShipmentListItem` interface in shipment-queries.ts
- Updated `.select()` string to include `risk_reason` field from DB
- Updated both fast-path and buffer-filter-path mappings to include `risk_reason`
- Replaced plain "Yes" text in At Risk column with:
  - Amber `At Risk` badge (bg-amber-100 text-amber-800) for at-risk shipments
  - Red `Delayed` badge (variant="destructive") for shipments where risk_reason starts with "DELAYED"
  - Tooltip on hover showing the full risk_reason text
  - Em dash for non-at-risk shipments

### Task 2: Risk Engine Integration

- `createShipment`: calls `recalculateShipmentRisk` after insert — auto-sets target_delivery_date from account's lead time config defaults
- `updateMilestone`: calls `recalculateShipmentRisk` after the `.update()` call and before `revalidatePath` — recalculates on each manual override
- `confirmTemplateImport`: calls `recalculateShipmentRisk` inside the `if (!updateError)` block — recalculates for each successfully imported shipment

### Task 3: Lead Time Settings Dialog + Permission Check

- `page.tsx`: imports `requireUserInServerComponent`, fetches user and membership in parallel with initial data, computes `canManageSettings` (Customer Owner/Admin only — LSP hidden entirely)
- `shipment-dashboard.tsx`: imports `LeadTimeSettingsDialog`, adds `canManageSettings: boolean` prop, renders settings dialog before Upload Template button when `canManageSettings` is true
- Export button tooltip updated from "Export coming in Phase 5" to "Export coming soon"

## Verification

- All modified files pass TypeScript type checking (zero errors in shipments module)
- Pre-existing errors in unrelated files (vendor-onboarding, pricing, invoices, rate-cards) are out of scope
- At-risk UI: amber badge for at-risk, red badge for delayed, tooltip shows reason
- Risk engine called from: createShipment, updateMilestone, confirmTemplateImport
- Settings dialog visible to Customer Owner/Admin only, hidden from LSP users

## Deviations from Plan

None — plan executed exactly as written.

## Self-Check: PASSED

Files exist:
- apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts — FOUND
- apps/web/app/home/[account]/shipments/_components/shipment-table.tsx — FOUND
- apps/web/app/home/[account]/shipments/_lib/server/shipment-mutations.ts — FOUND
- apps/web/app/home/[account]/shipments/_lib/server/milestone-actions.ts — FOUND
- apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts — FOUND
- apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx — FOUND
- apps/web/app/home/[account]/shipments/page.tsx — FOUND

Commits exist:
- d50564ef — FOUND (task 1)
- abadf515 — FOUND (task 2)
- 65440173 — FOUND (task 3)
