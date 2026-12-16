import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { VendorDashboardClient } from './vendor-dashboard-client';
import { loadTeamWorkspace } from '../_lib/server/team-account-workspace.loader';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';

interface VendorDashboardProps {
  accountSlug: string;
}

export async function VendorDashboard({ accountSlug }: VendorDashboardProps) {
  const client = getSupabaseServerClient();

  // Get account data and user
  const [{ account }, user] = await Promise.all([
    loadTeamWorkspace(accountSlug),
    requireUserInServerComponent()
  ]);

  // Get vendor's account (could be personal, shipper, or LSP type)
  const { data: vendorAccountData } = await client
    .rpc('get_vendor_account_for_relationship', {
      p_user_id: user.id,
      p_shipper_account_id: account.id
    });

  const vendorAccount = vendorAccountData?.[0];

  if (!vendorAccount) {
    return <div>Error: Vendor account not found</div>;
  }

  // Get vendor relationship details with LSP info
  const { data: vendorRelationship } = await client
    .from('vendor_relationships')
    .select('*')
    .eq('vendor_account_id', vendorAccount.vendor_account_id)
    .eq('shipper_account_id', account.id)
    .maybeSingle();

  // Check if vendor has an LSP profile
  let vendorLspInfo = null;
  if (vendorRelationship) {
    const { data: lspInfo } = await client
      .rpc('get_vendor_lsp_account_info', {
        p_vendor_relationship_id: vendorRelationship.id
      });
    vendorLspInfo = lspInfo?.[0] || null;
  }

  // Fetch vendor-specific dashboard data in parallel
  const [
    rateCardsStats,
    pendingApprovals,
    recentSubmissions,
  ] = await Promise.all([
    // Rate cards statistics - filter by vendor relationship
    vendorRelationship ? client
      .from('rate_cards')
      .select('id, approval_status, is_active')
      .eq('vendor_relationship_id', vendorRelationship.id) : Promise.resolve({ data: [] }),

    // Pending approvals count - scoped to this vendor's rate cards only via vendor_relationship_id.
    // Uses an aliased embed (`rate_card:rate_cards!inner(...)`) and references that alias in the
    // filter (`rate_card.vendor_relationship_id`) so PostgREST actually applies the filter —
    // matches the codebase convention used in tasks.loader.ts, location-search-actions.ts, and
    // rate-card-actions.ts. Without the alias, all pending approvals visible under the shared
    // LSP tenant would be counted.
    vendorRelationship ? client
      .from('rate_card_approvals')
      .select('id, rate_card:rate_cards!inner(vendor_relationship_id)')
      .eq('approval_status', 'pending')
      .eq('rate_card.vendor_relationship_id', vendorRelationship.id) : Promise.resolve({ data: [] }),

    // Recent rate card submissions
    vendorRelationship ? client
      .from('rate_cards')
      .select(`
        id,
        rate_card_name,
        approval_status,
        created_at,
        effective_from,
        effective_to
      `)
      .eq('vendor_relationship_id', vendorRelationship.id)
      .order('created_at', { ascending: false })
      .limit(5) : Promise.resolve({ data: [] }),
  ]);

  const dashboardData = {
    vendorInfo: {
      name: vendorAccount.vendor_account_name,
      code: vendorRelationship?.vendor_code || 'N/A',
      status: vendorRelationship?.vendor_status || 'active',
      onboardingCompleted: (vendorRelationship?.vendor_data as any)?.onboarding_completed === true || vendorLspInfo?.has_lsp_profile === true,
      hasLspProfile: vendorLspInfo?.has_lsp_profile === true,
      lspAccountId: vendorLspInfo?.lsp_account_id,
      lspAccountName: vendorLspInfo?.lsp_account_name,
      lspAccountSlug: vendorLspInfo?.lsp_account_slug
    },
    rateCards: {
      total: rateCardsStats.data?.length || 0,
      active: rateCardsStats.data?.filter(rc => rc.is_active && rc.approval_status === 'approved').length || 0,
      pending: rateCardsStats.data?.filter(rc => rc.approval_status === 'submitted' || rc.approval_status === 'under_review').length || 0,
      expired: rateCardsStats.data?.filter(rc => rc.approval_status === 'expired').length || 0
    },
    pendingApprovals: pendingApprovals.data?.length || 0,
    recentSubmissions: recentSubmissions.data || [],
    shipperName: account.name,
    accountId: account.id,
    vendorAccountId: vendorAccount.vendor_account_id
  };

  return (
    <VendorDashboardClient
      data={dashboardData as any}
      accountSlug={accountSlug}
    />
  );
}
