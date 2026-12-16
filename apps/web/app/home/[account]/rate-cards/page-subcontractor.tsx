import { Suspense } from 'react';
import Link from 'next/link';
import { Plus, Upload, Send } from 'lucide-react';

import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { Button } from '@kit/ui/button';
import { PageBody } from '@kit/ui/page';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { Trans } from '@kit/ui/trans';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';

import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';
import { VendorRateCardUploadImproved } from './_components/vendor-rate-card-upload-improved';
import { RateCardFilterSection } from './_components/rate-card-filter-section';
import { SubcontractorRateCardList } from './_components/subcontractor-rate-card-list';
import { RateCardStatsCards } from './_components/rate-card-stats-cards';
import { RateCardBulkExportButton } from './_components/rate-card-bulk-export-button';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import {
  getAccountIdBySlug,
  getCarriersForFilter,
  getServiceTypesForFilter,
  getCurrenciesForFilter,
} from './_lib/server/rate-card-actions';
import { getSubcontractorRateCards } from './_lib/server/subcontractor-rate-card-actions';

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
    page?: string;
    tab?: string;
    date_from?: string;
    date_to?: string;
  }>;
}

async function getSubcontractorRelationship(userId: string, primaryLspAccountId: string) {
  const client = getSupabaseServerClient();
  
  // Get the subcontractor's account
  const { data: subcontractorAccount } = await client
    .from('accounts')
    .select('id, name')
    .eq('primary_owner_user_id', userId)
    .eq('is_personal_account', true)
    .single();
    
  if (!subcontractorAccount) return null;
  
  // Get the relationship with the primary LSP
  const { data: relationship } = await client
    .from('subcontractor_relationships')
    .select(`
      id,
      markup_percentage,
      markup_type,
      status,
      primary_lsp_account:accounts!subcontractor_relationships_primary_lsp_account_id_fkey(
        id,
        name,
        slug
      )
    `)
    .eq('subcontractor_account_id', subcontractorAccount.id)
    .eq('primary_lsp_account_id', primaryLspAccountId)
    .eq('status', 'active')
    .single();
    
  return relationship;
}

async function getCurrentUserEmail() {
  const client = getSupabaseServerClient();
  const { data: { user } } = await client.auth.getUser();
  return user?.email || '';
}

