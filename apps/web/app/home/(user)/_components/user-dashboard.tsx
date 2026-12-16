import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { UserDashboardClient } from './user-dashboard-client';

export async function UserDashboard() {
  const client = getSupabaseServerClient();
  
  // Get current user
  const { data: { user } } = await client.auth.getUser();
  if (!user) return null;
  
  // Fetch all data in parallel
  const [
    pendingApprovals,
    notifications,
    userTeams,
    recentActivity,
    invoiceStats,
    vendorInfo,
    lspAccount
  ] = await Promise.all([
    // Get all pending approval requests where user is approver
    client
      .from('invoice_approval_requests')
      .select(`
        *,
        invoice:invoices(
          id,
          invoice_number,
          total_amount,
          due_date,
          status,
          currency:currencies(currency_code),
          carrier:carriers(carrier_name)
        ),
        account:accounts(id, name, slug, picture_url)
      `)
      .eq('approver_email', user.email || '')
      .eq('status', 'pending')
      .order('requested_at', { ascending: false }),
    
    // Get recent notifications
    client
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .eq('dismissed', false)
      .order('created_at', { ascending: false })
      .limit(10),
    
    // Get all teams user is part of
    client
      .from('user_accounts')
      .select(`
        id,
        slug,
        name,
        picture_url,
        role
      `)
      .neq('id', user.id) // Exclude personal account (where account id = user id)
      .order('name'),
    
    // Get recent activity across all teams
    client
      .from('invoice_audit_trail')
      .select(`
        *,
        invoice:invoices(
          invoice_number,
          account:accounts(name, slug)
        )
      `)
      .eq('user_id', user.id)
      .order('timestamp', { ascending: false })
      .limit(20),
    
    // Get invoice statistics across all teams
    client.rpc('get_user_invoice_stats', { p_user_id: user.id }),
    
    // Check if user has vendor relationships
    client
      .from('vendor_relationships')
      .select('id, vendor_status')
      .eq('vendor_account_id', user.id)
      .limit(1),
    
    // Check if user already has an LSP account
    client
      .from('accounts')
      .select('id, name, slug')
      .eq('primary_owner_user_id', user.id)
      .eq('account_type', 'lsp')
      .maybeSingle()
  ]);
  
  // Get approval counts by team
  const approvalsByTeam = pendingApprovals.data?.reduce((acc, approval) => {
    const teamId = approval.account?.id;
    if (teamId) {
      acc[teamId] = (acc[teamId] || 0) + 1;
    }
    return acc;
  }, {} as Record<string, number>) || {};
  
  const dashboardData = {
    user: {
      id: user.id,
      email: user.email || '',
      name: user.user_metadata?.full_name || (user.email ? user.email.split('@')[0] : 'User')
    },
    pendingApprovals: pendingApprovals.data || [],
    notifications: notifications.data || [],
    teams: ((userTeams.data || []) as any[]).map((team: any) => ({
      ...team,
      account_id: team.id, // Map id to account_id for compatibility
      account_role: team.role, // Map role to account_role for compatibility
      pendingApprovalCount: team.id ? (approvalsByTeam[team.id] || 0) : 0
    })),
    recentActivity: recentActivity.data || [],
    stats: invoiceStats.data?.[0] || {
      total_invoices_processed: 0,
      total_approvals_given: 0,
      total_teams: userTeams.data?.length || 0,
      average_response_time_hours: 0
    },
    isVendor: !!vendorInfo.data && vendorInfo.data.length > 0,
    hasLSPAccount: !!lspAccount.data,
    lspAccount: lspAccount.data
  };
  
  return <UserDashboardClient data={dashboardData as any} />;
}