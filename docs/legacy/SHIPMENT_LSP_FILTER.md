# Shipment List — LSP Filter

**Date:** 2026-07-27
**Branch:** `feature/shipment-filters`
**Module:** `apps/web/app/home/[account]/shipments`

## Summary

Added a searchable **LSP** filter to the shipment list filter panel, positioned before **ETA From**. Removed the **Buffer Status** filter (dead weight — see below).

## Filter panel — before / after

| Before | After |
|---|---|
| ETA From | **LSP** |
| ETA To | ETA From |
| Destination | ETA To |
| Buffer Status | Destination |

All four fields still sit in the same `grid-cols-2 lg:grid-cols-4` layout — the count is unchanged (Buffer Status removed, LSP added).

## LSP filter

### What it filters

Each shipment can optionally be shared with one counterparty LSP via `shipments.vendor_relationship_id` (Model 2 — see `shipment-scope.ts`). The LSP filter narrows the list to shipments linked to a single selected `vendor_relationship_id`.

### Where the dropdown options come from

`getLspFilterOptions(client, accountId)` in [`_lib/server/shipment-scope.ts`](../apps/web/app/home/%5Baccount%5D/shipments/_lib/server/shipment-scope.ts) wraps the existing `getCounterparties()` helper and keeps only the counterparties with `role === 'lsp'`:

```ts
export async function getLspFilterOptions(
  client: Client,
  accountId: string,
): Promise<LspFilterOption[]> {
  const counterparties = await getCounterparties(client, accountId);
  return counterparties
    .filter((c) => c.role === 'lsp')
    .map((c) => ({ id: c.relationshipId, name: c.counterpartyName }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
```

- `id` is the `vendor_relationship_id` — the same value stored on `shipments.vendor_relationship_id`, so selecting an option maps directly to `.eq('vendor_relationship_id', id)`.
- `name` prefers the shipper's custom `vendor_relationship.vendor_name` (set in Vendor Management) over the LSP's raw account name.
- **Account-type behavior:** this list is naturally empty for LSP-type accounts, since an LSP's counterparties all have `role: 'customer'` from its own perspective — there's no separate account-type branching needed. The dropdown just shows "All LSPs" with no other options, and degrades gracefully (verified in the browser against `acme-logistics`, an LSP account).

### Data flow

1. **`page.tsx`** fetches `lspOptions` server-side via `getLspFilterOptions(client, account.id)`, in parallel with the initial shipment list and the user lookup, and passes it to `<ShipmentDashboard lspOptions={...} />` as a static prop (loaded once per page load — vendor relationships don't change mid-session).
2. **`shipment-dashboard.tsx`** threads `lspOptions` down to `<ShipmentFilterPanel lspOptions={...} />` and tracks the selected value as `filters.lspFilter` (a `vendor_relationship_id` string, `''` = no filter) — same shape as the other single-value filters (`destinationFilter`, `dateFrom`, `dateTo`).
3. **`shipment-filter-panel.tsx`** renders `<ShipmentLspFilter />` and calls `onFiltersChange` when a selection changes, same as every other filter field.
4. **`shipment-lsp-filter.tsx`** (new) — a `Popover` + `Command` combobox, single-select, with a client-side text search box (`Search LSPs...`) that filters the already-loaded `lspOptions` list. Matches the visual pattern of the existing multi-select `LSPFilter` in `rate-cards/_components/lsp-filter.tsx`, but single-select to match this panel's other fields.
5. On change, `fetchShipmentsAction` is called with `lspFilter`, validated by the Zod schema in `shipment-actions.ts` (`z.string().uuid().nullable().optional()`), and passed through to `getShipmentListData()`.
6. **`shipment-queries.ts`** applies the filter as a plain DB-level predicate: `query.eq('vendor_relationship_id', lspFilter)`. It does **not** force the in-memory filter/sort path — unlike the old Buffer Status filter, this is a real column, so the fast paginated query path still applies.

### Files touched

- `apps/web/app/home/[account]/shipments/_lib/server/shipment-scope.ts` — added `LspFilterOption` type + `getLspFilterOptions()`.
- `apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts` — added `lspFilter` to `ShipmentListFilters`, applied `.eq('vendor_relationship_id', ...)`.
- `apps/web/app/home/[account]/shipments/_lib/server/shipment-actions.ts` — added `lspFilter` to the Zod validation schema.
- `apps/web/app/home/[account]/shipments/_components/shipment-lsp-filter.tsx` — **new** searchable combobox component.
- `apps/web/app/home/[account]/shipments/_components/shipment-filter-panel.tsx` — `FilterState.lspFilter`, reordered fields (LSP first), removed Buffer Status UI.
- `apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx` — threaded `lspOptions` prop, updated filter state/fetch params.
- `apps/web/app/home/[account]/shipments/page.tsx` — fetches `lspOptions` server-side.

## Buffer Status filter — removed

The "Buffer Status" dropdown (Red ≤7 days / Amber 8-14 / Green 15+, classifying `target_delivery_date - ETA`) was removed per request. It was UI-only — no other part of the app displayed `buffer_days` or read `getBufferStatus()` (the At Risk badge shown in the table computes its own day count separately via `computeBufferDays`, independent of this filter). Since removing the filter left the field fully unused, it was cleaned up rather than left as dead code:

- Removed `bufferStatus` from `FilterState`, `ShipmentListFilters`, and the Zod schema in `shipment-actions.ts`.
- Removed the `Select` dropdown from `shipment-filter-panel.tsx`.
- Removed `ShipmentListItem.buffer_days`, the `bufferDaysForStatus()` helper, and the in-memory `bufferStatus` filter branch in `shipment-queries.ts`.
- Removed `getBufferStatus()` from `shipment-utils.ts` and its unit tests.
- **Kept:** `computeBufferDays()` — still used by `shipment-table.tsx` and `upload-template-page.tsx` to show the day count on the At Risk badge — and `computeAtRiskTier()` / `getAtRiskSortScore()`, which power the At Risk/Delayed tabs and the At Risk column sort. None of these were part of the Buffer Status filter's own code path.
- Simplified `needsInMemoryProcessing` in `getShipmentListData()` — it no longer checks `Boolean(bufferStatus)`, only `sortBy === 'at_risk' || tab === 'at_risk' || tab === 'delayed'`.

## Verification

- `pnpm --filter web typecheck` — clean.
- `pnpm vitest run app/home/[account]/shipments` — 13 files / 103 tests pass.
- Manually verified in the browser against the local Supabase stack:
  - `lovisa-corp` (shipper, 4 vendor relationships: Yusen Logistics, DP World, CIMC Logistics, Seko Logistics) — dropdown lists all 4 alphabetically, search narrows correctly (`yus` → Yusen Logistics only), selecting a value filters the table and re-fetches via the server action, "Clear all" resets it.
  - `acme-logistics` (LSP account) — dropdown renders with only "All LSPs" (no crash on an empty options list), confirming the filter degrades gracefully for LSP-side accounts.
  - No Buffer Status control present in either account's filter panel; no console errors.
