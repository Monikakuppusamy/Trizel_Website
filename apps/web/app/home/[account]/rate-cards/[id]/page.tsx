import Link from 'next/link';
import { notFound } from 'next/navigation';

import {
  Building2,
  DollarSign,
  Edit,
  MapPin,
  Plane,
  Send,
  Users,
} from 'lucide-react';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import { PageBody } from '@kit/ui/page';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { Trans } from '@kit/ui/trans';

import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';
import { resolveBaseCurrency } from '~/lib/server/resolve-base-currency';
import { parseDateFromDatabase } from '~/lib/utils/date-format';

import { TeamAccountLayoutPageHeader } from '../../_components/team-account-layout-page-header';
import { checkIsCustomer } from '../../_lib/server/check-customer-status';
import { checkIsVendor } from '../../_lib/server/check-vendor-status';
import { getVendorAccountId } from '../../_lib/server/get-vendor-account';
import { ArchiveRateCardDialog } from '../_components/archive-rate-card-dialog';
import { CreateVersionDialog } from '../_components/create-version-dialog';
import {
  DisplayCurrencyProvider,
  DisplayCurrencySelect,
} from '../_components/display-currency-context';
import { DynamicRatesToggle } from '../_components/dynamic-rates-toggle';
import { LanePairsAccordion } from '../_components/lane-pairs-accordion';
import { ManageApproversDialog } from '../_components/manage-approvers-dialog';
import { RateCardApprovalActions } from '../_components/rate-card-approval-actions';
import { RateCardApprovalHistory } from '../_components/rate-card-approval-history';
import { RateCardExpiringUpdatePrompt } from '../_components/rate-card-expiring-update-prompt';
import { RateCardExportButton } from '../_components/rate-card-export-button';
import { RateCardQuickUpdateDialog } from '../_components/rate-card-quick-update-dialog';
import { RateCardSummarySection } from '../_components/rate-card-summary-section';
import { RateCardVersionHistory } from '../_components/rate-card-version-history';
import { SubmitForApprovalDialog } from '../_components/submit-for-approval-dialog';
import { SummedChargesAlert } from '../_components/summed-charges-alert';
import { ValidationWarningsAlert } from '../_components/validation-warnings-alert';
import {
  ExchangeRateService,
  fillMissingBaseCurrencyAmounts,
} from '../_lib/server/exchange-rate-service';
import {
  getAccountIdBySlug,
  getRateCardById,
} from '../_lib/server/rate-card-actions';
import { isMultiCurrency } from '../_lib/utils/currency-helpers';

interface RateCardDetailPageProps {
  params: Promise<{
    account: string;
    id: string;
  }>;
}

