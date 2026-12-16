# Phase 46: Mapping / Resolution View — Discussion Log

**Date:** 2026-05-03

## Areas selected
All four: Page layout & resolve UX, Nav placement & visibility, resolvePoMapping action shape, Combobox reuse + edge cases.

## Q&A trace

### Page layout & resolve UX

1. **Resolution UX shape** — *Inline typeahead per row (Recommended)* ← chosen. Spreadsheet-like queue grinding; no modal/drawer overhead.
2. **Extra context columns** — *ETA + Container number* ← chosen (multiSelect). Skipped Phase and Created date to keep rows compact.
3. **Grouping** — *Single mixed table sorted by status* ← chosen. Status pill carries the visual distinction; no section headers.
4. **Confirm UX** — *Immediate commit + toast + row removal (Recommended)* ← chosen. Mistakes recoverable via Phase 26 unlink flow.

### Nav placement & visibility

5. **Nav shape** — *Flat sibling under shipper routes (Recommended)* ← chosen. No precedent for nested children; lowest risk.
6. **Visibility** — *Always visible, no badge (Recommended)* ← chosen. Empty state inside the page handles the 'no work' case; no nav-render query cost.

### resolvePoMapping action shape

7. **Atomicity** — *SECURITY DEFINER PG function (Recommended)* ← chosen. True atomicity; mirrors safe pattern in CLAUDE.md.
8. **Schema** — *{ accountId, shipmentId, purchaseOrderId } (Recommended)* ← chosen. PG fn looks up po_number internally; no client-side drift.
9. **Permission** — *shipments.manage only (Recommended)* ← chosen. The action is conceptually about finalizing a shipment-side link.

### Combobox reuse + edge cases

10. **Combobox reuse** — *Add `mappingMode` prop to suppress free-text fallback (Recommended)* ← chosen. Single source of truth, no fork.
11. **Idempotency** — *ON CONFLICT DO NOTHING + still UPDATE shipment (Recommended)* ← chosen. Resilient to double-click and Phase 47 race.
12. **Page search/filter** — *No search/filter in v1.12 (Recommended)* ← chosen. Volume small at launch; defer to v1.13.

## Deferred (captured in CONTEXT.md `<deferred>`)

- Phase 47 Path A auto-link
- Bulk resolve
- Page-level search/filter
- Nav count badge
- Pill i18n (inherited from Phase 45)
- Other-surface pill projections (Hierarchy, MBL, Export, LSP-entity)
- Audit-log entry on resolve
- `purchase_orders.manage` strict-AND permission gate

## Claude's discretion items

- Lucide icon for nav item
- Stable-sort tie-breaker for the loader query
- `revalidatePath` vs `revalidateTag` choice
- Per-row local state shape on the table component
- Whether to extract loader into `mapping-queries.ts`
