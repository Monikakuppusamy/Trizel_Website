import { getRateCardsWithVendorInfo, getPendingApprovals } from '../_lib/server/rate-card-vendor-actions';
import { RateCardTabsClient } from './rate-card-tabs-client';
import { checkIsVendor } from '../../_lib/server/check-vendor-status';
import { getVendorAccountId } from '../../_lib/server/get-vendor-account';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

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

interface RateCardListWithTabsProps {
  accountId: string;
  accountSlug: string;
  accountType: 'lsp' | 'shipper';
  searchParams: Record<string, string | undefined>;
  filterOptions?: FilterOptions;
  isCustomer?: boolean;
}

export async function RateCardListWithTabs({
  accountId,
  accountSlug,
  accountType,
  searchParams,
  filterOptions,
  isCustomer = false
}: RateCardListWithTabsProps) {
  // Prepare filters from search params
  const filters = {
    vendor_id: searchParams.vendor_id,
    approval_status: searchParams.approval_status,
    search: searchParams.search,
    customer: searchParams.customer,
    lsp: searchParams.lsp,
    // Add new filters from search params
    origin: searchParams.origin,
    pol: searchParams.pol,
    pod: searchParams.pod,
    destination: searchParams.destination,
    service_type: searchParams.service_type,
    container_type: searchParams.container_type,
    carrier: searchParams.carrier,
    currency: searchParams.currency,
    effective_from: searchParams.effective_from,
    effective_to: searchParams.effective_to,
  };

  let rateCards, user, isVendor, vendorAccountId, pendingApprovals, hasPermission;

  try {
    // Cached — already resolved once per request by the parent page/layout.
    user = await requireUserInServerComponent();

    const [rateCardsResult, isVendorResult, permissionResult] = await Promise.all([
      getRateCardsWithVendorInfo(accountId, filters),
      checkIsVendor(user.id, accountId),
      getSupabaseServerClient().rpc('has_permission', {
        user_id: user.id,
        account_id: accountId,
        permission_name: 'rate_cards.approve'
      }),
    ]);

    rateCards = rateCardsResult;
    isVendor = isVendorResult;
    hasPermission = permissionResult.data;

    // For customers: don't pass accountId — their approval records have account_id = personal account,
    // not the LSP account. Use email-based lookup instead.
    const [vendorAccountIdResult, pendingApprovalsResult] = await Promise.all([
      isVendor ? getVendorAccountId(user.id, accountId) : Promise.resolve(null),
      getPendingApprovals(
        user.email || '',
        isCustomer ? undefined : accountId,
        isCustomer ? undefined : !!hasPermission,
      ),
    ]);

    vendorAccountId = vendorAccountIdResult;
    pendingApprovals = pendingApprovalsResult;
  } catch (error) {
    console.error('Error loading rate cards:', error);
    return (
      <div className="text-center py-8">
        <p className="text-red-500">Error loading rate cards. Please try again.</p>
      </div>
    );
  }

  const showingFilteredResults = Object.values(searchParams).some(v => v);

  const noResultsMessage = {
    title: showingFilteredResults
      ? 'No rate cards match your filters'
      : isCustomer
        ? 'No rate cards assigned yet'
        : accountType === 'lsp'
          ? 'No rate cards submitted yet'
          : 'No rate cards from vendors yet',
    description: showingFilteredResults
      ? 'Try adjusting your search criteria or filters to find rate cards.'
      : isCustomer
        ? 'Rate cards assigned to you will appear here.'
        : accountType === 'lsp'
          ? 'Submit rate cards to your customers for approval.'
          : 'Invite vendors to submit their rate cards for your approval.',
    showCreateButton: !showingFilteredResults && accountType === 'lsp' && !isCustomer
  };

  // Render the client component with tabs
  return (
    <RateCardTabsClient
      rateCards={rateCards as any}
      accountSlug={accountSlug}
      accountType={accountType}
      noResultsMessage={noResultsMessage}
      showingFilteredResults={showingFilteredResults}
      isVendor={isVendor}
      vendorAccountId={vendorAccountId}
      lspAccountId={accountId}
      filterOptions={filterOptions}
      searchParams={searchParams}
      pendingApprovals={pendingApprovals}
      userEmail={user.email || ''}
      hasApprovePermission={!!hasPermission}
      isCustomer={isCustomer}
    />
  );
}