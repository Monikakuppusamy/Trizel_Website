---
phase: quick
plan: 13
subsystem: ui
tags: [bugfix, ui, pageheader, shipment-detail, dark-theme]
key-files:
  modified:
    - packages/ui/src/makerkit/page.tsx
    - apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-header.tsx
decisions:
  - "Used simple ternary `children ? children : null` in PageHeader to avoid empty element without adding a wrapper div"
  - "Applied hardcoded dark colors (bg-[#161616], border-[#2a2a2a]) matching the existing MBL detail header pattern"
metrics:
  duration: "5 minutes"
  completed: "2026-03-14"
  tasks_completed: 2
  files_modified: 2
---

# Quick Task 13: Fix B1 blank button in PageHeader and B2 HBL dark header styling

**One-liner:** Conditional children rendering in PageHeader removes blank artifact; HBL detail header card now uses dark bg-[#161616] with text-white values and text-gray-500 labels matching MBL pattern.

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Fix B1 — Conditional children render in PageHeader | 55714ca3 | packages/ui/src/makerkit/page.tsx |
| 2 | Fix B2 — Add dark header styling to HBL detail | e930c797 | apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-header.tsx |

## Changes Made

### Task 1: B1 — PageHeader blank element

`packages/ui/src/makerkit/page.tsx` line 193: Changed bare `{children}` to `{children ? children : null}`.

When no children are passed to `PageHeader`, the previous code rendered an empty DOM node that appeared as a blank button-like artifact. The ternary ensures nothing renders when children is undefined/null.

### Task 2: B2 — HBL detail dark header

`shipment-detail-header.tsx` updates:
- `<Card>` element: added `className="border-[#2a2a2a] bg-[#161616]"` for dark card background
- All label paragraphs (uppercase tracking-wide): `text-muted-foreground` replaced with `text-gray-500`
- All value paragraphs (PO number, shipment #, origin, destination, order date, ETA): added `text-white`
- LSP value and notes text: changed to `text-gray-400`
- `<ArrowRight>` icon: changed from `text-muted-foreground` to `text-gray-500`

## Deviations from Plan

None - plan executed exactly as written.

## Self-Check: PASSED

- packages/ui/src/makerkit/page.tsx: modified, `@kit/ui typecheck` passes
- shipment-detail-header.tsx: modified, className-only changes (no TypeScript impact)
- Commit 55714ca3: FOUND
- Commit e930c797: FOUND
