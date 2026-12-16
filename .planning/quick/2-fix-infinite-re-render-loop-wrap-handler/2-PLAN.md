---
phase: quick
plan: 2
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx
autonomous: true
requirements: []
must_haves:
  truths:
    - "Shipments page loads without flickering"
    - "Tab switching, search, and filter all continue to work correctly"
    - "No infinite re-render loop in the browser console"
  artifacts:
    - path: "apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx"
      provides: "Stable handler references via useCallback"
      contains: "useCallback"
  key_links:
    - from: "shipment-dashboard.tsx handleSearchChange"
      to: "shipment-search-bar.tsx useEffect"
      via: "onSearchChange prop"
      pattern: "useCallback.*onSearchChange|handleSearchChange.*useCallback"
---

<objective>
Fix the infinite re-render loop causing the Shipments page to flicker.

Purpose: Four handler functions in shipment-dashboard.tsx are plain arrow functions. Their identity changes on every render, which causes the debounce useEffect in shipment-search-bar.tsx to re-fire, triggering fetchData, which re-renders the dashboard, creating an infinite loop. Wrapping the handlers in useCallback stabilizes their identities and breaks the loop.

Output: shipment-dashboard.tsx with all four handlers wrapped in useCallback.
</objective>

<execution_context>
@/Users/vjvihsy/.claude/get-shit-done/workflows/execute-plan.md
@/Users/vjvihsy/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@.planning/GSD_Fix_InfiniteRerender.md

<interfaces>
<!-- From shipment-dashboard.tsx (lines 88-117) — current handler state -->
```typescript
// fetchData already wrapped in useCallback with deps [accountId] (line 89)

// Lines 92-113 — THESE FOUR need useCallback wrapping:

const handleTabChange = (tab: ShipmentPhaseTab) => {
  setActiveTab(tab);
  setPage(1);
  fetchData({ tab, search, page: 1, filterState: filters });
};

const handleSearchChange = (value: string) => {
  setSearch(value);
  setPage(1);
  fetchData({ tab: activeTab, search: value, page: 1, filterState: filters });
};

const handleFiltersChange = (newFilters: FilterState) => {
  setFilters(newFilters);
  setPage(1);
  fetchData({ tab: activeTab, search, page: 1, filterState: newFilters });
};

const handlePageChange = (newPage: number) => {
  setPage(newPage);
  fetchData({ tab: activeTab, search, page: newPage, filterState: filters });
};

// handleRowClick (line 115) uses router.push — not passed to search bar, no loop risk, skip.
```
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1: Wrap four handlers in useCallback</name>
  <files>apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx</files>
  <action>
    Wrap the four handler functions at lines 92–113 in useCallback. useCallback is already imported (line 3) — no import changes needed.

    Apply these exact transformations:

    handleTabChange — deps [search, filters, fetchData]:
    ```typescript
    const handleTabChange = useCallback((tab: ShipmentPhaseTab) => {
      setActiveTab(tab);
      setPage(1);
      fetchData({ tab, search, page: 1, filterState: filters });
    }, [search, filters, fetchData]);
    ```

    handleSearchChange — deps [activeTab, filters, fetchData]:
    ```typescript
    const handleSearchChange = useCallback((value: string) => {
      setSearch(value);
      setPage(1);
      fetchData({ tab: activeTab, search: value, page: 1, filterState: filters });
    }, [activeTab, filters, fetchData]);
    ```

    handleFiltersChange — deps [activeTab, search, fetchData]:
    ```typescript
    const handleFiltersChange = useCallback((newFilters: FilterState) => {
      setFilters(newFilters);
      setPage(1);
      fetchData({ tab: activeTab, search, page: 1, filterState: newFilters });
    }, [activeTab, search, fetchData]);
    ```

    handlePageChange — deps [activeTab, search, filters, fetchData]:
    ```typescript
    const handlePageChange = useCallback((newPage: number) => {
      setPage(newPage);
      fetchData({ tab: activeTab, search, page: newPage, filterState: filters });
    }, [activeTab, search, filters, fetchData]);
    ```

    Do NOT wrap handleRowClick — it uses router.push and is not passed to the search bar, so it is not part of the loop.
  </action>
  <verify>pnpm --filter web typecheck 2>&1 | tail -5</verify>
  <done>
    All four handlers are wrapped in useCallback with correct dependency arrays. TypeCheck passes. The shipments page loads without flickering and all interactions (tab switch, search, filter, pagination) continue to work.
  </done>
</task>

</tasks>

<verification>
1. pnpm --filter web typecheck passes with no new errors
2. Navigate to http://localhost:3000/home/acme-logistics/shipments — page loads without flickering
3. Tab switching updates the shipment list
4. Typing in search bar filters results after debounce (no loop, no flicker)
5. Filter changes update the list
6. Pagination works
7. Browser console has no infinite loop / maximum update depth errors
</verification>

<success_criteria>
Shipments page renders without any flickering. The four handler functions in shipment-dashboard.tsx are wrapped in useCallback with correct dependency arrays. TypeCheck passes. All existing functionality (tabs, search, filters, pagination) continues to work.
</success_criteria>

<output>
After completion, create `.planning/quick/2-fix-infinite-re-render-loop-wrap-handler/2-SUMMARY.md`
</output>
