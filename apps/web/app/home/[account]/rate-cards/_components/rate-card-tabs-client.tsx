'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { Badge } from '@kit/ui/badge';
import { FileText, Archive, Clock, Package } from 'lucide-react';
import { RateCardListWithVendorClient } from './rate-card-list-with-vendor-client';
import { RateCardFiltersPanel } from './rate-card-filters-panel';
import { PendingApprovalsList } from './pending-approvals-list';
import { parseDateFromDatabase } from '~/lib/utils/date-format';

interface RateCard {
  id: string;
  rate_card_id: string;
  rate_card_name: string;
  approval_status: string | null;
  approval_metadata?: {
    needs_review?: boolean;
    needs_review_reason?: string;
    flagged_at?: string;
  } | null;
  is_active: boolean;
  effective_from: string;
  effective_to: string | null;
  account_id?: string | null;
  vendor_account_id?: string | null;
  vendor_account?: {
    id: string;
    name: string;
    account_type?: string;
  } | null;
  vendor_relationship?: {
    vendor_name: string;
  } | null;
  customer?: any;
  lane_pairs?: Array<{ count: number }>;
  [key: string]: any;
}

interface FilterOptions {
  carriers: Array<{ id: string; carrier_name: string }>;
  serviceTypes: Array<{ id: string; service_type: string }>;
  currencies: Array<{ id: string; currency_code: string }>;
  customers?: Array<{ id: string; name: string }>;
  lsps?: Array<{ id: string; name: string; picture_url?: string; rate_card_count?: number }>;
  origins?: Array<{ id: string; name: string }>;
  destinations?: Array<{ id: string; name: string }>;
  ports?: Array<{ id: string; name: string; type: 'POL' | 'POD' }>;
  containerTypes?: Array<{ id: string; name: string }>;
}

interface RateCardTabsClientProps {
  rateCards: RateCard[];
  accountSlug: string;
  accountType: 'lsp' | 'shipper';
  noResultsMessage: {
    title: string;
    description: string;
    showCreateButton: boolean;
  };
  showingFilteredResults: boolean;
  isVendor: boolean;
  vendorAccountId: string | null;
  lspAccountId?: string;
  filterOptions?: FilterOptions;
  searchParams: Record<string, string | undefined>;
  pendingApprovals?: any[];
  userEmail?: string;
  hasApprovePermission?: boolean;
  isCustomer?: boolean;
}

