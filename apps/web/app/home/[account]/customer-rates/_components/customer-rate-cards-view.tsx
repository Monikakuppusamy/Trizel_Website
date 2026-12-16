import { use } from 'react';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { CustomerRateCardsClient } from './customer-rate-cards-client';

interface CustomerRateCardsViewProps {
  accountSlug: string;
}

async function loadRateCardsData(accountSlug: string) {
  const client = getSupabaseServerClient();
  
  // Get account ID from slug
  const { data: account } = await client
    .from('accounts')
    .select('id')
    .eq('slug', accountSlug)
    .single();
    
  if (!account) {
    throw new Error('Account not found');
  }
  
  // Get current user's role in the account
  const { data: { user } } = await client.auth.getUser();
  const { data: membership } = await client
    .from('accounts_memberships')
    .select('account_role')
    .eq('account_id', account.id)
    .eq('user_id', user?.id || '')
    .single();
  
  // Determine which approval statuses to show based on role
  const approvalStatuses: string[] = ['approved']; // Everyone can see approved rate cards
  
  // Add submitted status for specific roles
  const procurementRoles = ['owner', 'admin', 'procurement_manager', 'shipper_account_manager'];
  if (membership && procurementRoles.includes(membership.account_role)) {
    approvalStatuses.push('submitted');
  }
  
  // Check if user is an approver for any submitted rate cards
  if (user?.email) {
    const { data: pendingApprovals } = await client
      .from('rate_card_approvals')
      .select('rate_card_id')
      .eq('approver_email', user.email)
      .eq('approval_status', 'pending');
      
    if (pendingApprovals && pendingApprovals.length > 0) {
      approvalStatuses.push('submitted');
    }
  }
  
  // Get rate cards based on visibility rules
  // eslint-disable-next-line prefer-const -- rateCards is reassigned later but error is not
  let { data: rateCards, error } = await (client
    .from('rate_cards')
    .select(`
      *,
      vendor_relationship:vendor_relationship_id(
        id,
        vendor_name,
        vendor_code,
        vendor_account:vendor_account_id(
          id,
          name,
          email,
          picture_url
        )
      ),
      rate_card_lane_pairs(
        id,
        origin_location_code,
        port_of_loading_code,
        port_of_discharge_code,
        delivery_location_code,
        service_scope,
        transit_time_days,
        container_type_id,
        effective_from,
        effective_to
      )
    `)
    .eq('account_id', account.id)
    .in('approval_status', approvalStatuses) // Role-based visibility
    .order('created_at', { ascending: false })) as { data: any[] | null; error: any };

  if (error) {
    console.error('Error loading rate cards:', error);
    throw error;
  }
  
  // For rate cards with vendor_account_id but no vendor_relationship,
  // fetch the vendor account details separately
  if (rateCards && rateCards.length > 0) {
    const vendorAccountIds = rateCards
      .filter((card: any) => card.vendor_account_id && !card.vendor_relationship)
      .map((card: any) => card.vendor_account_id)
      .filter((id: string) => id); // Remove any null/undefined values

    if (vendorAccountIds.length > 0) {
      const { data: vendorAccounts } = await client
        .from('accounts')
        .select('*')
        .in('id', vendorAccountIds);

      // Map vendor accounts to rate cards
      if (vendorAccounts && vendorAccounts.length > 0) {
        const vendorAccountMap = new Map(vendorAccounts.map(va => [va.id, va]));
        
        // Create new rate cards array with vendor account data
        rateCards = rateCards.map((card: any) => {
          if (card.vendor_account_id && !card.vendor_relationship) {
            const vendorAccount = vendorAccountMap.get(card.vendor_account_id);
            return {
              ...card,
              vendor_account: vendorAccount || null
            };
          }
          return card;
        });
      }
    }
  }

  const stats = {
    activeCards: rateCards?.length || 0,
    totalVendors: new Set(rateCards?.map((rc: any) =>
      rc.vendor_relationship?.vendor_account?.id || rc.vendor_account_id
    ).filter(Boolean)).size,
  };
  
  return { rateCards: rateCards || [], stats };
}

export async function CustomerRateCardsView({ accountSlug }: CustomerRateCardsViewProps) {
  const { rateCards, stats } = await loadRateCardsData(accountSlug);
  
  return <CustomerRateCardsClient rateCards={rateCards as any} stats={stats} accountSlug={accountSlug} />;
}