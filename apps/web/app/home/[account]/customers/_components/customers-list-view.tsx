import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { loadTeamWorkspace } from '../../_lib/server/team-account-workspace.loader';
import { CustomersListClient } from './customers-list-client';
import { getAccountSubscriptionStatus } from '~/lib/server/subscription-status';
import { SubscriptionRequiredBanner } from '../../_components/subscription-required-banner';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';
import { checkIsVendor } from '../../_lib/server/check-vendor-status';
import { checkIsCustomer } from '../../_lib/server/check-customer-status';
import { getReceivedVendorInvitationsAction } from '../../vendors/_lib/server/received-vendor-invitation-actions';

interface CustomersListViewProps {
  accountSlug: string;
}

export async function CustomersListView({ accountSlug }: CustomersListViewProps) {
  const client = getSupabaseServerClient();
  const { account, user } = await loadTeamWorkspace(accountSlug);
  
  // Check subscription status for LSP accounts
  const accountType = account.account_type as 'lsp' | 'shipper';
  
  if (accountType === 'lsp') {
    const authUser = await requireUserInServerComponent();
    const [isVendor, isCustomer, subscriptionStatus] = await Promise.all([
      checkIsVendor(authUser.id, account.id),
      checkIsCustomer(authUser.id, account.id),
      getAccountSubscriptionStatus(account.id)
    ]);
    
    if (!subscriptionStatus.canAccessFeatures && !isCustomer && !isVendor) {
      return (
        <SubscriptionRequiredBanner
          status={subscriptionStatus.status}
          message={subscriptionStatus.message || ''}
          accountSlug={accountSlug}
          isFullPage={true}
        />
      );
    }
  }

  // Fetch customers data
  const [customersResult, invitationsResult, statsResult] = await Promise.all([
    // Get all customers (both from customer_relationships and vendor_relationships)
    client
      .from('lsp_all_customers_view')
      .select('*')
      .eq('lsp_account_id', account.id)
      .order('created_at', { ascending: false }),

    // Get pending invitations
    client
      .from('customer_invitations')
      // Every column but invitation_token, which is a credential and goes to the browser otherwise.
      .select(
        'id, customer_email, customer_name, customer_account_id, lsp_account_id, invitation_message, status, created_at, created_by, expires_at, responded_at, updated_at, updated_by',
      )
      .eq('lsp_account_id', account.id)
      .eq('status', 'pending')
      .order('created_at', { ascending: false }),

    // Get stats from unified view
    client
      .from('lsp_all_customers_view')
      .select('customer_status')
      .eq('lsp_account_id', account.id)
  ]);

  const customers = customersResult.data || [];
  const invitations = invitationsResult.data || [];
  const stats = statsResult.data || [];

  // Get received vendor invitations (from shippers wanting this LSP as vendor)
  const receivedResult = await getReceivedVendorInvitationsAction({
    accountId: account.id,
  });

  const receivedInvitations = receivedResult.success && receivedResult.data
    ? receivedResult.data
    : [];

  // Calculate statistics
  const statistics = {
    total: stats.length,
    active: stats.filter(s => s.customer_status === 'active').length,
    pending: invitations.length,
    inactive: stats.filter(s => s.customer_status === 'inactive').length,
  };

  return (
    <CustomersListClient
      accountSlug={accountSlug}
      accountId={account.id}
      customers={customers as any}
      invitations={invitations}
      receivedInvitations={receivedInvitations}
      statistics={statistics}
    />
  );
}