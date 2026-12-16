import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

import { loadTeamWorkspace } from '../../_lib/server/team-account-workspace.loader';
import { VendorsListClient } from './vendors-list-client';
import { getReceivedCustomerInvitationsAction } from '../../customers/_lib/server/received-customer-invitation-actions';

export interface VendorMember {
  user_id: string;
  display_name: string;
  email: string | null;
  picture_url: string | null;
  account_role: string;
}

interface VendorsListProps {
  accountSlug: string;
}

export async function VendorsList({ accountSlug }: VendorsListProps) {
  const client = getSupabaseServerClient();
  const { account } = await loadTeamWorkspace(accountSlug);

  // Verify account is a shipper
  if (account.account_type !== 'shipper') {
    return (
      <div className="text-center py-8">
        <p className="text-muted-foreground">
          Vendor management is only available for shipper accounts.
        </p>
      </div>
    );
  }

  // Get all LSP connections (both vendor relationships and customer memberships)
  const { data: connections, error } = await client
    .rpc('get_shipper_lsp_connections', { p_shipper_account_id: account.id });

  if (error) {
    throw error;
  }

  // Collect unique vendor account IDs to fetch their team members
  const vendorAccountIds = [
    ...new Set(connections?.map(c => c.lsp_id).filter(Boolean) ?? []),
  ];

  // Fetch vendor users who are connected to THIS shipper account.
  // We want only users who have a 'vendor' role membership on the shipper
  // AND are also members of the vendor's LSP account — i.e. vendor staff
  // assigned to work on this shipper, not the entire LSP team.
  const membersMap: Record<string, VendorMember[]> = {};
  const adminClient = getSupabaseServerAdminClient();

  if (vendorAccountIds.length > 0) {
    // Step 1: Get users with 'vendor' role on this shipper account
    const { data: shipperVendorMembers } = await adminClient
      .from('accounts_memberships')
      .select('user_id, account_role')
      .eq('account_id', account.id)
      .eq('account_role', 'vendor');

    if (shipperVendorMembers && shipperVendorMembers.length > 0) {
      const vendorUserIds = shipperVendorMembers.map(m => m.user_id);

      // Step 2: Find which vendor LSP account each of these users belongs to
      const { data: lspMemberships } = await adminClient
        .from('accounts_memberships')
        .select('user_id, account_id, account_role')
        .in('user_id', vendorUserIds)
        .in('account_id', vendorAccountIds);

      // Step 3: Get personal account details for display
      const { data: userAccounts } = await adminClient
        .from('accounts')
        .select('id, name, email, picture_url')
        .in('id', vendorUserIds)
        .eq('is_personal_account', true);

      const userMap = new Map(
        (userAccounts ?? []).map(u => [u.id, u]),
      );

      // Build a map of shipper roles for display (always 'vendor' from Lovisa's perspective)
      const shipperRoleMap = new Map(
        shipperVendorMembers.map(m => [m.user_id, m.account_role]),
      );

      for (const m of (lspMemberships ?? [])) {
        const user = userMap.get(m.user_id);
        if (!user) continue;

        const member: VendorMember = {
          user_id: m.user_id,
          display_name: user.name ?? '',
          email: user.email,
          picture_url: user.picture_url,
          account_role: shipperRoleMap.get(m.user_id) ?? 'vendor',
        };

        if (!membersMap[m.account_id]) {
          membersMap[m.account_id] = [];
        }
        membersMap[m.account_id]!.push(member);
      }
    }
  }

  // Transform connections to match the expected vendor format
  const vendors = connections?.map(conn => ({
    id: conn.relationship_id,
    shipper_account_id: account.id,
    vendor_account_id: conn.lsp_id,
    vendor_name: conn.lsp_name,
    vendor_code: null,
    vendor_status: conn.is_active ? 'active' : 'inactive',
    vendor_category: conn.connection_type === 'customer' ? 'Customer Relationship' : 'Vendor Relationship',
    vendor_tier: null,
    primary_contact_name: null,
    primary_contact_email: conn.lsp_email,
    primary_contact_phone: null,
    performance_score: null,
    on_time_delivery_rate: null,
    billing_accuracy_rate: null,
    is_active: conn.is_active,
    created_at: conn.created_at,
    connection_type: conn.connection_type,
    members: membersMap[conn.lsp_id] ?? [],
    vendor_account: {
      id: conn.lsp_id,
      name: conn.lsp_name,
      picture_url: conn.lsp_picture_url,
      email: conn.lsp_email
    }
  })) || [];

  // Get pending invitations sent by this shipper
  const { data: invitations } = await client
    .from('vendor_invitations')
    // Every column but invitation_token, which is a credential and goes to the browser otherwise.
    .select(
      'id, vendor_email, vendor_name, vendor_account_id, shipper_account_id, invitation_message, status, created_at, created_by, expires_at, responded_at, updated_at, updated_by',
    )
    .eq('shipper_account_id', account.id)
    .eq('status', 'pending')
    .order('created_at', { ascending: false });

  // Get received customer invitations (from LSPs wanting this shipper as customer)
  const receivedResult = await getReceivedCustomerInvitationsAction({
    accountId: account.id,
  });

  const receivedInvitations = receivedResult.success && receivedResult.data
    ? receivedResult.data
    : [];

  return (
    <VendorsListClient
      vendors={(vendors || []) as any}
      invitations={(invitations || []) as any}
      receivedInvitations={receivedInvitations}
      accountSlug={accountSlug}
      accountId={account.id}
    />
  );
}