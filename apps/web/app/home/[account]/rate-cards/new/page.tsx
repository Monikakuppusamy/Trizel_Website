import { PageBody } from '@kit/ui/page';
import { RateCardCreationForm } from '../_components/rate-card-creation-form';
import { getAccountIdBySlug } from '../_lib/server/rate-card-actions';
import { getVendorRelationshipsForLSP } from '../_lib/server/vendor-relationship-actions';
import { getAccountSubscriptionStatus } from '~/lib/server/subscription-status';
import { SubscriptionRequiredBanner } from '../_components/subscription-required-banner';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';
import { checkIsVendor } from '../../_lib/server/check-vendor-status';
import { checkIsCustomer } from '../../_lib/server/check-customer-status';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

interface NewRateCardPageProps {
  params: Promise<{
    account: string;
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

/**
 * Get the vendor relationship for a vendor user in a shipper's workspace.
 * Returns the vendor_relationship record linking the vendor to this shipper.
 */
async function getVendorRelationshipForUser(userId: string, shipperAccountId: string) {
  const client = getSupabaseServerClient();

  // Get the vendor's personal account (used as vendor_account_id in vendor_relationships)
  const { data: personalAccount } = await client
    .from('accounts')
    .select('id, name')
    .eq('primary_owner_user_id', userId)
    .eq('is_personal_account', true)
    .single();

  if (!personalAccount) return null;

  // Find the vendor relationship between the vendor's account and this shipper
  const { data: vendorRelationship } = await client
    .from('vendor_relationships')
    .select('id, vendor_name, vendor_code, shipper_account_id')
    .eq('vendor_account_id', personalAccount.id)
    .eq('shipper_account_id', shipperAccountId)
    .eq('vendor_status', 'active')
    .maybeSingle();

  if (!vendorRelationship) return null;

  // Get shipper account name
  const { data: shipperAccount } = await client
    .from('accounts')
    .select('id, name')
    .eq('id', shipperAccountId)
    .single();

  return {
    id: vendorRelationship.id,
    vendor_name: vendorRelationship.vendor_name || personalAccount.name,
    vendor_code: vendorRelationship.vendor_code,
    shipper_account: {
      id: shipperAccountId,
      name: shipperAccount?.name || 'Customer',
    },
  };
}

export default async function NewRateCardPage(props: NewRateCardPageProps) {
  const { account: accountSlug } = await props.params;

  // Get the current account ID
  const accountId = await getAccountIdBySlug(accountSlug);
  const accountType = await getAccountType(accountId);

  // Check user role and subscription status
  const user = await requireUserInServerComponent();
  const [isVendor, isCustomer, subscriptionStatus] = await Promise.all([
    checkIsVendor(user.id, accountId),
    checkIsCustomer(user.id, accountId),
    getAccountSubscriptionStatus(accountId)
  ]);

  // Check subscription status for LSP accounts
  if (accountType === 'lsp' && !subscriptionStatus.canAccessFeatures && !isCustomer && !isVendor) {
    return (
      <PageBody>
        <SubscriptionRequiredBanner
          status={subscriptionStatus.status}
          message={subscriptionStatus.message || ''}
          accountSlug={accountSlug}
          {...{ isFullPage: true } as any}
        />
      </PageBody>
    );
  }

  // Load vendor relationships based on user role
  let vendorRelationships: Array<{
    id: string;
    vendor_name: string;
    vendor_code?: string | null;
    shipper_account: { id: string; name: string };
  }> = [];
  let preSelectedVendorRelationshipId: string | undefined;

  if (isVendor && accountType === 'shipper') {
    // Vendor in shipper's workspace - get their specific vendor relationship
    const vendorRel = await getVendorRelationshipForUser(user.id, accountId);
    if (vendorRel) {
      vendorRelationships = [vendorRel];
      preSelectedVendorRelationshipId = vendorRel.id;
    }
  } else {
    // LSP owner/admin - get all vendor relationships for this LSP
    vendorRelationships = await getVendorRelationshipsForLSP(accountId) as any;
  }

  return (
    <PageBody>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Create New Rate Card</h1>
            <p className="text-muted-foreground">
              {isVendor
                ? 'Create a rate card for shipper approval'
                : 'Set up a new rate card with pricing structures and lane configurations'
              }
            </p>
          </div>
        </div>

        <RateCardCreationForm
          accountSlug={accountSlug}
          vendorRelationships={vendorRelationships}
          initialData={preSelectedVendorRelationshipId ? {
            vendor_relationship_id: preSelectedVendorRelationshipId,
          } as any : undefined}
        />
      </div>
    </PageBody>
  );
}
