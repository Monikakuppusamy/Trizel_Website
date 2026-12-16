---
phase: 01-shipment-list-core-crud
plan: 03
type: execute
wave: 2
depends_on:
  - 01-PLAN
files_modified:
  - apps/web/app/home/[account]/shipments/_components/shipment-search-bar.tsx
  - apps/web/app/home/[account]/shipments/_components/shipment-filter-panel.tsx
  - apps/web/app/home/[account]/shipments/_components/shipment-empty-state.tsx
  - apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx
autonomous: true
requirements:
  - CORE-03  # Search and interactive filtering
  # NOTE: CORE-04 (create), CORE-05 (edit), CORE-06 (duplicate PO), CORE-07 (future date) are deferred to Phase 3+

must_haves:
  truths:
    - Search bar debounces input 300ms before calling onSearchChange
    - Clearing search (empty string) calls onSearchChange('')
    - Filter panel has date range, destination, buffer status (red/amber/green), LSP/vendor fields
    - Filter panel opens as a slide-in or inline section when "Filters" button clicked
    - Empty state for zero-result search shows search term in message
    - Empty state for zero-result tab shows tab-specific contextual message
    - ShipmentDashboard is the top-level client component that orchestrates state: tab, search, filters, page
    - ShipmentDashboard calls fetchShipmentsAction on state changes and updates displayed data
    - Export button rendered but disabled with "Coming soon" tooltip
    - LSP upload/email cards are rendered as disabled placeholder cards when accountType === 'lsp'
  artifacts:
    - apps/web/app/home/[account]/shipments/_components/shipment-search-bar.tsx
    - apps/web/app/home/[account]/shipments/_components/shipment-filter-panel.tsx
    - apps/web/app/home/[account]/shipments/_components/shipment-empty-state.tsx
    - apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx
  key_links:
    - ShipmentDashboard receives initialData: ShipmentListData and accountId, accountType, accountSlug as props
    - ShipmentDashboard imports ShipmentKpiCards, ShipmentPhaseTabs, ShipmentTable from Plan 02
    - ShipmentDashboard calls fetchShipmentsAction from Plan 01 on state changes
    - Page (Plan 04) renders <ShipmentDashboard initialData={...} accountId={...} />
---

<objective>
Build the search bar, filter panel, empty states, and the top-level orchestrating dashboard client component that wires everything together.

Purpose: These components complete the interactive layer of the shipment list. ShipmentDashboard is the single client component that owns all list state.
Output: ShipmentDashboard ready to receive initialData from the server and handle all user interactions.
</objective>

<execution_context>
@/Users/vjvihsy/.claude/get-shit-done/workflows/execute-plan.md
@/Users/vjvihsy/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/phases/01-shipment-list-core-crud/01-CONTEXT.md
@.planning/phases/01-shipment-list-core-crud/01-shipment-list-core-crud-01-SUMMARY.md
@.planning/phases/01-shipment-list-core-crud/01-shipment-list-core-crud-02-SUMMARY.md

Key decisions from CONTEXT.md:
- 300ms debounce on search
- Search within active tab (not global)
- Filter panel: date range, destination, LSP/vendor, buffer status, vessel name
- Export button: visible, disabled, "Coming soon"
- LSP portal: Upload zone + Email processing card above table, visible but disabled
- Empty states: contextual per tab, helpful for search misses

<interfaces>
<!-- From Plan 01: apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts -->
export type ShipmentPhaseTab = 'all' | 'at_risk' | 'origin' | 'in_transit' | 'final_mile';
export interface ShipmentListData { kpis, shipments, totalCount, page, pageSize }
export interface ShipmentListFilters { tab, search, page, pageSize, destinationFilter?, bufferStatus?, dateFrom?, dateTo? }

<!-- From Plan 01: apps/web/app/home/[account]/shipments/_lib/server/shipment-actions.ts -->
// fetchShipmentsAction uses enhanceAction which returns the inner function's return value directly.
// enhanceAction does NOT wrap the response in { success, data, error }.
// It throws on auth failure or schema validation error.
// The resolved value IS ShipmentListData — no unwrapping needed.
// Errors propagate as thrown exceptions, caught by the try/catch in the caller.
export const fetchShipmentsAction: (data: { accountId, tab, search, page, pageSize, ... }) => Promise<ShipmentListData>

<!-- From Plan 02: -->
ShipmentKpiCards({ kpis })
ShipmentPhaseTabs({ activeTab, onTabChange })
ShipmentTable({ shipments, totalCount, page, pageSize, onRowClick, onPageChange })
ShipmentTableSkeleton()
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1: Search bar, filter panel, and empty state components</name>
  <files>
    apps/web/app/home/[account]/shipments/_components/shipment-search-bar.tsx
    apps/web/app/home/[account]/shipments/_components/shipment-filter-panel.tsx
    apps/web/app/home/[account]/shipments/_components/shipment-empty-state.tsx
  </files>
  <action>
