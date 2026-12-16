import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';

import { withI18n } from '~/lib/i18n/with-i18n';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';
import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';
import { PoListClient } from './_components/po-list-client';
import { parsePoListParams } from './_lib/po-list-params';
import { getPurchaseOrderList } from './_lib/server/po-queries';
import { getAssignableVendorsForPos } from './_lib/server/po-assignable-vendors';
import { getShipperLspDirectory } from './_lib/server/po-lsp-directory';
import { requireAccountType } from '../_lib/server/require-account-type';

interface PurchaseOrdersPageProps {
  params: Promise<{ account: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function PurchaseOrdersPage({ params, searchParams }: PurchaseOrdersPageProps) {
  const [{ account: accountSlug }, rawSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);
  await requireAccountType(accountSlug, 'shipper');
  const client = getSupabaseServerClient();

  const { data: account, error: accountError } = await client
    .from('accounts')
    .select('id, account_type')
    .eq('slug', accountSlug)
    .single();

  if (accountError || !account) throw new Error('Account not found');

  // Filters, search and page live in the URL — this component re-runs whenever
  // the client rewrites it, so the query below is always the visible state.
  const filters = parsePoListParams(rawSearchParams);

  const [user, listData] = await Promise.all([
    requireUserInServerComponent(),
    getPurchaseOrderList(account.id, filters),
  ]);

  // Check upload permission using the formal permission model
  const { data: canUploadRaw } = await client.rpc('has_permission', {
    user_id: user.id,
    account_id: account.id,
    permission_name: 'purchase_orders.manage',
  });
  const canUpload = canUploadRaw ?? false;

  // Vendor-assignment UI only for shipper accounts with manage permission.
  const canAssign = canUpload && account.account_type === 'shipper';

  // Defensive: a matcher failure must not break the (pre-existing) PO list.
  let assignableVendors;
  let lspDirectory;
  if (canAssign) {
    try {
      [assignableVendors, lspDirectory] = await Promise.all([
        getAssignableVendorsForPos(account.id),
        getShipperLspDirectory(account.id),
      ]);
    } catch {
      assignableVendors = undefined; // cells degrade to "—"; list still renders
      lspDirectory = undefined;
    }
  }

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={accountSlug}
        title="Purchase Orders"
        description={<AppBreadcrumbs />}
      />
      <PageBody>
        <PoListClient
          accountId={account.id}
          accountSlug={accountSlug}
          purchaseOrders={listData.purchaseOrders}
          stats={listData.stats}
          totalCount={listData.totalCount}
          page={listData.page}
          pageSize={listData.pageSize}
          filters={filters}
          canUpload={canUpload}
          canAssign={canAssign}
          assignableVendors={assignableVendors}
          lspDirectory={lspDirectory}
        />
      </PageBody>
    </>
  );
}

export async function generateMetadata() {
  return { title: 'Purchase Orders' };
}

export default withI18n(PurchaseOrdersPage);
