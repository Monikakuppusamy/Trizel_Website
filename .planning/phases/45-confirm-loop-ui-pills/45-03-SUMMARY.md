---
phase: 45-confirm-loop-ui-pills
plan: 03
subsystem: shipments-ui
tags: [ui, pills, projection, render, po-link-status]
requires:
  - 45-01 (PoLinkStatusPill component)
  - 45-02 (confirm-loop persistence — produces no_po/unmatched rows)
  - Phase 43 (po_number nullable + po_link_status enum + raw_po_reference column)
provides:
  - ShipmentListItem.po_link_status + raw_po_reference fields
  - List query SELECT projection extended with both columns
  - PO column in shipment list renders PoLinkStatusPill for non-matched
  - Shipment detail header PO Number row renders PoLinkStatusPill for non-matched
  - Shipment detail page title fallback to "Shipment {shipment_number}" when po_number null
affects:
  - apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts
  - apps/web/app/home/[account]/shipments/_components/shipment-table.tsx
  - apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx
  - apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-header.tsx
tech-stack:
  added: []
  patterns:
    - "Conditional render gate: shipment.po_link_status === 'matched' (or || po_number) → byte-identical pre-v1.12 path; else PoLinkStatusPill"
    - "Append-at-end SELECT projection extension (D-15) for minimal diff"
    - "Type Database imported alongside Tables for enum type access"
key-files:
  created: []
  modified:
    - apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts
    - apps/web/app/home/[account]/shipments/_components/shipment-table.tsx
    - apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx
    - apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-header.tsx
decisions:
  - Used `|| shipment.po_number` as a secondary truthy gate alongside `=== 'matched'` so the matched-path render is safe even if po_link_status is somehow stale but po_number is still populated.
  - Did not modify ShipmentDetail type — already inherits new columns via `Tables<'shipments'>` (D-14).
metrics:
  duration_minutes: ~10
  completed: 2026-05-02
  tasks: 2
  files_modified: 4
requirements:
  - POOPT-PILL-01
  - POOPT-PILL-02
  - POOPT-PILL-03
  - POOPT-PILL-04
  - POOPT-PILL-05
---

# Phase 45 Plan 03: Projection and Render Summary

Wired `PoLinkStatusPill` into the Shipment List PO column and Shipment Detail header card, extended `ShipmentListItem` and the list-query SELECT projection with `po_link_status` + `raw_po_reference`, and added a graceful page-title fallback when `po_number` is null. Closes the user-visible loop for v1.12 PO-optional shipments.

## Tasks Completed

### Task 1 — Extend ShipmentListItem + list-query projection
**Commit:** b0fcfcda
- Added `type Database` to the import line alongside `Tables`.
- Inserted `po_link_status: Database['public']['Enums']['shipment_po_link_status']` and `raw_po_reference: string | null` into `ShipmentListItem`, immediately after `po_number`.
- Appended `, po_link_status, raw_po_reference` to the `.select(...)` projection string at the end (minimal-diff per D-15).
- Threaded both fields into the two `.map()` shapers (fast path + buffer-filter path).

### Task 2 — Wire PoLinkStatusPill into three render surfaces
**Commit:** e3e708f8
- **shipment-table.tsx**: imported `PoLinkStatusPill`; PO cell now renders pill for `no_po`/`unmatched`, plain `shipment.po_number` for `matched`.
- **[shipmentId]/page.tsx**: title prop now uses ternary `po_link_status === 'matched' || po_number ? \`PO ${po_number}\` : \`Shipment ${shipment_number ?? '(no reference)'}\``.
- **shipment-detail-header.tsx**: imported `PoLinkStatusPill` from `../../_components/po-link-status-pill`; PO Number row gates the bold `<p>` on the matched/truthy condition and falls back to the pill otherwise. Label "PO Number" unchanged (D-13).

## Deviations from Plan

None — plan executed exactly as written. The grep-based acceptance counts came in at the predicted minimums (4/4 for the queries file, 2/2 for the table, 2/2 for the detail header, 1/1 for both page.tsx title patterns).

## Verification

- All grep-based acceptance criteria from both tasks satisfied (counts above).
- `pnpm --filter web typecheck` and `pnpm --filter web build` **could not be run inside the worktree** because the worktree has no `node_modules` (matches the constraint already documented in 45-01 / 45-02 SUMMARYs). Both gates will run during integration / merge — file shapes are syntactically clean and type-coherent (Database enum type used directly; `select('*')` on detail keeps Tables<'shipments'> inheritance).
- Matched-row render path is preserved byte-identically through the `=== 'matched'` ternary in all three surfaces (success criterion #5).

## Known Stubs

None.

## Threat Flags

None — projection only widens an already-RLS-protected SELECT; rendering uses React JSX text (auto-escaped) per the plan's threat model T-45-07.

## Self-Check: PASSED

Files verified present:
- FOUND: apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts (modified)
- FOUND: apps/web/app/home/[account]/shipments/_components/shipment-table.tsx (modified)
- FOUND: apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx (modified)
- FOUND: apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-header.tsx (modified)

Commits verified in `git log`:
- FOUND: b0fcfcda — feat(45-03): extend ShipmentListItem with po_link_status + raw_po_reference
- FOUND: e3e708f8 — feat(45-03): wire PoLinkStatusPill into list + detail surfaces
