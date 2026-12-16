'use client';

import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from 'react';

import { Search, Upload } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';

import type { LspDirectoryEntry } from '../_lib/lsp-assign-rows';
import {
  buildPoListQuery,
  EMPTY_PO_LIST_FILTERS,
  hasActivePoFilters,
  type PoListFilters,
} from '../_lib/po-list-params';
import type { PurchaseOrderListItem } from '../_lib/po-schemas';
import type { AssignableVendorsMap } from '../_lib/server/po-assignable-vendors';
import type { PoListStats } from '../_lib/server/po-queries';
import { usePoSelection } from '../_lib/use-po-selection';
import { DownloadTemplateButton } from './download-template-button';
import { PoBulkAssignBar } from './po-bulk-assign-bar';
import { PoEmptyState } from './po-empty-state';
import { PoStatsCards } from './po-stats-cards';
import { PoFilterPanel, type PoFilterState } from './po-filter-panel';
import { PoTable } from './po-table';

/** How long to wait after the last keystroke before querying the server. */
const SEARCH_DEBOUNCE_MS = 300;

interface PoListClientProps {
  accountId: string;
  accountSlug: string;
  purchaseOrders: PurchaseOrderListItem[];
  stats: PoListStats;
  totalCount: number;
  page: number;
  pageSize: number;
  filters: PoListFilters;
  canUpload: boolean;
  canAssign?: boolean;
  assignableVendors?: AssignableVendorsMap;
  lspDirectory?: LspDirectoryEntry[];
}

