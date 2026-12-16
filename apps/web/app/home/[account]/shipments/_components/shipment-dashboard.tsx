'use client';

import { useState, useTransition, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from '@kit/ui/sonner';
import { Button } from '@kit/ui/button';
import { Card, CardContent } from '@kit/ui/card';
import { Upload, FileUp, Layers, CalendarClock } from 'lucide-react';
import { If } from '@kit/ui/if';

import type { ShipmentListData, ShipmentPhaseTab } from '../_lib/server/shipment-queries';
import type { LspFilterOption } from '../_lib/server/shipment-scope';
import { fetchShipmentsAction } from '../_lib/server/shipment-actions';
import { ShipmentKpiCards } from './shipment-kpi-cards';
import { ShipmentPhaseTabs } from './shipment-phase-tabs';
import { ShipmentTable } from './shipment-table';
import { ShipmentTableSkeleton } from './shipment-table-skeleton';
import { GlobalSearchBar } from './global-search-bar';
import { ShipmentFilterPanel, type FilterState } from './shipment-filter-panel';
import { ShipmentEmptyState } from './shipment-empty-state';
import { CreateShipmentDialog } from './create-shipment-dialog';
import { EmailCardPlaceholder } from './email-card-placeholder';
import featureFlags from '~/config/feature-flags.config';
import { ListCutNotice } from '~/components/list-cut-notice';

import { ExportDropdown } from './export-dropdown';
import { LeadTimeSettingsDialog } from './lead-time-settings';
import { LspDocumentUploadZone } from './lsp-document-upload-zone';

const PAGE_SIZE = 50;

interface ShipmentDashboardProps {
  accountId: string;
  accountSlug: string;
  accountType: 'lsp' | 'shipper';
  initialData: ShipmentListData;
  canManageSettings: boolean;
  lspOptions: LspFilterOption[];
}

export function ShipmentDashboard({
  accountId,
  accountSlug,
  accountType,
  initialData,
  canManageSettings,
  lspOptions,
}: ShipmentDashboardProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  // List state
  const [data, setData] = useState<ShipmentListData>(initialData);
  const [activeTab, setActiveTab] = useState<ShipmentPhaseTab>('all');
  const [_page, setPage] = useState(1);
  const [filters, setFilters] = useState<FilterState>({
    destinationFilter: '',
    lspFilter: '',
    dateFrom: '',
    dateTo: '',
  });
  const [sort, setSort] = useState<{
    sortBy: 'eta' | 'etd' | 'at_risk' | null;
    sortDirection: 'asc' | 'desc' | null;
  }>({ sortBy: null, sortDirection: null });

  // Fetch updated data from server
  const fetchData = useCallback(
    (params: {
      tab: ShipmentPhaseTab;
      page: number;
      filterState: FilterState;
      sortState: { sortBy: 'eta' | 'etd' | 'at_risk' | null; sortDirection: 'asc' | 'desc' | null };
    }) => {
      startTransition(async () => {
        try {
          const result = await fetchShipmentsAction({
            accountId,
            tab: params.tab,
            search: '',
            page: params.page,
            pageSize: PAGE_SIZE,
            destinationFilter: params.filterState.destinationFilter || undefined,
            lspFilter: params.filterState.lspFilter || undefined,
            dateFrom: params.filterState.dateFrom || undefined,
            dateTo: params.filterState.dateTo || undefined,
            sortBy: params.sortState.sortBy,
            sortDirection: params.sortState.sortDirection,
          });
          setData(result);
        } catch (err) {
          toast.error('Failed to load shipments. Please try again.');
          console.error('Shipment fetch error:', err);
        }
      });
    },
    [accountId],
  );

  const handleTabChange = useCallback((tab: ShipmentPhaseTab) => {
    setActiveTab(tab);
    setPage(1);
    fetchData({ tab, page: 1, filterState: filters, sortState: sort });
  }, [filters, sort, fetchData]);

  const handleFiltersChange = useCallback((newFilters: FilterState) => {
    setFilters(newFilters);
    setPage(1);
    fetchData({ tab: activeTab, page: 1, filterState: newFilters, sortState: sort });
  }, [activeTab, sort, fetchData]);

  const handlePageChange = useCallback((newPage: number) => {
    setPage(newPage);
    fetchData({ tab: activeTab, page: newPage, filterState: filters, sortState: sort });
  }, [activeTab, filters, sort, fetchData]);

  const handleSortChange = useCallback((column: 'eta' | 'etd' | 'at_risk') => {
    // Same column: toggle direction. New column: default to descending (latest first).
    const nextDirection: 'asc' | 'desc' =
      sort.sortBy === column && sort.sortDirection === 'desc' ? 'asc' : 'desc';
    const next = { sortBy: column, sortDirection: nextDirection };
    setSort(next);
    setPage(1);
    fetchData({ tab: activeTab, page: 1, filterState: filters, sortState: next });
  }, [activeTab, filters, sort, fetchData]);

  const handleRowClick = (id: string) => {
    router.push(`/home/${accountSlug}/shipments/${id}`);
  };

  const handleShipmentCreated = useCallback(() => {
    // Refresh the list to show the newly created shipment
    fetchData({ tab: activeTab, page: 1, filterState: filters, sortState: sort });
  }, [activeTab, filters, sort, fetchData]);

  const showEmptyState = !isPending && data.shipments.length === 0;

  return (
    <div className="space-y-6 pb-10">
      {/* LSP-only: Upload zone and email placeholder cards (the email card shows only while email ingestion is on) */}
      <If condition={accountType === 'lsp'}>
        <div
          className={`grid grid-cols-1 gap-4 ${featureFlags.enableShipmentEmailIngestion ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}
        >
          {/* LEFT: Active upload zone card */}
          <Link href={`/home/${accountSlug}/shipments/upload`}>
            <Card className="border-muted-foreground/20 hover:border-primary/40 cursor-pointer border-2 border-dashed transition-colors">
              <CardContent className="flex items-start gap-3 pt-4">
                <FileUp className="text-muted-foreground mt-0.5 h-5 w-5 shrink-0" />
                <div className="flex flex-col gap-1">
                  <p className="text-sm font-medium">Upload Milestone Template</p>
                  <p className="text-muted-foreground text-xs">
                    Drag & drop CSV/XLSX or click to browse
                  </p>
                </div>
              </CardContent>
            </Card>
          </Link>

          {/* MIDDLE: Document upload zone */}
          <LspDocumentUploadZone accountId={accountId} accountSlug={accountSlug} />

          {/* RIGHT: Email placeholder card */}
          <EmailCardPlaceholder accountSlug={accountSlug} />
        </div>
      </If>

      {/* KPI Cards */}
      <ShipmentKpiCards kpis={data.kpis} />

      {/* Tabs + Controls row */}
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <ShipmentPhaseTabs activeTab={activeTab} onTabChange={handleTabChange} />
          <div className="flex items-center gap-2">
            {/* Hierarchy toggle — LSP only */}
            {accountType === 'lsp' && (
              <Button variant="outline" size="sm" asChild data-test="hierarchy-toggle-btn">
                <Link href={`/home/${accountSlug}/shipments/hierarchy`}>
                  <Layers className="mr-1.5 h-4 w-4" />
                  Hierarchy
                </Link>
              </Button>
            )}

            {/* Lead Time Settings — Customer Owner/Admin only (per CONTEXT.md: hidden from LSP, not read-only) */}
            {canManageSettings && (
              <LeadTimeSettingsDialog accountId={accountId} />
            )}

            {/* Upload Template button — visible for both account types */}
            <Button variant="outline" size="sm" asChild data-test="upload-template-btn">
              <Link href={`/home/${accountSlug}/shipments/upload`}>
                <Upload className="mr-2 h-4 w-4" />
                Upload Template
              </Link>
            </Button>

            {/* Update Target Delivery Dates button — visible for both account types */}
            <Button
              variant="outline"
              size="sm"
              asChild
              data-test="upload-target-dates-btn"
            >
              <Link href={`/home/${accountSlug}/shipments/upload-target-dates`}>
                <CalendarClock className="mr-2 h-4 w-4" />
                Update Target Dates
              </Link>
            </Button>

            <CreateShipmentDialog
              accountId={accountId}
              onCreated={handleShipmentCreated}
            />
            <ExportDropdown
              accountId={accountId}
              activeTab={activeTab}
              search=""
            />
          </div>
        </div>

        {/* Search + Filters */}
        <div className="flex items-center gap-3">
          <GlobalSearchBar accountId={accountId} accountSlug={accountSlug} />
        </div>
        <ShipmentFilterPanel filters={filters} onFiltersChange={handleFiltersChange} lspOptions={lspOptions} />
      </div>

      {/* Shipper accounts: email placeholder card (below KPI area), only while email ingestion is on */}
      <If condition={accountType !== 'lsp' && featureFlags.enableShipmentEmailIngestion}>
        <div className="mt-2">
          <EmailCardPlaceholder accountSlug={accountSlug} />
        </div>
      </If>

      <ListCutNotice truncated={data.truncated} shown={data.totalCount} noun="matching shipments" />

      {/* Table or skeleton or empty state */}
      {isPending ? (
        <ShipmentTableSkeleton />
      ) : showEmptyState ? (
        <ShipmentEmptyState type="tab" activeTab={activeTab} />
      ) : (
        <ShipmentTable
          shipments={data.shipments}
          totalCount={data.totalCount}
          page={data.page}
          pageSize={data.pageSize}
          accountId={accountId}
          accountSlug={accountSlug}
          onRowClick={handleRowClick}
          onPageChange={handlePageChange}
          sortBy={sort.sortBy}
          sortDirection={sort.sortDirection}
          onSortChange={handleSortChange}
        />
      )}
    </div>
  );
}
