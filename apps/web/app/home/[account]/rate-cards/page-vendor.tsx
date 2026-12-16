import { Suspense } from 'react';
import Link from 'next/link';
import { Plus, Upload, Send, Users, CheckCircle } from 'lucide-react';

import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { Button } from '@kit/ui/button';
import { PageBody } from '@kit/ui/page';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { Trans } from '@kit/ui/trans';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';

import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';
import { ExcelUploadWrapper } from './_components/excel-upload-wrapper';
import { RateCardFilterSection } from './_components/rate-card-filter-section';
import { RateCardListWithVendor } from './_components/rate-card-list-with-vendor';
import { RateCardStatsCards } from './_components/rate-card-stats-cards';
import { RateCardBulkExportButton } from './_components/rate-card-bulk-export-button';
import { ImportSampleRateCardsButton } from './_components/import-sample-rate-cards-button';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import {
  getAccountIdBySlug,
  getCarriersForFilter,
  getServiceTypesForFilter,
  getCurrenciesForFilter,
} from './_lib/server/rate-card-actions';
import { getPendingApprovals } from './_lib/server/rate-card-vendor-actions';

interface RateCardsPageProps {
  params: Promise<{
    account: string;
  }>;
  searchParams: Promise<{
    search?: string;
    status?: string;
    carrier?: string;
    service_type?: string;
    currency?: string;
    approval_status?: string;
    vendor_id?: string;
    page?: string;
    tab?: string;
    date_from?: string;
    date_to?: string;
  }>;
}

async function getAccountType(accountId: string): Promise<'lsp' | 'shipper'> {
  const client = getSupabaseServerClient();
  const { data } = await client
    .from('accounts')
    .select('account_type')
    .eq('id', accountId)
    .single();
  
  return (data?.account_type as 'lsp' | 'shipper') || 'shipper';
}

async function getVendorRelationships(accountId: string) {
  const client = getSupabaseServerClient();
  const { data } = await client
    .from('vendor_relationships')
    .select('*')
    .eq('shipper_account_id', accountId)
    .eq('vendor_status', 'active');
  
  return data || [];
}

async function getCurrentUserEmail() {
  const client = getSupabaseServerClient();
  const { data: { user } } = await client.auth.getUser();
  return user?.email || '';
}