export function PoListClient({
  accountId,
  accountSlug,
  purchaseOrders,
  stats,
  totalCount,
  page,
  pageSize,
  filters,
  canUpload,
  canAssign,
  assignableVendors,
  lspDirectory = [],
}: PoListClientProps) {
  const selection = usePoSelection(assignableVendors ?? {});

  const handleToggleAll = (ids: string[]) => {
    const allSelected = ids.length > 0 && ids.every((id) => selection.isSelected(id));
    selection.setSelection(allSelected ? [] : ids);
  };
  // Bug 5: suppress empty-state flash during post-upload navigation reflow.
  // The empty state only renders after the first effect tick (first paint settles),
  // preventing a brief empty-state flash before the RSC payload swap completes.
  const emptySubscribe = () => () => {};
  const hasMounted = useSyncExternalStore(emptySubscribe, () => true, () => false);

  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();

  // The search box is uncontrolled by the URL between keystrokes: typing updates
  // local state immediately and only settles into the URL (and a query) once the
  // user pauses. Filters and paging have no such lag, so they navigate directly.
  const [searchDraft, setSearchDraft] = useState(filters.search);

  // Always read the freshest props inside the debounce timer. Reading the
  // captured `filters` instead would let a timer armed before a filter change
  // land afterwards and resurrect the filters the user just cleared.
  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  // The search term already asked of the server — which leads filters.search
  // while a navigation is in flight.
  const requestedSearchRef = useRef(filters.search);

  function navigate(next: PoListFilters) {
    requestedSearchRef.current = next.search;
    const qs = buildPoListQuery(next);
    startTransition(() => {
      router.replace(`${pathname}${qs ? `?${qs}` : ''}`, { scroll: false });
    });
  }

  // Resync the box when the URL search changes from outside this component —
  // back button, or Clear filters. Skipped when the URL is merely echoing back a
  // search we requested, which on a slow response would otherwise rewind the box
  // to an earlier keystroke while the user is still typing.
  useEffect(() => {
    if (filters.search === requestedSearchRef.current) return;
    setSearchDraft(filters.search);
    requestedSearchRef.current = filters.search;
  }, [filters.search]);

  // Any change to what is being filtered resets to page 1 — staying on page 7 of
  // a result set that just shrank to two pages would show an empty table.
  function applyFilters(next: Omit<PoListFilters, 'page' | 'pageSize'>) {
    navigate({ ...filters, ...next, page: 1 });
  }

  function handleFiltersChange(newFilters: PoFilterState) {
    applyFilters({
      ...filters,
      status: newFilters.status,
      poType: newFilters.poType,
      store: newFilters.store,
      country: newFilters.country,
      dateFrom: newFilters.dateFrom,
      dateTo: newFilters.dateTo,
    });
  }

  useEffect(() => {
    if (searchDraft === requestedSearchRef.current) return;

    const timer = setTimeout(() => {
      navigate({ ...filtersRef.current, search: searchDraft, page: 1 });
    }, SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timer);
    // Keyed on the draft alone: the other inputs are read through refs so a
    // re-render mid-debounce cannot restart the timer or stale the payload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchDraft]);

  function handlePageChange(nextPage: number) {
    navigate({ ...filters, page: nextPage });
    // A page change that leaves the viewport mid-table reads as "nothing happened".
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleClearFilters() {
    setSearchDraft('');
    navigate(EMPTY_PO_LIST_FILTERS);
  }

  const filterState: PoFilterState = {
    status: filters.status,
    poType: filters.poType,
    store: filters.store,
    country: filters.country,
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
  };

  const filtersActive = hasActivePoFilters(filters);
  // stats.total counts the account, not the filtered page — so an account with
  // rows still shows the toolbar when a filter happens to match nothing.
  const hasPurchaseOrders = stats.total > 0;

  return (
    <div className="flex flex-col gap-4 pb-10">
      {/* Stat cards — account-wide, deliberately unaffected by the filters */}
      {hasPurchaseOrders && <PoStatsCards stats={stats} />}

      {/* Toolbar row */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Search input */}
        <div className="relative w-64 max-md:w-full">
          <Search className="text-muted-foreground absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" />
          <Input
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            placeholder="Search by PO #"
            className="pl-9"
            data-test="po-search-input"
          />
        </div>

        {/* Filter panel toggle + clear */}
        <PoFilterPanel filters={filterState} onFiltersChange={handleFiltersChange} />

        {/* Spacer */}
        <div className="flex-1" />

        {/* Download + Upload action group */}
        <div className="flex items-center gap-2">
          <DownloadTemplateButton accountSlug={accountSlug} />
          {canUpload && (
            <Button asChild data-test="upload-po-btn">
              <Link href={`/home/${accountSlug}/purchase-orders/upload`}>
                <Upload className="mr-2 h-4 w-4" />
                Upload PO
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* Record count */}
      {hasPurchaseOrders && (
        <p
          className="text-muted-foreground text-sm"
          aria-live="polite"
          data-test="po-record-count"
        >
          {totalCount} purchase order{totalCount === 1 ? '' : 's'}
          {filtersActive && stats.total !== totalCount ? ` of ${stats.total}` : ''}
        </p>
      )}

      {/* Table, zero-result state, or empty state */}
      {!hasPurchaseOrders && hasMounted ? (
        <PoEmptyState accountSlug={accountSlug} canUpload={canUpload} />
      ) : !hasPurchaseOrders ? (
        // Pre-mount: render a blank placeholder to avoid the post-upload
        // empty-state flash. Fresh data lands within the first effect tick.
        <div className="py-12" data-test="po-list-loading-skeleton" />
      ) : totalCount === 0 ? (
        <div className="text-muted-foreground py-8 text-center text-sm">
          <p>No purchase orders match your filters.</p>
          <Button variant="ghost" size="sm" className="mt-2" onClick={handleClearFilters}>
            Clear filters
          </Button>
        </div>
      ) : (
        <div
          className={isPending ? 'pointer-events-none opacity-60 transition-opacity' : undefined}
          data-test="po-list-results"
          data-pending={isPending ? 'true' : undefined}
        >
          <PoTable
            purchaseOrders={purchaseOrders}
            accountSlug={accountSlug}
            accountId={accountId}
            canAssign={canAssign}
            assignable={assignableVendors}
            lspDirectory={lspDirectory}
            isSelected={selection.isSelected}
            onToggleSelect={selection.toggle}
            onToggleAll={handleToggleAll}
            page={page}
            pageSize={pageSize}
            totalCount={totalCount}
            onPageChange={handlePageChange}
          />
        </div>
      )}

      {/* Spacer so the fixed bulk bar never covers the last row */}
      {canAssign && selection.count > 0 && <div className="h-16" />}

      {canAssign && (
        <PoBulkAssignBar
          accountId={accountId}
          count={selection.count}
          selectedIds={selection.selectedIds}
          sameRoute={selection.sameRoute}
          sharedOptions={selection.sharedOptions}
          lspDirectory={lspDirectory}
          onClear={selection.clear}
        />
      )}
    </div>
  );
}