function formatDate(dateString: string | null | undefined): string {
  if (!dateString) return 'N/A';
  const date = parseDateFromDatabase(dateString);
  if (!date || isNaN(date.getTime())) return 'N/A';
  const day = date.getDate().toString().padStart(2, '0');
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

export default async function RateCardDetailPage(
  props: RateCardDetailPageProps,
) {
  const { params } = props;
  const { id, account } = await params;
  const rateCardData = await getRateCardById(id, account);

  if (!rateCardData) {
    notFound();
  }

  const { rate_card: originalRateCard } = rateCardData;

  // Get account ID and type first
  const accountId = await getAccountIdBySlug(account);
  const client = getSupabaseServerClient();

  // Create a mutable copy of the rate card
  const rate_card = { ...originalRateCard };

  const lane_pairs = rate_card.lane_pairs || [];

  // Read base currency from the rate card. Default to the account base
  // currency (AUD) when unset, matching the comparison pages and upload path
  // so a NULL base is never mislabeled/converted as USD.
  const baseCurrency = rate_card.base_currency || 'AUD';

  // Calculate unique routes count (origin->POL->POD->destination)
  const uniqueRoutesCount = (() => {
    const routeSet = new Set();
    lane_pairs.forEach((lp) => {
      const routeKey = `${lp.origin_location_code || ''}->${lp.port_of_loading_code || ''}->${lp.port_of_discharge_code || ''}->${lp.delivery_location_code || ''}`;
      routeSet.add(routeKey);
    });
    return routeSet.size;
  })();

  const charge_mappings = lane_pairs.flatMap((lp) =>
    (lp.charges || []).map((charge) => ({
      ...charge,
      lane_pair: lp,
    })),
  );

  // Fill in any missing base-currency (e.g. AUD) amounts at read time for legacy
  // charges so the Amount column shows the conversion. Recomputed from the
  // correct charge->base cross-rate; non-null values are left untouched.
  const enriched_charge_mappings = await fillMissingBaseCurrencyAmounts(
    charge_mappings,
    baseCurrency,
    accountId,
  );

  // Display-currency selector data: list every currency from the master, plus
  // base->code rates so the Summary + Lane Pairs amounts can be shown in any
  // selected currency. Currencies without a rate stay selectable (flagged) and
  // fall back to base amounts.
  const { data: currencyRows } = await client
    .from('currencies')
    .select('currency_code, description')
    .order('currency_code');
  const currencyList = currencyRows ?? [];
  const otherCurrencyCodes = currencyList
    .map((c) => c.currency_code)
    .filter((code): code is string => Boolean(code) && code !== baseCurrency);

  let ratesFromBase: Record<string, number> = {};
  try {
    ratesFromBase = await new ExchangeRateService().getRates(
      baseCurrency,
      otherCurrencyCodes,
      undefined,
      accountId ?? undefined,
    );
  } catch {
    ratesFromBase = {};
  }

  const displayCurrencyOptions = currencyList.map((c) => {
    const code = c.currency_code;
    const r = ratesFromBase[code];
    return {
      code,
      description: c.description ?? code,
      hasRate:
        code === baseCurrency || (typeof r === 'number' && r > 0 && r !== 1),
    };
  });

  // Detect multi-currency charges for exchange rate info card
  const hasMultiCurrency = isMultiCurrency(charge_mappings, baseCurrency);

  // Get account type
  const { data: accountData } = await client
    .from('accounts')
    .select('account_type')
    .eq('id', accountId)
    .single();
  const accountType =
    (accountData?.account_type as 'lsp' | 'shipper') || 'shipper';

  // Check if current account is the owner of the rate card
  const isOwner =
    accountType === 'lsp'
      ? rate_card.vendor_account_id === accountId
      : rate_card.account_id === accountId && !rate_card.vendor_relationship_id;

  // Check if current user is a vendor or customer
  const user = await requireUserInServerComponent();
  const isVendor = await checkIsVendor(user.id, accountId);
  const isCustomer = await checkIsCustomer(user.id, accountId);

  // The viewer's own reporting currency — seeds the display-currency selector so
  // amounts open in their currency rather than whatever the card was priced in.
  const viewerBaseCurrency = await resolveBaseCurrency(user.id, accountId);

  if (rate_card.vendor_account_id) {
    // Vendor account fetched
  }

  const isViewingAssignedCard =
    rate_card.vendor_account_id && accountType === 'shipper';

  // Check if vendor created this rate card
  let isVendorOwnedCard = false;
  let vendorAccountId: string | null = null;
  if (isVendor) {
    vendorAccountId = await getVendorAccountId(user.id, accountId);

    if (vendorAccountId && rate_card.vendor_relationship) {
      const vendorRelAccountId =
        rate_card.vendor_relationship.vendor_account_id ||
        (rate_card.vendor_relationship.vendor_account as any)?.id;
      isVendorOwnedCard = vendorRelAccountId === vendorAccountId;
    }

    if (
      !isVendorOwnedCard &&
      vendorAccountId &&
      rate_card.vendor_relationship_id
    ) {
      const { data: vrCheck } = await client
        .from('vendor_relationships')
        .select('vendor_account_id')
        .eq('id', rate_card.vendor_relationship_id)
        .single();

      if (vrCheck && vrCheck.vendor_account_id === vendorAccountId) {
        isVendorOwnedCard = true;
      }
    }
  }

  const isAssignedCard =
    rate_card.vendor_account_id &&
    rate_card.account_id !== rate_card.vendor_account_id;
  const isVendorUploadedCard =
    isVendor && rate_card.vendor_relationship_id && isVendorOwnedCard;

  const canEdit =
    !isCustomer &&
    (accountType === 'lsp' || isOwner || isVendorOwnedCard) &&
    (accountType === 'lsp' || !isAssignedCard || isVendorUploadedCard);

  // Archive and reactivate belong to the party that owns the card, the same rule the database applies
  // (rate_cards_guard_signed_in_update): the partner user of a partner card, the vendor account of a
  // vendor card, the LSP of an assigned card, or the account itself for an internal card. canEdit is
  // wider (an LSP-type account that only received the card as a customer passes it), so the dialog
  // has its own test and a customer does not see a button that would be refused.
  let isPartnerOfCard = false;
  if ((rate_card as any).partner_relationship_id) {
    const { data: partnerRel } = await client
      .from('partner_relationships')
      .select('partner_user_id')
      .eq('id', (rate_card as any).partner_relationship_id)
      .maybeSingle();
    isPartnerOfCard = partnerRel?.partner_user_id === user.id;
  }

  // An internal card (no relationship, no vendor account) is the account's own. The database guard asks for
  // rate_cards.manage on the card's account there (has_permission, which counts custom roles too), so the
  // page asks the same question instead of treating every member of the account as the owner.
  let canManageInternalCard = false;
  if (
    !(rate_card as any).partner_relationship_id &&
    !rate_card.vendor_relationship_id &&
    !rate_card.vendor_account_id &&
    rate_card.account_id === accountId
  ) {
    const { data: mayManage } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: rate_card.account_id,
      permission_name: 'rate_cards.manage',
    });
    canManageInternalCard = mayManage === true;
  }

  const isOwningParty = (rate_card as any).partner_relationship_id
    ? isPartnerOfCard
    : rate_card.vendor_relationship_id
      ? isVendorOwnedCard
      : rate_card.vendor_account_id
        ? rate_card.vendor_account_id === accountId
        : canManageInternalCard;

  const canArchiveOrReactivate = canEdit && !isCustomer && isOwningParty;

  const canCreateVersion =
    !isCustomer &&
    (accountType === 'lsp' || isVendorOwnedCard) &&
    (accountType === 'lsp' || !isAssignedCard || isVendorUploadedCard);

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account}
        title={<Trans i18nKey={'common:routes.rate-cards'} />}
        description={<AppBreadcrumbs />}
      />
      <PageBody>
        <div className="space-y-6">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div>
                <h1 className="text-3xl font-bold tracking-tight">
                  {rate_card.rate_card_id}
                </h1>
                <p className="text-muted-foreground">
                  {rate_card.comments ||
                    'Rate card details and pricing structure'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {accountType === 'lsp' && !isCustomer && !isAssignedCard && (
                <Link href={`/home/${account}/rate-cards/${id}/spot-rates`}>
                  <Button variant="outline">
                    <DollarSign className="mr-2 h-4 w-4" />
                    Manage Spot Rates
                  </Button>
                </Link>
              )}
              <RateCardExportButton
                rateCard={rate_card}
                rateCardId={id}
                accountSlug={account}
              />
              {canEdit &&
                (rate_card as any).approval_status === 'draft' &&
                (rate_card as any).vendor_relationship && (
                  <SubmitForApprovalDialog
                    rateCardId={rate_card.id}
                    rateCardName={
                      (rate_card as any).rate_card_name || 'Rate Card'
                    }
                    customerName={
                      (rate_card as any).vendor_relationship?.shipper_account
                        ?.name || 'Customer'
                    }
                    customerAccountId={
                      (rate_card as any).vendor_relationship?.shipper_account
                        ?.id
                    }
                    trigger={
                      <Button variant="outline">
                        <Send className="mr-2 h-4 w-4" />
                        Submit for Approval
                      </Button>
                    }
                  />
                )}
              {((accountType === 'lsp' && !isCustomer) || isVendorOwnedCard) &&
                ((rate_card as any).approval_status === 'pending_approval' ||
                  (rate_card as any).approval_status === 'submitted' ||
                  (rate_card as any).approval_status === 'under_review') && (
                  <ManageApproversDialog
                    rateCardId={rate_card.id}
                    rateCardName={
                      (rate_card as any).rate_card_name || 'Rate Card'
                    }
                    currentApprovers={
                      (rate_card as any).rate_card_approvals || []
                    }
                    customerAccountId={
                      (rate_card as any).vendor_relationship?.shipper_account
                        ?.id || accountId
                    }
                    trigger={
                      <Button variant="outline">
                        <Users className="mr-2 h-4 w-4" />
                        Manage Approvers
                      </Button>
                    }
                  />
                )}
              {canCreateVersion &&
                ((rate_card as any).approval_status === 'approved' ||
                (rate_card as any).approval_status === 'rejected' ? (
                  <CreateVersionDialog
                    rateCardId={rate_card.id}
                    rateCardName={
                      (rate_card as any).rate_card_name ||
                      rate_card.rate_card_id
                    }
                    accountSlug={account}
                    rejectionContext={
                      (rate_card as any).approval_status === 'rejected'
                        ? ((rate_card as any).rate_card_comments || [])
                            .filter(
                              (c: any) =>
                                c.comment_type === 'rejection' ||
                                c.comment_type === 'revision_request',
                            )
                            .sort(
                              (a: any, b: any) =>
                                new Date(b.created_at).getTime() -
                                new Date(a.created_at).getTime(),
                            )[0]?.comment_text || 'Rate card was rejected'
                        : undefined
                    }
                  />
                ) : (
                  <>
                    {lane_pairs.length > 0 && (
                      <RateCardQuickUpdateDialog
                        rateCardId={rate_card.id}
                        accountId={accountId}
                        accountSlug={account}
                        lanePairs={lane_pairs as any}
                      />
                    )}
                    <Link href={`/home/${account}/rate-cards/${id}/edit`}>
                      <Button>
                        <Edit className="mr-2 h-4 w-4" />
                        Edit
                      </Button>
                    </Link>
                  </>
                ))}
              {canArchiveOrReactivate && (rate_card as any).approval_status === 'approved' && (
                <ArchiveRateCardDialog
                  rateCardId={rate_card.id}
                  rateCardName={
                    (rate_card as any).rate_card_name || rate_card.rate_card_id
                  }
                  isActive={(rate_card as any).is_active !== false}
                  versionNumber={(rate_card as any).version_number}
                  hasNewerVersion={(rate_card as any).version_number > 1}
                />
              )}
            </div>
          </div>

          {/* Approval Actions - show to customers (approvers) or non-submitting accounts */}
          {(rate_card as any).rate_card_approvals &&
            (isCustomer || rate_card.vendor_account_id !== accountId) && (
              <RateCardApprovalActions
                rateCardId={rate_card.id}
                accountId={accountId}
                approvals={(rate_card as any).rate_card_approvals || []}
                currentUserEmail={user.email || ''}
                approvalStatus={(rate_card as any).approval_status || 'draft'}
              />
            )}

          <ValidationWarningsAlert
            approvalMetadata={(rate_card as any).approval_metadata}
            rateCardId={id}
          />

          <SummedChargesAlert
            approvalMetadata={(rate_card as any).approval_metadata}
          />

          {/* Overview Cards */}
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  {isCustomer || isViewingAssignedCard
                    ? 'Vendor/LSP'
                    : 'Customer'}
                </CardTitle>
                <Building2 className="text-muted-foreground h-4 w-4" />
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-2">
                  {isCustomer || isViewingAssignedCard ? (
                    // rate_card.vendor_name is resolved server-side (getRateCardById) from
                    // the best available source — a human-entered vendor_relationships
                    // .vendor_name, a non-personal vendor_account.name, or (as a last
                    // resort) any other vendor_relationships row naming this same vendor
                    // account. It deliberately does NOT fall back to a *personal*
                    // vendor_account.name, since that defaults to the signup email's
                    // local-part (e.g. "agnieszka.ciechanska") until company onboarding
                    // completes — never render vendor_relationship_id (a raw UUID) here.
                    rate_card.vendor_name ? (
                      <>
                        {(rate_card.vendor_account?.picture_url ||
                          rate_card.vendor_relationship?.vendor_account
                            ?.picture_url) && (
                          <img
                            src={
                              rate_card.vendor_account?.picture_url ||
                              rate_card.vendor_relationship?.vendor_account
                                ?.picture_url
                            }
                            alt={rate_card.vendor_name}
                            className="h-8 w-8 rounded-full object-cover"
                          />
                        )}
                        <div>
                          <div className="text-xl font-bold">
                            {rate_card.vendor_name}
                          </div>
                          <p className="text-muted-foreground text-xs">
                            LSP Provider
                          </p>
                          {rate_card.vendor_relationship?.vendor_code && (
                            <p className="text-muted-foreground text-xs">
                              Code: {rate_card.vendor_relationship.vendor_code}
                            </p>
                          )}
                        </div>
                      </>
                    ) : (
                      <div>
                        <div className="text-xl font-bold">
                          Rate Card Provider
                        </div>
                        <p className="text-muted-foreground text-xs">
                          Provider information not available
                        </p>
                      </div>
                    )
                  ) : (
                    <>
                      {(rate_card as any).customer?.[0]?.customer_account ? (
                        <>
                          {(rate_card as any).customer[0].customer_account
                            .picture_url && (
                            <img
                              src={
                                (rate_card as any).customer[0].customer_account
                                  .picture_url
                              }
                              alt={
                                (rate_card as any).customer[0].customer_account
                                  .name || 'Customer'
                              }
                              className="h-8 w-8 rounded-full object-cover"
                            />
                          )}
                          <div>
                            <div className="text-xl font-bold">
                              {
                                (rate_card as any).customer[0].customer_account
                                  .name
                              }
                            </div>
                            <p className="text-muted-foreground text-xs">
                              Assigned Customer
                            </p>
                          </div>
                        </>
                      ) : (
                        <>
                          {rate_card.accounts?.picture_url && (
                            <img
                              src={rate_card.accounts.picture_url}
                              alt={rate_card.accounts?.name || 'Shipper'}
                              className="h-8 w-8 rounded-full object-cover"
                            />
                          )}
                          <div>
                            <div className="text-xl font-bold">
                              {rate_card.accounts?.name || 'Shipper'}
                            </div>
                            <p className="text-muted-foreground text-xs">
                              Shipper Account
                            </p>
                            {rate_card.vendor_relationship?.vendor_code && (
                              <p className="text-muted-foreground text-xs">
                                Code:{' '}
                                {rate_card.vendor_relationship.vendor_code}
                              </p>
                            )}
                          </div>
                        </>
                      )}
                    </>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Currency</CardTitle>
                <DollarSign className="text-muted-foreground h-4 w-4" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{baseCurrency}</div>
                <p className="text-muted-foreground text-xs">Base currency</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Service Type
                </CardTitle>
                <Plane className="text-muted-foreground h-4 w-4" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {rate_card.transport_mode?.transport_mode || 'N/A'}
                </div>
                <p className="text-muted-foreground text-xs">
                  Mode of transport
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Unique Routes
                </CardTitle>
                <MapPin className="text-muted-foreground h-4 w-4" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{uniqueRoutesCount}</div>
                <p className="text-muted-foreground text-xs">
                  Origin-destination routes
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Display-currency selector — controls Summary + Lane Pairs amounts */}
          <DisplayCurrencyProvider
            baseCurrency={baseCurrency}
            initialDisplayCurrency={viewerBaseCurrency}
            ratesFromBase={ratesFromBase}
          >
            <div className="flex items-center justify-between gap-4">
              <DisplayCurrencySelect currencies={displayCurrencyOptions} />
              <RateCardExpiringUpdatePrompt
                rateCard={rate_card as any}
                rateCardId={rate_card.id}
                accountId={accountId}
                accountSlug={account}
                lanePairs={lane_pairs as any}
              />
            </div>

            {/* Tabs */}
            <Tabs defaultValue="summary" className="space-y-4">
              <TabsList>
                <TabsTrigger value="summary">Summary</TabsTrigger>
                <TabsTrigger value="details">Details</TabsTrigger>
                <TabsTrigger value="lane-pairs">
                  Lane Pairs & Charges ({uniqueRoutesCount} Lane Pairs,{' '}
                  {lane_pairs.length} Lanes)
                </TabsTrigger>
                <TabsTrigger value="approvals">
                  Approvals & Comments
                </TabsTrigger>
                <TabsTrigger value="versions">Version History</TabsTrigger>
              </TabsList>

              <TabsContent value="summary" className="space-y-4">
                {/* Upload-time / current rate toggle (original UI) — drives the
                shared display context so amounts re-render on switch. */}
                {hasMultiCurrency && (
                  <DynamicRatesToggle
                    baseCurrency={baseCurrency}
                    charges={charge_mappings}
                    accountId={accountId}
                  />
                )}

                <RateCardSummarySection
                  rateCard={rate_card}
                  lanePairs={lane_pairs}
                  chargeMappings={enriched_charge_mappings}
                  baseCurrency={baseCurrency}
                  rateCardId={rate_card.id}
                />
              </TabsContent>

              <TabsContent value="details" className="space-y-4">
                <Card>
                  <CardHeader>
                    <CardTitle>Service Information</CardTitle>
                    <CardDescription>
                      Basic details and configuration of this rate card
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-4 md:grid-cols-2">
                      <div>
                        <label className="text-muted-foreground text-sm font-medium">
                          Rate Card ID
                        </label>
                        <p className="text-sm">{rate_card.rate_card_id}</p>
                      </div>
                      <div>
                        <label className="text-muted-foreground text-sm font-medium">
                          Status
                        </label>
                        <div className="mt-1">
                          <Badge variant="default">Active</Badge>
                        </div>
                      </div>
                      <div>
                        <label className="text-muted-foreground text-sm font-medium">
                          {isCustomer || isViewingAssignedCard
                            ? 'Vendor/LSP'
                            : 'Customer'}
                        </label>
                        <p className="text-sm">
                          {isCustomer || isViewingAssignedCard
                            ? // rate_card.vendor_name is resolved server-side — see the
                              // Overview card above for why it's the only source used here.
                              rate_card.vendor_name || 'Rate Card Provider'
                            : (rate_card as any).customer?.[0]?.customer_account
                                ?.name ||
                              rate_card.accounts?.name ||
                              'Shipper'}
                        </p>
                        <p className="text-muted-foreground mt-1 text-xs">
                          {isCustomer || isViewingAssignedCard
                            ? rate_card.vendor_account
                              ? 'LSP Provider'
                              : rate_card.vendor_relationship
                                ? 'Vendor'
                                : 'Rate Card Provider'
                            : (rate_card as any).customer?.[0]
                              ? 'Assigned Customer'
                              : 'Shipper Account'}
                        </p>
                      </div>
                      <div>
                        <label className="text-muted-foreground text-sm font-medium">
                          Base Currency
                        </label>
                        <p className="text-sm">{baseCurrency}</p>
                      </div>
                      <div>
                        <label className="text-muted-foreground text-sm font-medium">
                          Transit Time
                        </label>
                        <p className="text-sm">
                          {lane_pairs[0]?.transit_time_days
                            ? `${lane_pairs[0].transit_time_days} days`
                            : 'Not specified'}
                        </p>
                      </div>
                      <div>
                        <label className="text-muted-foreground text-sm font-medium">
                          Created
                        </label>
                        <p className="text-sm">
                          {formatDate(rate_card.created_at)}
                        </p>
                      </div>
                      <div>
                        <label className="text-muted-foreground text-sm font-medium">
                          Last Modified
                        </label>
                        <p className="text-sm">
                          {(rate_card as any).last_modified
                            ? formatDate((rate_card as any).last_modified)
                            : 'N/A'}
                        </p>
                      </div>
                    </div>
                    {rate_card.comments && (
                      <div>
                        <label className="text-muted-foreground text-sm font-medium">
                          Comments
                        </label>
                        <p className="mt-1 text-sm">{rate_card.comments}</p>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="lane-pairs" className="space-y-4">
                <LanePairsAccordion
                  lanePairs={lane_pairs as any}
                  charges={enriched_charge_mappings as any}
                  showCharges={true}
                  uniqueRoutesCount={uniqueRoutesCount}
                  baseCurrency={baseCurrency}
                />
              </TabsContent>

              <TabsContent value="approvals" className="space-y-4">
                <RateCardApprovalHistory
                  approvals={(rate_card as any).rate_card_approvals || []}
                  comments={(rate_card as any).rate_card_comments || []}
                  currentUserEmail={user.email}
                />
              </TabsContent>

              <TabsContent value="versions" className="space-y-4">
                <RateCardVersionHistory
                  rateCardId={rate_card.id}
                  accountSlug={account}
                />
              </TabsContent>
            </Tabs>
          </DisplayCurrencyProvider>
        </div>
      </PageBody>
    </>
  );
}