**shipment-search-bar.tsx:**

```tsx
'use client';

import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { Input } from '@kit/ui/input';
import { Button } from '@kit/ui/button';

interface ShipmentSearchBarProps {
  value: string;
  onSearchChange: (value: string) => void;
  placeholder?: string;
}

export function ShipmentSearchBar({ value, onSearchChange, placeholder = 'Search by PO #, shipment #, or container...' }: ShipmentSearchBarProps) {
  const [inputValue, setInputValue] = useState(value);

  // Sync if parent resets search externally
  useEffect(() => {
    setInputValue(value);
  }, [value]);

  // 300ms debounce
  useEffect(() => {
    const timer = setTimeout(() => {
      onSearchChange(inputValue);
    }, 300);
    return () => clearTimeout(timer);
  }, [inputValue, onSearchChange]);

  return (
    <div className="relative flex-1">
      <Search className="text-muted-foreground absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" />
      <Input
        value={inputValue}
        onChange={(e) => setInputValue(e.target.value)}
        placeholder={placeholder}
        className="pl-9 pr-9"
        data-test="shipment-search-input"
      />
      {inputValue && (
        <Button
          variant="ghost"
          size="sm"
          className="absolute right-1 top-1/2 h-6 w-6 -translate-y-1/2 p-0"
          onClick={() => {
            setInputValue('');
            onSearchChange('');
          }}
          data-test="shipment-search-clear"
        >
          <X className="h-3 w-3" />
        </Button>
      )}
    </div>
  );
}
```

**shipment-filter-panel.tsx** — Collapsible filter panel:

```tsx
'use client';

import { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { If } from '@kit/ui/if';

export interface FilterState {
  destinationFilter: string;
  bufferStatus: 'red' | 'amber' | 'green' | '';
  dateFrom: string;
  dateTo: string;
}

interface ShipmentFilterPanelProps {
  filters: FilterState;
  onFiltersChange: (filters: FilterState) => void;
}

export function ShipmentFilterPanel({ filters, onFiltersChange }: ShipmentFilterPanelProps) {
  const [isOpen, setIsOpen] = useState(false);

  const hasActiveFilters =
    filters.destinationFilter || filters.bufferStatus || filters.dateFrom || filters.dateTo;

  const handleChange = (key: keyof FilterState, value: string) => {
    onFiltersChange({ ...filters, [key]: value });
  };

  const handleClearAll = () => {
    onFiltersChange({ destinationFilter: '', bufferStatus: '', dateFrom: '', dateTo: '' });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setIsOpen(!isOpen)}
          data-test="filter-panel-toggle"
          className="relative"
        >
          <SlidersHorizontal className="mr-2 h-4 w-4" />
          Filters
          {hasActiveFilters && (
            <span className="bg-primary text-primary-foreground absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full text-[10px]">
              !
            </span>
          )}
        </Button>
        {hasActiveFilters && (
          <Button variant="ghost" size="sm" onClick={handleClearAll} data-test="filter-clear-all">
            Clear all
          </Button>
        )}
      </div>

      <If condition={isOpen}>
        <div className="bg-muted/30 grid grid-cols-2 gap-4 rounded-lg border p-4 lg:grid-cols-4">
          <div className="space-y-1">
            <Label className="text-xs">ETA From</Label>
            <Input
              type="date"
              value={filters.dateFrom}
              onChange={(e) => handleChange('dateFrom', e.target.value)}
              data-test="filter-date-from"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">ETA To</Label>
            <Input
              type="date"
              value={filters.dateTo}
              onChange={(e) => handleChange('dateTo', e.target.value)}
              data-test="filter-date-to"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Destination</Label>
            <Input
              value={filters.destinationFilter}
              onChange={(e) => handleChange('destinationFilter', e.target.value)}
              placeholder="e.g. Melbourne"
              data-test="filter-destination"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Buffer Status</Label>
            <Select
              value={filters.bufferStatus}
              onValueChange={(v) => handleChange('bufferStatus', v as FilterState['bufferStatus'])}
            >
              <SelectTrigger data-test="filter-buffer-status">
                <SelectValue placeholder="Any" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">Any</SelectItem>
                <SelectItem value="green">Green (15+ days)</SelectItem>
                <SelectItem value="amber">Amber (8-14 days)</SelectItem>
                <SelectItem value="red">Red (≤7 days)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </If>
    </div>
  );
}
```

