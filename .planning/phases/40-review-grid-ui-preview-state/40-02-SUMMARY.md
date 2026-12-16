---
phase: 40
plan: "02"
subsystem: purchase-orders/upload
tags: [ui, client-component, preview-table, error-display, po-upload]
dependency_graph:
  requires:
    - "Phase 39: ParsedPo type from po-upload-actions.ts"
    - "@kit/ui/card"
    - "@kit/ui/cn"
    - "lucide-react"
  provides:
    - "PoPreviewTable: client component rendering ParsedPo[] as grouped, error-aware table"
  affects:
    - "Plan 40-03: page wiring imports PoPreviewTable for preview-state branch"
tech_stack:
  added: []
  patterns:
    - "React Fragment for main-row + sub-row grouping in same tbody"
    - "type-only import to keep server types out of client bundle"
    - "cn() for conditional destructive bg-tint on errored rows"
    - "data-test attributes on every asserted-on surface"
key_files:
  created:
    - apps/web/app/home/[account]/purchase-orders/_components/po-preview-table.tsx
  modified: []
decisions:
  - "Auto-expanded sub-rows always visible per Phase 40 D-01 — no collapse toggle"
  - "Errors render before warnings per D-02 severity-first ordering"
  - "Pure render component — no useMemo, useState, or useTransition"
  - "Hardcoded labels per Phase 36 D-17 — no <Trans> wrapping"
  - "type-only ParsedPo import preserves server/client bundle boundary"
metrics:
  duration: "1m 25s"
  completed_date: "2026-04-26"
  tasks_completed: 1
  tasks_total: 1
  files_created: 1
  files_modified: 0
---

# Phase 40 Plan 02: Preview-table component — PoPreviewTable Summary

One-liner: New `PoPreviewTable` client component rendering `ParsedPo[]` as a 4-column grouped table with auto-expanded error/warning sub-rows per Phase 40 D-01/D-02 and orphan-sentinel label mapping.

## What Was Built

A single new file `apps/web/app/home/[account]/purchase-orders/_components/po-preview-table.tsx` exporting the `PoPreviewTable` component. No other files were modified.

### Component: `PoPreviewTable`

**File:** `apps/web/app/home/[account]/purchase-orders/_components/po-preview-table.tsx`
**Export:** `PoPreviewTable({ pos }: { pos: ParsedPo[] })`

Renders a `ParsedPo[]` array as a `Card`-wrapped table with:

- **4 columns:** PO Number | Store | Line Items | Status
- **Auto-expand on errored POs (D-01):** Any PO with `errors.length > 0` renders with a `bg-destructive/5` tinted main row AND its error sub-rows always visible beneath it
- **Severity ordering (D-02):** Within an expanded PO, error sub-rows render first (destructive channel), then warning sub-rows (amber channel) — never mixed by rowNumber
- **Warning-only POs (D-03):** POs with `errors.length === 0 && warnings.length > 0` render an amber `⚠ N warnings (Ready)` Status badge and auto-expand their warning sub-rows

### Auto-Expand Pattern (D-01)

Uses `<Fragment key={po.po_number}>` to group the main PO row with its N error sub-rows and M warning sub-rows inside the same `<tbody>`. No collapse toggle — all sub-rows permanently visible. Parent row gets `aria-expanded="true"` for screen-reader semantics when expanded.

### Sub-row Template

Per Phase 38 D-15: `Row {rowNumber}: {message}` — the `message` field is self-contained (e.g. "Missing Description", "Conflicting header value on row N: store_name"). The `field` key is NOT prefixed — doing so would double-print.

### Orphan Sentinel Rendering

`po.po_number === '__no_po__' ? 'Unassigned rows' : po.po_number` — the orphan ParsedPo bucket renders with the user-facing label "Unassigned rows". The Store cell shows `po.header.store_name ?? '—'` (the orphan has an empty header per Phase 39 D-06).

### Status Badge Variants

| Condition | Badge | Icon |
|-----------|-------|------|
| `errors.length > 0` | `⚠ N error(s)` destructive | `AlertCircle` |
| `errors.length === 0 && warnings.length > 0` | `⚠ N warning(s) (Ready)` amber | `AlertTriangle` |
| `errors.length === 0 && warnings.length === 0` | `Ready` green | `CheckCircle` |

### data-test Attributes

| Attribute | Element |
|-----------|---------|
| `data-test="preview-table"` | `<table>` element |
| `data-test="preview-po-row"` | Main PO row `<tr>` |
| `data-po-number={po.po_number}` | Main PO row (e2e targeting by PO number) |
| `data-test="preview-error-row"` | Each error sub-row `<tr>` |
| `data-test="preview-warning-row"` | Each warning sub-row `<tr>` |

### Type-Only Import

`import type { ParsedPo } from '../_lib/server/po-upload-actions'` — the `type` keyword ensures zero server code enters the client bundle. This is the correct pattern for consuming Phase 39's frozen exports.

## Deviations from Plan

None — plan executed exactly as written. The file content matches the plan's `<action>` specification verbatim.

## Verification

- `pnpm --filter web typecheck` — no errors in the new file (pre-existing errors in unrelated `charge-templates` files are out of scope)
- `pnpm eslint "app/home/[account]/purchase-orders/_components/po-preview-table.tsx"` — exits 0, no lint errors
- All 14 acceptance criteria from the plan verified via grep

## Self-Check

- [x] File exists at exact path: `apps/web/app/home/[account]/purchase-orders/_components/po-preview-table.tsx`
- [x] Commit dc16a960 exists

## Self-Check: PASSED

All files created and committed as expected.

## Known Stubs

None. This is a pure render component — it accepts `ParsedPo[]` as a prop and renders it. No hardcoded empty values, no placeholder text. Plan 03 wires the real data source.

## Threat Flags

No new threat surface. Per the plan's threat model, React's default JSX text-content escaping handles the T-40-07 XSS vector — all cell values render as text children, never via `dangerouslySetInnerHTML`.
