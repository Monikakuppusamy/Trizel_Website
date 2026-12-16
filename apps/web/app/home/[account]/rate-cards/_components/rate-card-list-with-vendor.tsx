import { getRateCardsWithVendorInfo } from '../_lib/server/rate-card-vendor-actions';
import { RateCardListWithVendorClient } from './rate-card-list-with-vendor-client';
import { RateCardListWithComparison } from './rate-card-list-with-comparison';
import { checkIsVendor } from '../../_lib/server/check-vendor-status';
import { getVendorAccountId } from '../../_lib/server/get-vendor-account';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';

interface FilterOptions {
  carriers: Array<{ id: string; carrier_name: string }>;
  serviceTypes: Array<{ id: string; service_type: string }>;
  currencies: Array<{ id: string; currency_code: string }>;
  customers?: Array<{ id: string; name: string }>;
  lsps?: Array<{ id: string; name: string; picture_url?: string; rate_card_count?: number }>;
}

interface RateCardListWithVendorProps {
  accountId: string;
  accountSlug: string;
  accountType: 'lsp' | 'shipper';
  searchParams: Record<string, string | undefined>;
  filterOptions?: FilterOptions;
  isCustomer?: boolean;
}

export async function RateCardListWithVendor({
  accountId,
  accountSlug,
  accountType,
  searchParams,
  filterOptions,
  isCustomer = false
}: RateCardListWithVendorProps) {
  const filters = {
    vendor_id: searchParams.vendor_id,
    approval_status: searchParams.approval_status,
    search: searchParams.search,
    customer: searchParams.customer,
    lsp: searchParams.lsp,
  };

  let rateCards, user, isVendor, vendorAccountId;

  try {
    rateCards = await getRateCardsWithVendorInfo(accountId, filters);

    // Check if current user is a vendor and get their account ID
    user = await requireUserInServerComponent();
    isVendor = await checkIsVendor(user.id, accountId);
    vendorAccountId = isVendor ? await getVendorAccountId(user.id, accountId) : null;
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
      : accountType === 'lsp'
        ? 'No rate cards submitted yet'
        : 'No rate cards from vendors yet',
    description: showingFilteredResults
      ? 'Try adjusting your search criteria or filters to find rate cards.'
      : accountType === 'lsp'
        ? 'Submit rate cards to your customers for approval.'
        : 'Invite vendors to submit their rate cards for your approval.',
    showCreateButton: !showingFilteredResults && accountType === 'lsp'
  };

  // Use comparison wrapper for shipper accounts with LSP rate cards
  if (accountType === 'shipper' && rateCards.some((rc: any) => (rc.vendor_account as any)?.account_type === 'lsp')) {
    return (
      <RateCardListWithComparison
        {...{
          rateCards: rateCards as any,
          accountId,
          accountSlug,
          accountType,
          noResultsMessage,
          showingFilteredResults,
          isVendor,
          vendorAccountId,
          isCustomer,
          filterOptions,
          searchParams,
        } as any}
      />
    );
  }

  // Default to regular list
  return (
    <RateCardListWithVendorClient
      rateCards={rateCards as any}
      accountSlug={accountSlug}
      accountType={accountType}
      noResultsMessage={noResultsMessage}
      showingFilteredResults={showingFilteredResults}
      isVendor={isVendor}
      vendorAccountId={vendorAccountId}
      lspAccountId={accountType === 'lsp' ? accountId : undefined}
      isCustomer={isCustomer}
      filterOptions={filterOptions}
      searchParams={searchParams}
    />
  );
}