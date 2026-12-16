import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { withI18n } from '~/lib/i18n/with-i18n';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';

import { TeamAccountLayoutPageHeader } from '../../../_components/team-account-layout-page-header';
import { AssignVendorClient } from './_components/assign-vendor-client';
import { getMatchingVendorLanesForPo } from '../../_lib/server/po-assignment-queries';
import { getShipperLspDirectory } from '../../_lib/server/po-lsp-directory';
import { requireAccountType } from '../../../_lib/server/require-account-type';

interface AssignVendorPageProps {
  params: Promise<{ account: string; id: string }>;
}

async function AssignVendorPage({ params }: AssignVendorPageProps) {
  const { account: accountSlug, id: poId } = await params;
  await requireAccountType(accountSlug, 'shipper');

  const client = getSupabaseServerClient();

  const { data: account, error: accountError } = await client
    .from('accounts')
    .select('id')
    .eq('slug', accountSlug)
    .single();

  if (accountError || !account) throw new Error('Account not found');

  await requireUserInServerComponent();

  const [match, lspDirectory] = await Promise.all([
    getMatchingVendorLanesForPo(poId, account.id),
    getShipperLspDirectory(account.id),
  ]);

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={accountSlug}
        title={`Assign ${match.po.po_number} to LSP`}
        description={
          <AppBreadcrumbs
            values={{
              [poId]: match.po.po_number,
              'assign-vendor': 'Assign to LSP',
            }}
          />
        }
      />
      <PageBody>
        <AssignVendorClient
          match={match}
          accountId={account.id}
          accountSlug={accountSlug}
          lspDirectory={lspDirectory}
        />
      </PageBody>
    </>
  );
}

export async function generateMetadata() {
  return { title: 'Assign Purchase Order to LSP' };
}

export default withI18n(AssignVendorPage);