**shipment-empty-state.tsx** — Contextual empty states:

```tsx
import { Package, SearchX } from 'lucide-react';
import type { ShipmentPhaseTab } from '../_lib/server/shipment-queries';

const TAB_MESSAGES: Record<ShipmentPhaseTab, string> = {
  all: 'No shipments yet — shipments will appear here once data is loaded.',
  at_risk: 'No at-risk shipments — all shipments are on track.',
  origin: 'No shipments in origin phase.',
  in_transit: 'No shipments currently in transit.',
  final_mile: 'No shipments in final mile.',
};

interface ShipmentEmptyStateProps {
  type: 'tab' | 'search';
  activeTab: ShipmentPhaseTab;
  searchTerm?: string;
}

export function ShipmentEmptyState({ type, activeTab, searchTerm }: ShipmentEmptyStateProps) {
  if (type === 'search') {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <SearchX className="text-muted-foreground mb-4 h-12 w-12" />
        <h3 className="mb-1 text-lg font-semibold">No results found</h3>
        <p className="text-muted-foreground text-sm">
          No results for &ldquo;{searchTerm}&rdquo; — try a different search term.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <Package className="text-muted-foreground mb-4 h-12 w-12" />
      <h3 className="mb-1 text-lg font-semibold">No shipments</h3>
      <p className="text-muted-foreground text-sm">{TAB_MESSAGES[activeTab]}</p>
    </div>
  );
}
```
  </action>
  <verify>
    <automated>cd /Users/vjvihsy/claude-projects/trizel-ai && pnpm --filter web typecheck 2>&1 | grep -E "shipment-search|shipment-filter|shipment-empty|error TS" | head -20</automated>
  </verify>
  <done>
    - shipment-search-bar.tsx: 300ms debounce, clear button, data-test attributes
    - shipment-filter-panel.tsx: collapsible, 4 filter fields, active filter indicator, clear-all button
    - shipment-empty-state.tsx: contextual messages for tab and search empty states
    - All compile without TypeScript errors
  </done>
</task>

<task type="auto">
  <name>Task 2: ShipmentDashboard — orchestrating client component</name>
  <!-- NOTE: This task is intentionally dense (~200 lines). It is a single well-defined component with clear state ownership. Accepted risk: executor must implement the full component in one pass. -->
  <files>apps/web/app/home/[account]/shipments/_components/shipment-dashboard.tsx</files>
  <action>
Create the top-level client component that owns all list state and wires together the Plan 02 display components and Plan 03 interactive components.

