import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { PartnerDashboardClient } from './partner-dashboard-client';
import { loadTeamWorkspace } from '../_lib/server/team-account-workspace.loader';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';

interface PartnerDashboardProps {
  accountSlug: string;
}

export async function PartnerDashboard({ accountSlug }: PartnerDashboardProps) {
  const client = getSupabaseServerClient();
  
  // Get account data and user
  const [{ account }, user] = await Promise.all([
    loadTeamWorkspace(accountSlug),
    requireUserInServerComponent()
  ]);
  
  // Get partner relationship details
  const { data: partnerRelationship } = await client
    .from('partner_relationships')
    .select(`
      *,
      primary_lsp_account:primary_lsp_account_id(
        id,
        name,
        slug,
        picture_url
      )
    `)
    .eq('partner_user_id', user.id)
    .eq('primary_lsp_account_id', account.id)
    .maybeSingle();

  if (!partnerRelationship) {
    return <div>Error: Partner relationship not found</div>;
  }

  // Get unread notifications count
  const { count: unreadNotifications } = await client
    .from('partner_rate_notifications')
    .select('*', { count: 'exact', head: true })
    .eq('partner_user_id', user.id)
    .eq('lsp_account_id', account.id)
    .eq('status', 'unread');

  // Get recent notifications
  const { data: recentNotifications } = await client
    .from('partner_rate_notifications')
    .select('*')
    .eq('partner_user_id', user.id)
    .eq('lsp_account_id', account.id)
    .order('created_at', { ascending: false })
    .limit(5);

  // Get partner's rate cards
  const { data: rateCards } = await client
    .from('rate_cards')
    .select('id, name, status, validity_from, validity_to, version')
    .eq('created_by_partner_id', user.id)
    .eq('owner_account_id', account.id)
    .order('created_at', { ascending: false });

  return (
    <PartnerDashboardClient
      account={account}
      partnerRelationship={partnerRelationship}
      rateCards={rateCards || []}
      recentNotifications={recentNotifications || []}
      unreadNotificationsCount={unreadNotifications || 0}
    />
  );
}