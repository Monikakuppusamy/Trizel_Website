import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { CustomerDashboardClient } from './customer-dashboard-client';
import { loadCustomerPersonalAccount } from '../_lib/server/load-customer-personal-account';
import { loadTeamWorkspace } from '../_lib/server/team-account-workspace.loader';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';

interface CustomerDashboardProps {
  accountSlug: string;
}

export async function CustomerDashboard({ accountSlug }: CustomerDashboardProps) {
  const client = getSupabaseServerClient();
  
  // Get LSP account data and user
  const [{ account }, user] = await Promise.all([
    loadTeamWorkspace(accountSlug),
    requireUserInServerComponent()
  ]);
  
  // Get customer's personal account (not every account they own: #428)
  const customerAccount = await loadCustomerPersonalAccount(client, user.id);

  if (!customerAccount) {
    return <div>Error: Customer account not found</div>;
  }

  // Check if customer has a shipper account
  const { data: shipperAccounts } = await client
    .from('accounts')
    .select('id, name, slug, account_type')
    .eq('primary_owner_user_id', user.id)
    .eq('account_type', 'shipper')
    .eq('is_personal_account', false);

  // Fetch customer-specific dashboard data in parallel
  const [
    assignedRateCards,
    rateCardStats,
    recentActivity,
    lspInfo
  ] = await Promise.all([
    // Get rate cards assigned to this customer by this LSP
    client
      .from('rate_cards')
      .select(`
        id,
        rate_card_name,
        rate_card_id,
        base_currency,
        transport_mode_id,
        agreement_type,
        effective_from,
        effective_to,
        is_active,
        approval_status,
        comments,
        created_at,
        updated_at
      `)
      .eq('account_id', customerAccount.id)
      .eq('vendor_account_id', account.id)
      .eq('is_active', true)
      .eq('approval_status', 'approved')
      .order('created_at', { ascending: false })
      .limit(10),
    
    // Rate card statistics
    client
      .from('rate_cards')
      .select('id, is_active, approval_status')
      .eq('account_id', customerAccount.id)
      .eq('vendor_account_id', account.id),
    
    // Recent rate card activity for this customer
    (client
      .from('rate_cards')
      .select('id, rate_card_name, approval_status, created_at, updated_at') as any)
      .eq('account_id', customerAccount.id)
      .eq('vendor_account_id', account.id)
      .order('updated_at', { ascending: false })
      .limit(5),
    
    // LSP information
    client
      .from('accounts')
      .select(`
        name,
        picture_url,
        public_data
      `)
      .eq('id', account.id)
      .single()
  ]);

  // Map raw rate card results into the recentActivity shape
  const mappedActivity = ((recentActivity.data || []) as any[]).map((rc: any) => ({
    id: rc.id,
    type: rc.approval_status === 'approved' ? 'rate_card_approved' :
          rc.approval_status === 'submitted' ? 'rate_card_submitted' : 'rate_card_updated',
    description: `Rate card "${rc.rate_card_name}" ${rc.approval_status}`,
    timestamp: rc.updated_at || rc.created_at,
  }));

  // Calculate statistics
  const stats = {
    totalRateCards: rateCardStats.data?.length || 0,
    activeRateCards: rateCardStats.data?.filter(rc => rc.is_active && rc.approval_status === 'approved').length || 0,
    pendingRateCards: rateCardStats.data?.filter(rc => rc.approval_status === 'pending' || rc.approval_status === 'submitted').length || 0,
    expiredRateCards: rateCardStats.data?.filter(rc => !rc.is_active).length || 0,
  };

  const dashboardData = {
    customerInfo: {
      name: customerAccount.name,
      accountId: customerAccount.id,
    },
    lspInfo: {
      name: lspInfo.data?.name || account.name,
      pictureUrl: lspInfo.data?.picture_url,
      accountId: account.id,
    },
    rateCards: (assignedRateCards.data || []) as any[],
    statistics: stats,
    recentActivity: mappedActivity,
    hasShipperAccount: (shipperAccounts?.length || 0) > 0,
    shipperAccounts: shipperAccounts || [],
  };

  return (
    <CustomerDashboardClient
      data={dashboardData as any}
      accountSlug={accountSlug}
    />
  );
}