```tsx
'use client';

import { useState, useTransition, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from '@kit/ui/sonner';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Download, Upload, Mail } from 'lucide-react';
import { If } from '@kit/ui/if';

import type { ShipmentListData, ShipmentPhaseTab } from '../_lib/server/shipment-queries';
import { fetchShipmentsAction } from '../_lib/server/shipment-actions';
import { ShipmentKpiCards } from './shipment-kpi-cards';
import { ShipmentPhaseTabs } from './shipment-phase-tabs';
import { ShipmentTable } from './shipment-table';
import { ShipmentTableSkeleton } from './shipment-table-skeleton';
import { ShipmentSearchBar } from './shipment-search-bar';
import { ShipmentFilterPanel, type FilterState } from './shipment-filter-panel';
import { ShipmentEmptyState } from './shipment-empty-state';

const PAGE_SIZE = 50;

interface ShipmentDashboardProps {
  accountId: string;
  accountSlug: string;
  accountType: 'lsp' | 'shipper';
  initialData: ShipmentListData;
}

export function ShipmentDashboard({
  accountId,
  accountSlug,
  accountType,
  initialData,
}: ShipmentDashboardProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  // List state
  const [data, setData] = useState<ShipmentListData>(initialData);
  const [activeTab, setActiveTab] = useState<ShipmentPhaseTab>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<FilterState>({
    destinationFilter: '',
    bufferStatus: '',
    dateFrom: '',
    dateTo: '',
  });

  // Fetch updated data from server
  const fetchData = useCallback(
    (params: {
      tab: ShipmentPhaseTab;
      search: string;
      page: number;
      filterState: FilterState;
    }) => {
      startTransition(async () => {
        try {
          // fetchShipmentsAction uses enhanceAction which returns ShipmentListData directly.
          // enhanceAction does NOT wrap in { success, data, error } — it throws on error.
          // Therefore: result IS ShipmentListData, no unwrapping needed.
          // Auth failures and validation errors propagate as thrown exceptions (caught below).
          const result = await fetchShipmentsAction({
            accountId,
            tab: params.tab,
            search: params.search,
            page: params.page,
            pageSize: PAGE_SIZE,
            destinationFilter: params.filterState.destinationFilter || undefined,
            bufferStatus: (params.filterState.bufferStatus || null) as 'red' | 'amber' | 'green' | null,
            dateFrom: params.filterState.dateFrom || undefined,
            dateTo: params.filterState.dateTo || undefined,
          });
          // result: ShipmentListData — set directly, no unwrapping required
          setData(result);
        } catch (err) {
          toast.error('Failed to load shipments. Please try again.');
          console.error('Shipment fetch error:', err);
        }
      });
    },
    [accountId],
  );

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

  const handleRowClick = (id: string) => {
    router.push(`/home/${accountSlug}/shipments/${id}`);
  };

  const showEmptyState = !isPending && data.shipments.length === 0;
  const isSearchEmpty = showEmptyState && search.trim().length > 0;
  const isTabEmpty = showEmptyState && search.trim().length === 0;

  return (
    <div className="space-y-6">
      {/* LSP-only: Upload and email processing placeholder cards */}
      <If condition={accountType === 'lsp'}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card className="opacity-60">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center justify-between text-sm">
                <div className="flex items-center gap-2">
                  <Upload className="h-4 w-4" />
                  Template Upload
                </div>
                <Badge variant="secondary" className="text-xs">Coming soon</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-muted-foreground text-sm">
                Upload Excel or CSV templates to update shipment milestones in bulk.
              </p>
            </CardContent>
          </Card>
          <Card className="opacity-60">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center justify-between text-sm">
                <div className="flex items-center gap-2">
                  <Mail className="h-4 w-4" />
                  Email Processing
                </div>
                <Badge variant="secondary" className="text-xs">Coming soon</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-muted-foreground text-sm">
                Forward forwarder emails to automatically extract milestone dates.
              </p>
            </CardContent>
          </Card>
        </div>
      </If>

      {/* KPI Cards */}
      <ShipmentKpiCards kpis={data.kpis} />

      {/* Tabs + Controls row */}
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <ShipmentPhaseTabs activeTab={activeTab} onTabChange={handleTabChange} />
          <Button
            variant="outline"
            size="sm"
            disabled
            title="Export coming in Phase 5"
            data-test="export-button"
          >
            <Download className="mr-2 h-4 w-4" />
            Export All
            <Badge variant="secondary" className="ml-2 text-xs">Coming soon</Badge>
          </Button>
        </div>

        {/* Search + Filters */}
        <div className="flex items-center gap-3">
          <ShipmentSearchBar value={search} onSearchChange={handleSearchChange} />
        </div>
        <ShipmentFilterPanel filters={filters} onFiltersChange={handleFiltersChange} />
      </div>

      {/* Table or skeleton or empty state */}
      {isPending ? (
        <ShipmentTableSkeleton />
      ) : isSearchEmpty ? (
        <ShipmentEmptyState type="search" activeTab={activeTab} searchTerm={search} />
      ) : isTabEmpty ? (
        <ShipmentEmptyState type="tab" activeTab={activeTab} />
      ) : (
        <ShipmentTable
          shipments={data.shipments}
          totalCount={data.totalCount}
          page={data.page}
          pageSize={data.pageSize}
          onRowClick={handleRowClick}
          onPageChange={handlePageChange}
        />
      )}
    </div>
  );
}
```
  </action>
  <verify>
    <automated>cd /Users/vjvihsy/claude-projects/trizel-ai && pnpm --filter web typecheck 2>&1 | grep -E "shipment-dashboard|error TS" | head -20</automated>
  </verify>
  <done>
    - ShipmentDashboard client component created
    - Owns state: activeTab, search, page, filters
    - Calls fetchShipmentsAction on state changes via startTransition
    - LSP placeholder cards visible but disabled when accountType === 'lsp'
    - Export button visible, disabled, with "Coming soon" badge
    - Row click navigates to /home/[account]/shipments/[id]
    - TypeScript compiles without errors
  </done>
</task>

</tasks>

<verification>
Run `pnpm --filter web typecheck` — zero errors across all 4 new files.
Confirm ShipmentDashboard prop interface matches what Plan 04 will pass from the server page.
</verification>

<success_criteria>
- ShipmentDashboard correctly orchestrates all sub-components
- State transitions: tab change → reset page to 1 → fetchData
- Debounced search (via ShipmentSearchBar internal debounce) triggers fetchData
- Filter changes → reset page to 1 → fetchData
- LSP cards and Export button render per decisions from CONTEXT.md
</success_criteria>

<output>
After completion, create `.planning/phases/01-shipment-list-core-crud/01-shipment-list-core-crud-03-SUMMARY.md` with:
- All 4 component files created
- State management approach confirmed
- TypeScript verification result
</output>