export function RateCardTabsClient({
  rateCards,
  accountSlug,
  accountType,
  noResultsMessage,
  showingFilteredResults,
  isVendor,
  vendorAccountId,
  lspAccountId,
  filterOptions,
  searchParams,
  pendingApprovals = [],
  userEmail = '',
  hasApprovePermission = false,
  isCustomer = false,
}: RateCardTabsClientProps) {
  const router = useRouter();
  const urlSearchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<'active' | 'history' | 'pending' | 'templates'>('active');
  const [filters, setFilters] = useState({
    lsp: searchParams.lsp || '',
    vendor: searchParams.vendor_id || '',
    effectiveFrom: searchParams.effective_from || '',
    effectiveTo: searchParams.effective_to || '',
    origin: searchParams.origin || '',
    pol: searchParams.pol || '',
    pod: searchParams.pod || '',
    destination: searchParams.destination || '',
    serviceType: searchParams.service_type || '',
    containerType: searchParams.container_type || '',
    carrier: searchParams.carrier || '',
    currency: searchParams.currency || '',
    search: searchParams.search || '',
  });

  // Filter rate cards based on active/history/templates tab
  const now = new Date();
  
  // Filter templates (LSP master rate cards)
  const templateRateCards = rateCards.filter(rc => {
    // Template condition: only for LSP accounts where they created the rate card
    if (accountType === 'lsp') {
      return rc.customer && rc.customer.id === lspAccountId && !rc.vendor_relationship;
    }
    return false; // No templates for shipper accounts
  });
  
  // Filter active rate cards (excluding templates)
  const activeRateCards = rateCards.filter(rc => {
    // Exclude templates from active cards (only for LSP accounts)
    if (accountType === 'lsp' && rc.customer && rc.customer.id === lspAccountId && !rc.vendor_relationship) {
      return false;
    }
    
    // For LSP accounts: show draft and approved rate cards
    if (accountType === 'lsp') {
      // Show drafts and approved rate cards
      if (rc.approval_status === 'rejected') return false;
      
      // Check effective dates for approved rate cards
      if (rc.approval_status === 'approved') {
        const effectiveFrom = rc.effective_from ? (parseDateFromDatabase(rc.effective_from) ?? null) : null;
        const effectiveTo = rc.effective_to ? (parseDateFromDatabase(rc.effective_to) ?? null) : null;
        
        // If no effective dates, consider it active
        if (!effectiveFrom && !effectiveTo) return true;
        
        // Check if current date is within effective range
        if (effectiveFrom && effectiveFrom > now) return false; // Future rate card
        if (effectiveTo && effectiveTo < now) return false; // Expired rate card
      }
      
      return true; // Include drafts and valid approved rate cards
    }
    
    // For shipper accounts: show rate cards assigned to them by LSPs
    // These should be rate cards where the shipper is the customer (account_id)
    // and they have been assigned by an LSP (vendor_account_id is not null)
    // Also show vendor-uploaded rate cards (draft status, has vendor_relationship_id)

    // For vendors viewing their own uploaded rate cards:
    // Show their drafts and pending approval rate cards
    if (isVendor && rc.vendor_account_id === vendorAccountId) {
      // Show drafts, pending_approval, and approved rate cards for vendors
      if (rc.approval_status === 'rejected') return false;
      return true;
    }

    // For shipper/LSP viewing assigned rate cards:
    if (rc.account_id !== lspAccountId) {
      return false; // Only show rate cards assigned to this shipper
    }
    if (!rc.is_active) return false;
    if (rc.approval_status !== 'approved') return false;

    const effectiveFrom = rc.effective_from ? (parseDateFromDatabase(rc.effective_from) ?? null) : null;
    const effectiveTo = rc.effective_to ? (parseDateFromDatabase(rc.effective_to) ?? null) : null;

    // If no effective dates, consider it active
    if (!effectiveFrom && !effectiveTo) return true;

    // Check if current date is within effective range
    if (effectiveFrom && effectiveFrom > now) return false; // Future rate card
    if (effectiveTo && effectiveTo < now) return false; // Expired rate card

    return true;
  });

  // Filter history rate cards (excluding templates)
  const historyRateCards = rateCards.filter(rc => {
    // Exclude templates from history cards (only for LSP accounts)
    if (accountType === 'lsp' && rc.customer && rc.customer.id === lspAccountId && !rc.vendor_relationship) return false;
    
    // Include inactive, expired, or rejected rate cards
    if (!rc.is_active) return true;
    if (rc.approval_status === 'rejected') return true;
    
    const effectiveTo = rc.effective_to ? (parseDateFromDatabase(rc.effective_to) ?? null) : null;
    if (effectiveTo && effectiveTo < now) return true; // Expired
    
    // Also include old versions that are no longer the latest
    if (rc.approval_status === 'approved') {
      const effectiveFrom = rc.effective_from ? (parseDateFromDatabase(rc.effective_from) ?? null) : null;
      const isCurrentlyActive = 
        rc.is_active && 
        (!effectiveFrom || effectiveFrom <= now) && 
        (!effectiveTo || effectiveTo >= now);
      
      return !isCurrentlyActive;
    }
    
    return false;
  });

  const handleFilterChange = (newFilters: typeof filters) => {
    setFilters(newFilters);
    
    // Update URL with new filters
    const params = new URLSearchParams(urlSearchParams.toString());
    
    // Map filter keys to URL param keys
    const filterMapping: Record<string, string> = {
      lsp: 'lsp',
      vendor: 'vendor_id',
      effectiveFrom: 'effective_from',
      effectiveTo: 'effective_to',
      origin: 'origin',
      pol: 'pol',
      pod: 'pod',
      destination: 'destination',
      serviceType: 'service_type',
      containerType: 'container_type',
      carrier: 'carrier',
      currency: 'currency',
      search: 'search',
    };
    
    // Update or remove each filter param
    Object.entries(newFilters).forEach(([key, value]) => {
      const paramKey = filterMapping[key as keyof typeof filterMapping];
      if (paramKey) {
        if (value) {
          params.set(paramKey, value);
        } else {
          params.delete(paramKey);
        }
      }
    });
    
    router.push(`/home/${accountSlug}/rate-cards?${params.toString()}`);
  };

  const displayedRateCards = 
    activeTab === 'active' ? activeRateCards : 
    activeTab === 'history' ? historyRateCards :
    activeTab === 'templates' ? templateRateCards :
    activeRateCards; // fallback

  return (
    <div className="space-y-6">
      {/* Filters Panel */}
      <RateCardFiltersPanel
        filters={filters}
        onFiltersChange={handleFilterChange}
        filterOptions={filterOptions}
        accountType={accountType}
      />

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'active' | 'history' | 'pending' | 'templates')}>
        <TabsList className="flex w-full max-w-4xl gap-2">
          <TabsTrigger value="active" className="flex items-center gap-2 text-xs">
            <FileText className="h-4 w-4 flex-shrink-0" />
            <span className="truncate">{isCustomer ? 'My Rate Cards' : accountType === 'lsp' ? 'Customer Rate Cards' : 'Assigned Rate Cards'}</span>
            <Badge variant="secondary" className="ml-1 flex-shrink-0">
              {activeRateCards.length}
            </Badge>
          </TabsTrigger>
          
          {/* Show Templates tab only for LSP accounts (not customers) */}
          {accountType === 'lsp' && !isCustomer && (
            <TabsTrigger value="templates" className="flex items-center gap-2 text-xs">
              <Package className="h-4 w-4 flex-shrink-0" />
              <span className="truncate">Uploaded Rate Cards</span>
              <Badge variant="secondary" className="ml-1 flex-shrink-0">
                {templateRateCards.length}
              </Badge>
            </TabsTrigger>
          )}
          
          {/* Show Pending Approvals tab for LSPs, shippers with approval permission, and customers */}
          {((!isCustomer && accountType === 'lsp') || isCustomer || (accountType === 'shipper' && hasApprovePermission)) && (
            <TabsTrigger value="pending" className="flex items-center gap-2 text-xs">
              <Clock className="h-4 w-4 flex-shrink-0" />
              <span className="truncate">Pending Approvals</span>
              <Badge variant="secondary" className="ml-1 flex-shrink-0">
                {pendingApprovals.length}
              </Badge>
            </TabsTrigger>
          )}
          
          <TabsTrigger value="history" className="flex items-center gap-2 text-xs">
            <Archive className="h-4 w-4 flex-shrink-0" />
            <span className="truncate">Rate Card History</span>
            <Badge variant="secondary" className="ml-1 flex-shrink-0">
              {historyRateCards.length}
            </Badge>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="active" className="mt-6">
          <RateCardListWithVendorClient
            rateCards={displayedRateCards as any}
            accountSlug={accountSlug}
            accountType={accountType}
            noResultsMessage={{
              ...noResultsMessage,
              title: showingFilteredResults
                ? 'No active rate cards match your filters'
                : 'No active rate cards',
              description: showingFilteredResults
                ? 'Try adjusting your filters to find active rate cards.'
                : 'All rate cards are either expired, inactive, or pending approval.',
            }}
            showingFilteredResults={showingFilteredResults}
            isVendor={isVendor}
            vendorAccountId={vendorAccountId}
            lspAccountId={lspAccountId}
            isCustomer={isCustomer}
            filterOptions={filterOptions}
            searchParams={searchParams}
          />
        </TabsContent>

        <TabsContent value="pending" className="mt-6">
          {((!isCustomer && accountType === 'lsp') || isCustomer || (accountType === 'shipper' && hasApprovePermission)) ? (
            <PendingApprovalsList
              approvals={pendingApprovals}
              accountSlug={accountSlug}
              userEmail={userEmail}
              hasApprovePermission={hasApprovePermission}
            />
          ) : (
            <div className="text-center py-8">
              <p className="text-muted-foreground">
                Pending approvals are only available for LSP accounts or shippers with approval permissions.
              </p>
            </div>
          )}
        </TabsContent>

        <TabsContent value="templates" className="mt-6">
          {accountType === 'lsp' ? (
            <RateCardListWithVendorClient
              rateCards={displayedRateCards as any}
              accountSlug={accountSlug}
              accountType={accountType}
              noResultsMessage={{
                title: showingFilteredResults
                  ? 'No uploaded rate cards match your filters'
                  : 'No uploaded rate cards found',
                description: showingFilteredResults
                  ? 'Try adjusting your filters to find uploaded rate cards.'
                  : 'Upload rate cards using the Upload Rate Card button to get started.',
                showCreateButton: !showingFilteredResults
              }}
              showingFilteredResults={showingFilteredResults}
              isVendor={isVendor}
              vendorAccountId={vendorAccountId}
              lspAccountId={lspAccountId}
              filterOptions={filterOptions}
              searchParams={searchParams}
            />
          ) : (
            <div className="text-center py-8">
              <p className="text-muted-foreground">
                Uploaded rate cards are only available for LSP accounts.
              </p>
            </div>
          )}
        </TabsContent>

        <TabsContent value="history" className="mt-6">
          <RateCardListWithVendorClient
            rateCards={displayedRateCards as any}
            accountSlug={accountSlug}
            accountType={accountType}
            noResultsMessage={{
              ...noResultsMessage,
              title: showingFilteredResults
                ? 'No historical rate cards match your filters'
                : 'No rate card history',
              description: showingFilteredResults
                ? 'Try adjusting your filters to find historical rate cards.'
                : 'No expired, inactive, or previous versions of rate cards found.',
            }}
            showingFilteredResults={showingFilteredResults}
            isVendor={isVendor}
            vendorAccountId={vendorAccountId}
            lspAccountId={lspAccountId}
            isCustomer={isCustomer}
            filterOptions={filterOptions}
            searchParams={searchParams}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}