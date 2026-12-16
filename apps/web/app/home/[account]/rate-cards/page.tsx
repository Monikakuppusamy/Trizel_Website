import { Suspense } from 'react';

import Link from 'next/link';
import { redirect } from 'next/navigation';

import { CheckCircle, Clock, Plus, Upload, Users } from 'lucide-react';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { Button } from '@kit/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';
import { getAccountSubscriptionStatus } from '~/lib/server/subscription-status';

import { EmailQueueMonitor } from '../_components/email-queue-monitor';
import { SubscriptionRequiredBanner } from '../_components/subscription-required-banner';
import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';
import { checkIsCustomer } from '../_lib/server/check-customer-status';
import { checkIsPartner } from '../_lib/server/check-partner-status';
import { checkIsSubcontractor } from '../_lib/server/check-subcontractor-status';
import { checkIsVendor } from '../_lib/server/check-vendor-status';
import { CustomerRateCardsView } from './_components/customer-rate-cards-view';
import { MergeVendorRateCards } from './_components/merge-vendor-rate-cards';
import { RateCardBulkExportButton } from './_components/rate-card-bulk-export-button';
import { RateCardFilterSection } from './_components/rate-card-filter-section';
import { RateCardList } from './_components/rate-card-list';
import { RateCardListWithTabs } from './_components/rate-card-list-with-tabs';
import { RateCardListWithVendor } from './_components/rate-card-list-with-vendor';
import { RateCardStatsCards } from './_components/rate-card-stats-cards';
import { getLanePairFilterOptions } from './_lib/server/get-lane-pair-filter-options';
import {
  getCarriersForFilter,
  getCurrenciesForFilter,
  getCustomersForFilter,
  getLSPsForFilter,
  getServiceTypesForFilter,
} from './_lib/server/rate-card-actions';
import RateCardsPageForSubcontractor from './page-subcontractor';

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
    customer?: string;
    approval_status?: string;
    vendor_id?: string;
    lsp?: string;
    page?: string;
    tab?: string;
    date_from?: string;
    date_to?: string;
  }>;
}

// Resolve the account id + type from the slug in a single query. Replaces the
// previous getAccountIdBySlug() -> getAccountType() serial pair (two round-trips
// on the same accounts row) with one read. Throws the same "Account not found"
// error as getAccountIdBySlug for a missing slug.
async function getAccountBySlug(
  accountSlug: string,
): Promise<{ id: string; accountType: 'lsp' | 'shipper' }> {
  const client = getSupabaseServerClient();
  const { data, error } = await client
    .from('accounts')
    .select('id, account_type')
    .eq('slug', accountSlug)
    .single();

  if (error || !data) {
    throw new Error('Account not found');
  }

  return {
    id: data.id,
    accountType: (data.account_type as 'lsp' | 'shipper') || 'shipper',
  };
}

async function getCurrentUserEmail() {
  const client = getSupabaseServerClient();
  const {
    data: { user },
  } = await client.auth.getUser();
  return user?.email || '';
}

async function checkHasApprovePermission(accountId: string) {
  const client = getSupabaseServerClient();
  const {
    data: { user },
  } = await client.auth.getUser();

  if (!user) return false;

  const { data: hasPermission } = await client.rpc('has_permission', {
    user_id: user.id,
    account_id: accountId,
    permission_name: 'rate_cards.approve',
  });

  return !!hasPermission;
}