export default async function RateCardsPageWithVendor(props: RateCardsPageProps) {
  const { params, searchParams } = props;
  
  const awaitedParams = await params;
  const awaitedSearchParams = await searchParams;
  
  const accountSlug = awaitedParams.account;
  const accountId = await getAccountIdBySlug(accountSlug);
  const accountType = await getAccountType(accountId);
  const activeTab = awaitedSearchParams.tab || 'list';
  
  // Get user email for pending approvals
  const userEmail = await getCurrentUserEmail();
  const pendingApprovals = accountType === 'shipper' 
    ? await getPendingApprovals(userEmail, accountId) 
    : [];

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={accountSlug}
        title={<Trans i18nKey={'common:routes.rate-cards'} />}
        description={<AppBreadcrumbs />}
      />
      
      <PageBody>
        <div className="space-y-6">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold tracking-tight">Rate Cards</h1>
              <p className="text-muted-foreground">
                {accountType === 'lsp' 
                  ? 'Submit and manage rate cards for your customers'
                  : 'Review and approve rate cards from your vendors'
                }
              </p>
            </div>
            <div className="flex gap-2">
              {accountType === 'lsp' ? (
                <>
                  <RateCardBulkExportButton 
                    accountId={accountId}
                    accountSlug={accountSlug}
                    filters={awaitedSearchParams}
                  />
                  <Link href={`/home/${accountSlug}/rate-cards/new`}>
                    <Button>
                      <Plus className="mr-2 h-4 w-4" />
                      Create Rate Card
                    </Button>
                  </Link>
                </>
              ) : (
                <>
                  <Link href={`/home/${accountSlug}/vendors`}>
                    <Button variant="outline">
                      <Users className="mr-2 h-4 w-4" />
                      Manage Vendors
                    </Button>
                  </Link>
                  {pendingApprovals.length > 0 && (
                    <Link href={`/home/${accountSlug}/rate-cards?tab=approvals`}>
                      <Button variant="outline">
                        <CheckCircle className="mr-2 h-4 w-4" />
                        Pending Approvals ({pendingApprovals.length})
                      </Button>
                    </Link>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Stats Cards */}
          <Suspense fallback={<div>Loading stats...</div>}>
            <RateCardStatsWithApprovals 
              accountId={accountId} 
              accountType={accountType}
              pendingApprovalsCount={pendingApprovals.length}
            />
          </Suspense>

          {/* Main Content Tabs */}
          <Tabs defaultValue={activeTab} className="space-y-6">
            <TabsList>
              <TabsTrigger value="list">
                {accountType === 'lsp' ? 'Customer Rate Cards' : 'Vendor Rate Cards'}
              </TabsTrigger>
              {accountType === 'lsp' && (
                <TabsTrigger value="import">
                  <Upload className="mr-2 h-4 w-4" />
                  Upload Rate Card
                </TabsTrigger>
              )}
              {accountType === 'shipper' && pendingApprovals.length > 0 && (
                <TabsTrigger value="approvals">
                  <CheckCircle className="mr-2 h-4 w-4" />
                  Pending Approvals ({pendingApprovals.length})
                </TabsTrigger>
              )}
            </TabsList>

            <TabsContent value="list" className="space-y-6">
              <Suspense fallback={<div>Loading filters...</div>}>
                <RateCardManagementSection 
                  accountId={accountId} 
                  accountSlug={accountSlug}
                  accountType={accountType}
                  searchParams={awaitedSearchParams}
                />
              </Suspense>
            </TabsContent>

            {accountType === 'lsp' && (
              <TabsContent value="import">
                <ExcelUploadWrapper accountSlug={accountSlug} />
              </TabsContent>
            )}

            {accountType === 'shipper' && (
              <TabsContent value="approvals">
                <PendingApprovalsSection 
                  approvals={pendingApprovals}
                  accountSlug={accountSlug}
                />
              </TabsContent>
            )}
          </Tabs>
        </div>
      </PageBody>
    </>
  );
}

async function RateCardManagementSection({ 
  accountId, 
  accountSlug,
  accountType,
  searchParams
}: { 
  accountId: string;
  accountSlug: string;
  accountType: 'lsp' | 'shipper';
  searchParams: Awaited<RateCardsPageProps['searchParams']>;
}) {
  let carriers, serviceTypes, currencies, vendors: any[];

  try {
    // Fetch filter options in parallel
    [carriers, serviceTypes, currencies, vendors] = await Promise.all([
      getCarriersForFilter(),
      getServiceTypesForFilter(),
      getCurrenciesForFilter(),
      accountType === 'shipper' ? getVendorRelationships(accountId) : Promise.resolve([])
    ]);
  } catch (error) {
    console.error('Error loading rate card management section:', error);
    return (
      <div className="text-center py-8">
        <p className="text-sm text-red-600">
          Error loading rate cards management. Please try again.
        </p>
      </div>
    );
  }

  const filterOptions = {
    carriers,
    serviceTypes,
    currencies,
    vendors: vendors.map((v: any) => ({
      id: v.id,
      name: v.vendor_name,
      code: v.vendor_code
    }))
  };

  return (
    <div className="space-y-6">
      {/* Filter Section */}
      <RateCardVendorFilterSection
        filterOptions={filterOptions}
        searchParams={searchParams}
        accountSlug={accountSlug}
        accountType={accountType}
      />

      {/* Rate Cards List */}
      <Suspense fallback={<div>Loading rate cards...</div>}>
        <RateCardListWithVendor
          accountId={accountId}
          accountSlug={accountSlug}
          accountType={accountType}
          searchParams={searchParams}
        />
      </Suspense>
    </div>
  );
}

function RateCardStatsWithApprovals({ 
  accountId, 
  accountType,
  pendingApprovalsCount 
}: { 
  accountId: string;
  accountType: 'lsp' | 'shipper';
  pendingApprovalsCount: number;
}) {
  return (
    <div className="grid gap-4 md:grid-cols-4">
      <RateCardStatsCards accountId={accountId} />
      
      {accountType === 'shipper' && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">
              Pending Approvals
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{pendingApprovalsCount}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Awaiting your review
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function PendingApprovalsSection({ 
  approvals,
  accountSlug 
}: { 
  approvals: any[];
  accountSlug: string;
}) {
  if (approvals.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Pending Approvals</CardTitle>
          <CardDescription>No rate cards pending your approval</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Pending Approvals</CardTitle>
        <CardDescription>
          Review and approve rate cards submitted by your vendors
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {approvals.map((approval) => (
            <div key={approval.id} className="border rounded-lg p-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-medium">
                    {approval.rate_card?.rate_card_name}
                  </h4>
                  <p className="text-sm text-muted-foreground">
                    From: {approval.rate_card?.vendor_relationship?.vendor_name}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Submitted: {new Date(approval.created_at).toLocaleDateString()}
                  </p>
                </div>
                <Link href={`/home/${accountSlug}/rate-cards/${approval.rate_card_id}/approve?approval=${approval.id}`}>
                  <Button>
                    Review & Approve
                  </Button>
                </Link>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function RateCardVendorFilterSection({ 
  filterOptions,
  searchParams,
  accountSlug,
  accountType
}: any) {
  // TODO: Implement enhanced filter section with vendor filters
  return <RateCardFilterSection {...{ filterOptions, searchParams, accountSlug }} />;
}