export default async function RateCardsPageForSubcontractor(props: RateCardsPageProps) {
  const { params, searchParams } = props;
  
  const awaitedParams = await params;
  const awaitedSearchParams = await searchParams;
  
  const accountSlug = awaitedParams.account;
  const accountId = await getAccountIdBySlug(accountSlug);
  
  if (!accountId) {
    throw new Error('Account not found');
  }
  
  // Get subcontractor relationship
  const client = getSupabaseServerClient();
  const { data: { user } } = await client.auth.getUser();
  
  if (!user) {
    throw new Error('Not authenticated');
  }
  
  const relationship = await getSubcontractorRelationship(user.id, accountId);
  
  if (!relationship) {
    throw new Error('No active subcontractor relationship found');
  }
  
  // Get filter options
  const [carriers, serviceTypes, currencies] = await Promise.all([
    getCarriersForFilter(),
    getServiceTypesForFilter(),
    getCurrenciesForFilter(),
  ]);
  
  const activeTab = awaitedSearchParams.tab || 'my-rates';
  const userEmail = await getCurrentUserEmail();
  
  // Get the subcontractor's account
  const { data: subcontractorAccount } = await client
    .from('accounts')
    .select('id, name')
    .eq('primary_owner_user_id', user.id)
    .eq('is_personal_account', true)
    .single();
    
  if (!subcontractorAccount) {
    throw new Error('Subcontractor account not found');
  }
  
  return (
    <>
      <TeamAccountLayoutPageHeader
        account={accountSlug}
        title={<Trans i18nKey={'common:routes.rateCards'} />}
        description={<AppBreadcrumbs />}
      />
      
      <PageBody>
        <div className="space-y-6">
          {/* Subcontractor Info Card */}
          <Card>
            <CardHeader>
              <CardTitle>Subcontractor Dashboard</CardTitle>
              <CardDescription>
                Managing rate cards for {relationship.primary_lsp_account?.name}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 md:grid-cols-3">
                <div>
                  <p className="text-sm text-muted-foreground">Primary LSP</p>
                  <p className="font-medium">{relationship.primary_lsp_account?.name}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Markup Applied</p>
                  <p className="font-medium">
                    {((relationship.markup_percentage ?? 0) * 100).toFixed(0)}% {relationship.markup_type}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Relationship Status</p>
                  <p className="font-medium capitalize">{relationship.status}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Action Buttons */}
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-semibold">My Rate Cards</h2>
              <p className="text-muted-foreground">
                Submit and manage rate cards for {relationship.primary_lsp_account?.name}
              </p>
            </div>
            <div className="flex gap-2">
              <RateCardBulkExportButton 
                accountId={accountId}
                accountSlug={accountSlug}
                filters={awaitedSearchParams}
              />
              <Link href={`/home/${accountSlug}/rate-cards/upload`}>
                <Button>
                  <Upload className="mr-2 h-4 w-4" />
                  Upload Rate Card
                </Button>
              </Link>
              <Link href={`/home/${accountSlug}/rate-cards/new`}>
                <Button>
                  <Plus className="mr-2 h-4 w-4" />
                  Create Rate Card
                </Button>
              </Link>
            </div>
          </div>

          {/* Stats Cards */}
          <RateCardStatsCards
            accountId={accountId}
            filters={awaitedSearchParams}
            {...{ isSubcontractor: true } as any}
          />

          {/* Tabs */}
          <Tabs value={activeTab} className="space-y-4">
            <TabsList>
              <TabsTrigger value="my-rates">My Rate Cards</TabsTrigger>
              <TabsTrigger value="pending">Pending Approval</TabsTrigger>
              <TabsTrigger value="approved">Approved</TabsTrigger>
            </TabsList>

            <TabsContent value="my-rates" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>All Rate Cards</CardTitle>
                  <CardDescription>
                    View and manage all your submitted rate cards
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <RateCardFilterSection 
                    filterOptions={{
                      carriers,
                      serviceTypes,
                      currencies,
                      customers: []
                    }}
                    searchParams={awaitedSearchParams}
                    accountSlug={accountSlug}
                  />
                  <Suspense fallback={<div>Loading...</div>}>
                    <SubcontractorRateCardList
                      accountId={accountId}
                      accountSlug={accountSlug}
                      filters={awaitedSearchParams}
                      userEmail={userEmail}
                      subcontractorAccountId={subcontractorAccount.id}
                      rateCardsPromise={getSubcontractorRateCards(
                        subcontractorAccount.id,
                        awaitedSearchParams
                      ) as any}
                    />
                  </Suspense>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="pending" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>Pending Approval</CardTitle>
                  <CardDescription>
                    Rate cards awaiting approval from {relationship.primary_lsp_account?.name}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Suspense fallback={<div>Loading...</div>}>
                    <SubcontractorRateCardList
                      accountId={accountId}
                      accountSlug={accountSlug}
                      filters={{...awaitedSearchParams, approval_status: 'pending_approval'}}
                      userEmail={userEmail}
                      subcontractorAccountId={subcontractorAccount.id}
                      rateCardsPromise={getSubcontractorRateCards(
                        subcontractorAccount.id,
                        {...awaitedSearchParams, approval_status: 'pending_approval'}
                      ) as any}
                    />
                  </Suspense>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="approved" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>Approved Rate Cards</CardTitle>
                  <CardDescription>
                    Active rate cards available for use by {relationship.primary_lsp_account?.name}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Suspense fallback={<div>Loading...</div>}>
                    <SubcontractorRateCardList
                      accountId={accountId}
                      accountSlug={accountSlug}
                      filters={{...awaitedSearchParams, approval_status: 'approved'}}
                      userEmail={userEmail}
                      subcontractorAccountId={subcontractorAccount.id}
                      rateCardsPromise={getSubcontractorRateCards(
                        subcontractorAccount.id,
                        {...awaitedSearchParams, approval_status: 'approved'}
                      ) as any}
                    />
                  </Suspense>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>

          {/* Excel Upload Section */}
          <Card>
            <CardHeader>
              <CardTitle>Bulk Upload</CardTitle>
              <CardDescription>
                Upload multiple rate cards using our Excel template
              </CardDescription>
            </CardHeader>
            <CardContent>
              <VendorRateCardUploadImproved 
                accountSlug={accountSlug}
                isVendor={false}
                accountType="lsp"
              />
            </CardContent>
          </Card>
        </div>
      </PageBody>
    </>
  );
}