async function getVendorRateCardInfo(userId: string, lspAccountId: string) {
  const client = getSupabaseServerClient();

  // Get vendor account
  const { data: vendorAccount } = await client
    .from('accounts')
    .select('id, name')
    .eq('primary_owner_user_id', userId)
    .eq('is_personal_account', true)
    .single();

  if (!vendorAccount) return null;

  // Get rate cards through vendor relationships
  const { data: vendorRelationships } = await client
    .from('vendor_relationships')
    .select(
      `
      id,
      shipper_account:shipper_account_id(name),
      rate_cards!rate_cards_vendor_relationship_id_fkey(
        id,
        approval_status,
        is_active
      )
    `,
    )
    .eq('vendor_account_id', vendorAccount.id);

  if (!vendorRelationships || vendorRelationships.length === 0) return null;

  // Count total rate cards and get unique shipper names
  let totalRateCards = 0;
  const shipperNames: string[] = [];

  vendorRelationships.forEach((vr: any) => {
    if (vr.rate_cards && vr.rate_cards.length > 0) {
      totalRateCards += vr.rate_cards.length;
    }
    if (vr.shipper_account?.name) {
      shipperNames.push(vr.shipper_account.name);
    }
  });

  if (totalRateCards === 0) return null;

  return {
    vendor_account_id: vendorAccount.id,
    vendor_name: vendorAccount.name,
    rate_card_count: totalRateCards,
    shipper_names: [...new Set(shipperNames)], // Remove duplicates
  };
}

