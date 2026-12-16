import { createTeamAccountsApi } from '@kit/team-accounts/api';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { FreightDashboardClient } from './freight-dashboard-client';
import { getRecentInvoiceActivity } from '../_lib/server/dashboard-queries';
import { loadTeamWorkspace } from '../_lib/server/team-account-workspace.loader';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';
import { LSPIncompleteProfileBanner } from './lsp-incomplete-profile-banner';

interface FreightDashboardProps {
  accountSlug: string;
}

export async function FreightDashboard({ accountSlug }: FreightDashboardProps) {
  const client = getSupabaseServerClient();
  
  // Get account data and user
  const [{ account }, user] = await Promise.all([
    loadTeamWorkspace(accountSlug),
    requireUserInServerComponent()
  ]);
  
  // Get user preferences and dashboard widgets in parallel
  const [userPreferencesResult, userWidgetsResult] = await Promise.all([
    client
      .from('user_preferences')
      .select('dashboard_view')
      .eq('user_id', user.id)
      .single(),
    client
      .from('user_dashboard_widgets')
      .select(`
        *,
        widget:dashboard_widgets(*)
      `)
      .eq('user_id', user.id)
      .eq('is_visible', true)
      .order('position')
  ]);
  
  const userPreferences = userPreferencesResult.data;
  const userWidgets = userWidgetsResult.data || [];
  
  // Check if this is an LSP account with incomplete profile
  let isIncompleteProfile = false;
  if (account.account_type === 'lsp') {
    const { data: profile } = await client
      .from('lsp_profiles')
      .select('profile_complete')
      .eq('account_id', account.id)
      .single();
      
    isIncompleteProfile = !profile?.profile_complete;
  }
  
  // Fetch dashboard data in parallel
  const [
    dashboardSummary,
    recentActivity,
    urgentInvoices,
    recentInvoices
  ] = await Promise.all([
    // Dashboard summary
    client.rpc('get_invoice_dashboard_summary', { 
      target_account_id: account.id 
    }),
    
    // Recent activity (last 10 actions)
    getRecentInvoiceActivity(account.id),
    
    // Urgent invoices (due in next 7 days, not approved)
    client
      .from('invoices')
      .select(`
        *,
        carrier:carriers(*),
        organization:organizations(*)
      `)
      .eq('account_id', account.id)
      .in('status', ['received', 'processing', 'discrepancy_found'])
      // eslint-disable-next-line react-hooks/purity -- Date.now() in server component is fine
      .lte('due_date', new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString())
      .order('due_date', { ascending: true })
      .limit(5),
    
    // Recent invoices with validation info
    client
      .from('invoices')
      .select(`
        *,
        carrier:carriers(*),
        organization:organizations(*),
        currency:currencies(*)
      `)
      .eq('account_id', account.id)
      .order('created_at', { ascending: false })
      .limit(10)
  ]);

  // Get validation results for recent invoices
  const invoicesWithValidation = await Promise.all(
    (recentInvoices.data || []).map(async (invoice) => {
      const { data: validationResult } = await client
        .from('invoice_validation_results')
        .select('total_discrepancies, total_savings_amount')
        .eq('invoice_id', invoice.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .single();

      return {
        ...invoice,
        discrepancy_count: validationResult?.total_discrepancies || 0,
        discrepancy_amount: validationResult?.total_savings_amount || 0,
      };
    })
  );

  const dashboardData = {
    summary: dashboardSummary.data?.[0] || {
      total_invoices: 0,
      pending_invoices: 0,
      processed_invoices: 0,
      disputed_invoices: 0,
      approved_invoices: 0,
      total_amount: 0,
      discrepancy_count: 0,
      discrepancy_amount: 0,
    },
    recentActivity,
    urgentInvoices: urgentInvoices.data || [],
    recentInvoices: invoicesWithValidation,
    accountId: account.id,
  };

  return (
    <>
      {isIncompleteProfile && <LSPIncompleteProfileBanner />}
      <FreightDashboardClient
        data={dashboardData as any}
        accountSlug={accountSlug}
        initialView={(userPreferences?.dashboard_view || 'dilo') as any}
        userWidgets={userWidgets as any}
      />
    </>
  );
}