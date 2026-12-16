import { Suspense } from 'react';
import Link from 'next/link';
import { Plus, Upload } from 'lucide-react';

import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { Button } from '@kit/ui/button';
import { PageBody } from '@kit/ui/page';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { Trans } from '@kit/ui/trans';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';

import { TeamAccountLayoutPageHeader } from '../../_components/team-account-layout-page-header';
import { VendorRateCardUploadImproved } from '../../rate-cards/_components/vendor-rate-card-upload-improved';
import { RateCardFilterSection } from '../../rate-cards/_components/rate-card-filter-section';
import { RateCardListWithVendorClient } from '../../rate-cards/_components/rate-card-list-with-vendor-client';
import { PartnerRateCardStats } from './_components/partner-rate-card-stats';
import { RateCardBulkExportButton } from '../../rate-cards/_components/rate-card-bulk-export-button';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import {
  getAccountIdBySlug,
  getCarriersForFilter,
  getServiceTypesForFilter,
  getCurrenciesForFilter,
} from '../../rate-cards/_lib/server/rate-card-actions';
import { getPartnerRateCards } from '../../rate-cards/_lib/server/rate-card-partner-actions';
import { checkIsPartnerWithRelationship } from '../../_lib/server/get-partner-relationship';
import { requireAccountType } from '../../_lib/server/require-account-type';

interface PartnerRateCardsPageProps {
  params: Promise<{
    account: string;
  }>;
  searchParams: Promise<{
    search?: string;
    status?: string;
    carrier?: string;
    service_type?: string;
    currency?: string;
    page?: string;
    tab?: string;
    date_from?: string;
    date_to?: string;
  }>;
}

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  const title = i18n.t('partner:rateCards.pageTitle', 'Partner Rate Cards');

  return {
    title,
  };
};

async function PartnerRateCardsPage(props: PartnerRateCardsPageProps) {
  const { params, searchParams } = props;
  
  const awaitedParams = await params;
  const awaitedSearchParams = await searchParams;
  
  const accountSlug = awaitedParams.account;
  await requireAccountType(accountSlug, 'lsp');
  const accountId = await getAccountIdBySlug(accountSlug);
  const activeTab = awaitedSearchParams.tab || 'list';
  
  // Get current user and check partner status
  const user = await requireUserInServerComponent();
  const { isPartner, partnerRelationship } = await checkIsPartnerWithRelationship(user.id, accountId);
  
  if (!isPartner || !partnerRelationship) {
    return (
      <>
        <TeamAccountLayoutPageHeader
          account={accountSlug}
          title={<Trans i18nKey={'partner:rateCards.pageTitle'} defaults="Partner Rate Cards" />}
          description={<AppBreadcrumbs />}
        />
        <PageBody>
          <div className="text-center py-8">
            <p className="text-sm text-red-600">
              You do not have partner access to this account.
            </p>
          </div>
        </PageBody>
      </>
    );
  }

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={accountSlug}
        title={<Trans i18nKey={'partner:rateCards.pageTitle'} defaults="Partner Rate Cards" />}
        description={<AppBreadcrumbs />}
      />
      
      <PageBody>
        <div className="space-y-6">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold tracking-tight">Rate Cards</h1>
              <p className="text-muted-foreground">
                Create and manage rate cards for your LSP partner
              </p>
            </div>
            <div className="flex gap-2">
              <RateCardBulkExportButton 
                accountId={accountId}
                accountSlug={accountSlug}
                filters={awaitedSearchParams}
              />
              <Link href={`/home/${accountSlug}/partners/rate-cards/new`}>
                <Button>
                  <Plus className="mr-2 h-4 w-4" />
                  Create Rate Card
                </Button>
              </Link>
            </div>
          </div>

          {/* Stats Cards */}
          <Suspense fallback={<div>Loading stats...</div>}>
            <PartnerRateCardStats 
              accountId={accountId} 
              partnerRelationshipId={partnerRelationship.id}
            />
          </Suspense>

          {/* Main Content Tabs */}
          <Tabs defaultValue={activeTab} className="space-y-6">
            <TabsList>
              <TabsTrigger value="list">My Rate Cards</TabsTrigger>
              <TabsTrigger value="import">
                <Upload className="mr-2 h-4 w-4" />
                Bulk Import
              </TabsTrigger>
            </TabsList>

            <TabsContent value="list" className="space-y-6">
              <Suspense fallback={<div>Loading filters...</div>}>
                <RateCardManagementSection 
                  accountId={accountId} 
                  accountSlug={accountSlug}
                  searchParams={awaitedSearchParams}
                  partnerRelationshipId={partnerRelationship.id}
                />
              </Suspense>
            </TabsContent>

            <TabsContent value="import">
              <VendorRateCardUploadImproved 
                accountSlug={accountSlug}
                isVendor={false}
                accountType="lsp"
              />
            </TabsContent>
          </Tabs>
        </div>
      </PageBody>
    </>
  );
}

async function RateCardManagementSection({ 
  accountId, 
  accountSlug,
  searchParams,
  partnerRelationshipId
}: { 
  accountId: string;
  accountSlug: string;
  searchParams: Awaited<PartnerRateCardsPageProps['searchParams']>;
  partnerRelationshipId: string;
}) {
  let carriers, serviceTypes, currencies;

  try {
    // Fetch filter options in parallel
    [carriers, serviceTypes, currencies] = await Promise.all([
      getCarriersForFilter(),
      getServiceTypesForFilter(),
      getCurrenciesForFilter()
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
    currencies
  };

  return (
    <div className="space-y-6">
      {/* Filter Section */}
      <RateCardFilterSection
        filterOptions={filterOptions}
        searchParams={searchParams}
        accountSlug={accountSlug}
      />

      {/* Rate Cards List */}
      <Suspense fallback={<div>Loading rate cards...</div>}>
        <PartnerRateCardsList
          accountId={accountId}
          accountSlug={accountSlug}
          searchParams={searchParams}
          partnerRelationshipId={partnerRelationshipId}
        />
      </Suspense>
    </div>
  );
}

async function PartnerRateCardsList({
  accountId,
  accountSlug,
  searchParams,
  partnerRelationshipId
}: {
  accountId: string;
  accountSlug: string;
  searchParams: any;
  partnerRelationshipId: string;
}) {
  // Fetch partner's rate cards
  const rateCards = await getPartnerRateCards(accountId, partnerRelationshipId, searchParams);
  
  const noResultsMessage = {
    title: searchParams?.search 
      ? 'No rate cards match your search' 
      : 'No rate cards created yet',
    description: searchParams?.search
      ? 'Try adjusting your search criteria to find rate cards.'
      : 'Create your first rate card to submit to your LSP partner.',
    showCreateButton: !searchParams?.search
  };
  
  return (
    <RateCardListWithVendorClient
      rateCards={rateCards as any}
      accountSlug={accountSlug}
      accountType="lsp"
      noResultsMessage={noResultsMessage}
      showingFilteredResults={!!searchParams?.search}
      isVendor={false}
      vendorAccountId={null}
      lspAccountId={accountId}
      searchParams={searchParams}
    />
  );
}

export default withI18n(PartnerRateCardsPage);