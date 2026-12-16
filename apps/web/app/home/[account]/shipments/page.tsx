import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';

import { withI18n } from '~/lib/i18n/with-i18n';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';
import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';
import { ShipmentDashboard } from './_components/shipment-dashboard';
import { getShipmentListData } from './_lib/server/shipment-queries';
import { getLspFilterOptions } from './_lib/server/shipment-scope';

interface ShipmentsPageProps {
  params: Promise<{ account: string }>;
}

async function ShipmentsPage({ params }: ShipmentsPageProps) {
  const { account: accountSlug } = await params;
  const client = getSupabaseServerClient();

  // Fetch account info (id, account_type)
  const { data: account, error: accountError } = await client
    .from('accounts')
    .select('id, account_type')
    .eq('slug', accountSlug)
    .single();

  if (accountError || !account) {
    throw new Error('Account not found');
  }

  // Fetch user membership role, initial shipment data, and LSP filter options in parallel
  const [user, initialData, lspOptions] = await Promise.all([
    requireUserInServerComponent(),
    getShipmentListData(account.id, {
      tab: 'all',
      search: '',
      page: 1,
      pageSize: 50,
    }),
    getLspFilterOptions(client, account.id),
  ]);

  // Fetch user membership role for permission check
  const { data: membership } = await client
    .from('accounts_memberships')
    .select('account_role')
    .eq('account_id', account.id)
    .eq('user_id', user.id)
    .single();

  // Per CONTEXT.md: Customer Owner/Admin only — LSP users do not see the gear icon at all
  const canManageSettings =
    account.account_type !== 'lsp' &&
    (membership?.account_role === 'owner' || membership?.account_role === 'admin');

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={accountSlug}
        title="Shipments"
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <ShipmentDashboard
          accountId={account.id}
          accountSlug={accountSlug}
          accountType={(account.account_type as 'lsp' | 'shipper') ?? 'shipper'}
          initialData={initialData}
          canManageSettings={canManageSettings}
          lspOptions={lspOptions}
        />
      </PageBody>
    </>
  );
}

export async function generateMetadata() {
  return {
    title: 'Shipments',
    description: 'Track and manage active ocean freight shipments',
  };
}

export default withI18n(ShipmentsPage);