export default async function RateCardsPage(props: RateCardsPageProps) {
  const { params, searchParams } = props;

  const awaitedParams = await params;
  const awaitedSearchParams = await searchParams;

  const accountSlug = awaitedParams.account;
  const { id: accountId, accountType } = await getAccountBySlug(accountSlug);
  const activeTab = awaitedSearchParams.tab || 'list';

  // Check if current user is a vendor, customer, subcontractor, or partner
  const user = await requireUserInServerComponent();
  const [isVendor, isCustomer, isSubcontractor, isPartner, subscriptionStatus] =
    await Promise.all([
      checkIsVendor(user.id, accountId),
      checkIsCustomer(user.id, accountId),
      checkIsSubcontractor(user.id, accountId),
      checkIsPartner(user.id, accountId),
      getAccountSubscriptionStatus(accountId),
    ]);

  // If user is a partner, redirect to partner rate cards page
  if (isPartner) {
    redirect(`/home/${accountSlug}/partners/rate-cards`);
  }

  // If user is a subcontractor, show subcontractor-specific view
  if (isSubcontractor) {
    return <RateCardsPageForSubcontractor {...props} />;
  }

  // Get vendor-specific data for shippers

  // Check for vendor rate cards that can be merged (for LSP accounts)
  const vendorInfo =
    accountType === 'lsp' && !isCustomer
      ? await getVendorRateCardInfo(user.id, accountId)
      : null;

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={accountSlug}
        title={<Trans i18nKey={'common:routes.rate-cards'} />}
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        {/* Check subscription status for LSP accounts */}
        {accountType === 'lsp' &&
        !subscriptionStatus.canAccessFeatures &&
        !isCustomer &&
        !isVendor ? (
          <SubscriptionRequiredBanner
            status={subscriptionStatus.status}
            message={subscriptionStatus.message || ''}
            accountSlug={accountSlug}
            isFullPage={true}
          />
        ) : (
          <>
            {/* Show customer-specific view for customers */}
            {isCustomer ? (
              <CustomerRateCardsView
                accountId={accountId}
                accountSlug={accountSlug}
                userId={user.id}
                filters={awaitedSearchParams}
              />
            ) : (
              <div className="space-y-6">
                {/* Merge Vendor Rate Cards Component (for LSP accounts) */}
                {accountType === 'lsp' && vendorInfo && (
                  <MergeVendorRateCards
                    lspAccountId={accountId}
                    vendorInfo={vendorInfo}
                  />
                )}

                {/* Header */}
                <div className="flex items-center justify-between">
                  <div>
                    <h1 className="text-3xl font-bold tracking-tight">
                      Rate Cards
                    </h1>
                    <p className="text-muted-foreground">
                      {accountType === 'lsp'
                        ? 'Manage your freight rate cards and pricing structures'
                        : 'View rate cards assigned to your account'}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {accountType === 'lsp' || isVendor ? (
                      <>
                        {!isVendor && (
                          <RateCardBulkExportButton
                            accountId={accountId}
                            accountSlug={accountSlug}
                            filters={awaitedSearchParams}
                          />
                        )}
                        <Link href={`/home/${accountSlug}/rate-cards/upload`}>
                          <Button>
                            <Upload className="mr-2 h-4 w-4" />
                            Upload Rate Card
                          </Button>
                        </Link>
                        <Link href={`/home/${accountSlug}/rate-cards/new`}>
                          <Button>
                            <Plus className="mr-2 h-4 w-4" />
                            {isVendor ? 'Create Rate Card' : 'Add Rate Card'}
                          </Button>
                        </Link>
                      </>
                    ) : (
                      <>
                        {!isVendor && (
                          <Link href={`/home/${accountSlug}/vendors`}>
                            <Button variant="outline">
                              <Users className="mr-2 h-4 w-4" />
                              Manage Vendors
                            </Button>
                          </Link>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Stats Cards */}
                <Suspense fallback={<div>Loading stats...</div>}>
                  <RateCardStatsCards accountId={accountId} />
                </Suspense>

                {/* Rate Cards Management */}
                <Suspense fallback={<div>Loading filters...</div>}>
                  <RateCardManagementSection
                    accountId={accountId}
                    accountSlug={accountSlug}
                    accountType={accountType}
                    searchParams={awaitedSearchParams}
                  />
                </Suspense>

                {/* Email Queue Monitor for Development */}
              </div>
            )}
          </>
        )}
      </PageBody>
    </>
  );
}

async function RateCardManagementSection({
  accountId,
  accountSlug,
  accountType,
  searchParams,
}: {
  accountId: string;
  accountSlug: string;
  accountType: 'lsp' | 'shipper';
  searchParams: Awaited<RateCardsPageProps['searchParams']>;
}) {
  let carriers,
    serviceTypes,
    currencies,
    customers,
    lsps: any,
    laneOptions: any;

  try {
    // Fetch filter options in parallel. Origin/destination/port/container-type
    // options now come from getLanePairFilterOptions in a SINGLE lane-pair scan
    // (was four separate scans of rate_card_lane_pairs).
    [carriers, serviceTypes, currencies, customers, lsps, laneOptions] =
      await Promise.all([
        getCarriersForFilter(),
        getServiceTypesForFilter(),
        getCurrenciesForFilter(),
        getCustomersForFilter(accountId),
        accountType === 'shipper'
          ? getLSPsForFilter(accountId)
          : Promise.resolve([]),
        getLanePairFilterOptions(accountId),
      ]);
  } catch (error) {
    console.error('Error loading rate card management section:', error);
    return (
      <div className="py-8 text-center">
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
    customers,
    lsps: accountType === 'shipper' ? lsps : undefined,
    origins: laneOptions.origins,
    destinations: laneOptions.destinations,
    ports: laneOptions.ports,
    containerTypes: laneOptions.containerTypes,
  };

  return (
    <div className="space-y-6">
      {/* Filter Section - Now integrated into table header */}
      {/* <RateCardFilterSection
        filterOptions={filterOptions}
        searchParams={searchParams}
        accountSlug={accountSlug}
      /> */}

      {/* Rate Cards List with Tabs and Integrated Filters */}
      <Suspense fallback={<div>Loading rate cards...</div>}>
        <RateCardListWithTabs
          accountId={accountId}
          accountSlug={accountSlug}
          accountType={accountType}
          searchParams={searchParams}
          filterOptions={filterOptions}
        />
      </Suspense>
    </div>
  );
}

async function RateCardStatsWithApprovals({
  accountId,
  accountType,
  pendingApprovalsCount,
}: {
  accountId: string;
  accountType: 'lsp' | 'shipper';
  pendingApprovalsCount: number;
}) {
  return (
    <>
      <RateCardStatsCards accountId={accountId} />

      {accountType === 'shipper' && pendingApprovalsCount > 0 && (
        <div className="mt-4 grid gap-4 md:grid-cols-1">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">
                Pending Approvals
              </CardTitle>
              <Clock className="h-4 w-4 text-yellow-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-yellow-600">
                {pendingApprovalsCount}
              </div>
              <p className="text-muted-foreground text-xs">
                Awaiting your review
              </p>
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}
