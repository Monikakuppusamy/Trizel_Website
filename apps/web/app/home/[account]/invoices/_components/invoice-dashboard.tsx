'use client';

import { useState, useCallback, useTransition, useRef } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { InvoiceList } from './invoice-list';
import { InvoiceListPagination } from './invoice-list-pagination';
import { InvoiceUploadSection } from './invoice-upload-section';
import { InvoiceFilterSection } from './invoice-filter-section';
import { ProcessPendingEmailsButton } from './process-pending-emails-button';
import { ReviewInvoicesList } from './review-invoices-list'; // New component
import { FailedInvoicesList } from './failed-invoices-list'; // NEWLY ADDED
import type { InvoiceDashboardData } from '../_lib/server/invoice-queries';
import { getInvoiceDashboardDataAction } from '../_lib/server/invoice-actions';

interface InvoiceDashboardProps {
  accountId: string;
  accountSlug: string;
  accountName: string;
  initialData: InvoiceDashboardData;
}

interface FilterState {
  search: string;
  status: string[];
  carriers: string[];
  dateRange: {
    from: string;
    to: string;
  };
  amountRange: {
    min: string;
    max: string;
  };
  hasDiscrepancies: boolean | null;
}

export function InvoiceDashboard({ accountId, accountSlug, accountName, initialData }: InvoiceDashboardProps) {
  const [filters, setFilters] = useState<FilterState>({
    search: '',
    status: [],
    carriers: [],
    dateRange: { from: '', to: '', },
    amountRange: { min: '', max: '', },
    hasDiscrepancies: null,
  });
  const [activeTab, setActiveTab] = useState('all'); // State for active tab
  const [dashboardData, setDashboardData] = useState<InvoiceDashboardData>(initialData);
  const [isRefreshing, startRefreshTransition] = useTransition();
  const lastRefreshTime = useRef<number>(0);
  // TRZ-522: the page of the invoice list on screen, so a refresh reloads the same page.
  const currentPage = useRef<number>(initialData.invoice_paging.page);

  // Load one page of the invoice list (and the summary) from the server.
  const loadPage = useCallback((page: number) => {
    startRefreshTransition(async () => {
      try {
        const result = await getInvoiceDashboardDataAction({
          accountId,
          paging: { page, pageSize: initialData.invoice_paging.pageSize },
        });
        if (result.success && result.data) {
          currentPage.current = result.data.invoice_paging.page;
          setDashboardData(result.data);
        } else {
          console.error('[Dashboard] Failed to load invoices:', result.error);
        }
      } catch (error) {
        console.error('[Dashboard] Error loading invoices:', error);
      }
    });
  }, [accountId, initialData.invoice_paging.pageSize]);

  const handleFiltersChange = (newFilters: FilterState) => {
    setFilters(newFilters);
    console.log('Filters changed:', newFilters);
  };

  // Refresh invoice data from server (with debounce to prevent excessive calls)
  const refreshInvoiceData = useCallback(async () => {
    const now = Date.now();
    const timeSinceLastRefresh = now - lastRefreshTime.current;

    // Debounce: Don't refresh if we refreshed less than 2 seconds ago
    if (timeSinceLastRefresh < 2000) {
      console.log('[Dashboard] Skipping refresh - too soon since last refresh');
      return;
    }

    lastRefreshTime.current = now;
    console.log('[Dashboard] Refreshing invoice data...');

    loadPage(currentPage.current);
  }, [loadPage]);

  const filteredInvoices = dashboardData.recent_invoices.filter((invoice) => {
    const matchesSearch = filters.search === '' || 
      invoice.invoice_number?.toLowerCase().includes(filters.search.toLowerCase()) ||
      invoice.bol_number?.toLowerCase().includes(filters.search.toLowerCase()) ||
      invoice.carrier?.carrier_name.toLowerCase().includes(filters.search.toLowerCase()) ||
      invoice.organization?.org_name.toLowerCase().includes(filters.search.toLowerCase());

    const matchesStatus = filters.status.length === 0 || filters.status.includes(invoice.status);
    
    const matchesDiscrepancies = filters.hasDiscrepancies === null ||
      (filters.hasDiscrepancies && invoice.discrepancy_count > 0) ||
      (!filters.hasDiscrepancies && invoice.discrepancy_count === 0);

    return matchesSearch && matchesStatus && matchesDiscrepancies;
  });
  
  const filteredCount = filteredInvoices.length;

  return (
    <div className="animate-in fade-in flex flex-col space-y-6 pb-36 duration-500">
      {/* Upload Section */}
      <InvoiceUploadSection
        accountId={accountId}
        accountSlug={accountSlug} // Pass accountSlug here
        onUploadComplete={(files) => {
          console.log('[Dashboard] Upload completed, refreshing invoice list:', files);
          // Refresh invoice list when extraction completes
          refreshInvoiceData();
        }}
      />

      {/* Dev/QA-only manual edge-fn trigger (hidden on prod) */}
      <ProcessPendingEmailsButton accountId={accountId} />

      {/* Filters and Search */}
      <InvoiceFilterSection
        onFiltersChange={handleFiltersChange}
        totalInvoices={dashboardData.invoice_paging.totalCount}
        filteredCount={filteredCount}
      />

      {/* Invoice List with Tabs */}
      <Tabs defaultValue="all" onValueChange={setActiveTab}>
        <TabsList className="grid w-full max-w-lg grid-cols-3">
          <TabsTrigger value="all">All Invoices</TabsTrigger>
          <TabsTrigger value="review">Invoices for Review</TabsTrigger>
          <TabsTrigger value="failed">Failed Invoices</TabsTrigger>
        </TabsList>
        <TabsContent value="all">
          <Card>
            <CardHeader>
              <CardTitle>All Invoices</CardTitle>
              <CardDescription>
                Complete list of freight invoices for {accountName}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <InvoiceList
                invoices={dashboardData.recent_invoices as any}
                accountSlug={accountSlug}
                searchTerm={filters.search}
                statusFilter={filters.status[0] || 'all'}
                onDeleteSuccess={refreshInvoiceData}
              />

              <InvoiceListPagination
                page={dashboardData.invoice_paging.page}
                pageSize={dashboardData.invoice_paging.pageSize}
                totalCount={dashboardData.invoice_paging.totalCount}
                disabled={isRefreshing}
                onPageChange={loadPage}
              />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="review">
          <ReviewInvoicesList accountId={accountId} accountSlug={accountSlug} />
        </TabsContent>
        <TabsContent value="failed">
          <FailedInvoicesList accountId={accountId} accountSlug={accountSlug} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
