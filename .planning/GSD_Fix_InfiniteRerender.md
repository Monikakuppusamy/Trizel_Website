# GSD Quick Task: Fix Infinite Re-render Flickering on Shipments Page

## Problem
The Shipments page (`/home/acme-logistics/shipments`) flickers constantly due to an infinite re-render loop.

## Root Cause
In `shipment-search-bar.tsx` (lines 27-32), a `useEffect` with a 300ms debounce depends on `[inputValue, onSearchChange]`. The `onSearchChange` prop comes from `shipment-dashboard.tsx` where `handleSearchChange` is a plain arrow function (line 98) — **not wrapped in `useCallback`**. This means:

1. Dashboard renders → `handleSearchChange` is a NEW function reference
2. Search bar's `useEffect` fires because `onSearchChange` identity changed
3. Calls `onSearchChange(inputValue)` → triggers `fetchData()` via `startTransition`
4. `startTransition` causes a re-render → back to step 1 → **infinite loop**

## Fix

### File: `apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx`

Wrap ALL handler functions in `useCallback` to stabilize their identity across renders:

1. **`handleTabChange`** (line 92) → wrap in `useCallback` with deps `[search, filters, fetchData]`
2. **`handleSearchChange`** (line 98) → wrap in `useCallback` with deps `[activeTab, filters, fetchData]`
3. **`handleFiltersChange`** (line 104) → wrap in `useCallback` with deps `[activeTab, search, fetchData]`
4. **`handlePageChange`** (line 110) → wrap in `useCallback` with deps `[activeTab, search, filters, fetchData]`

**Import change:** `useCallback` is already imported on line 3. No new imports needed.

### Example transformation for `handleSearchChange`:

**Before (line 98-102):**
```typescript
const handleSearchChange = (value: string) => {
  setSearch(value);
  setPage(1);
  fetchData({ tab: activeTab, search: value, page: 1, filterState: filters });
};
```

**After:**
```typescript
const handleSearchChange = useCallback((value: string) => {
  setSearch(value);
  setPage(1);
  fetchData({ tab: activeTab, search: value, page: 1, filterState: filters });
}, [activeTab, filters, fetchData]);
```

Apply the same pattern to all four handlers.

## Verification
1. `pnpm dev`
2. Navigate to `http://localhost:3000/home/acme-logistics/shipments`
3. Confirm: page loads without flickering
4. Confirm: tab switching, search, and filter still work correctly
5. Confirm: no console errors
