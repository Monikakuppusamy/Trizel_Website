import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { withI18n } from '~/lib/i18n/with-i18n';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';

import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';
import { AssignedPosClient } from './_components/assigned-pos-client';
import { getAssignedPos } from './_lib/server/assigned-po-queries';
import { requireAccountType } from '../_lib/server/require-account-type';

interface AssignedPosPageProps {
  params: Promise<{ account: string }>;
}

async function AssignedPosPage({ params }: AssignedPosPageProps) {
  const { account: accountSlug } = await params;
  await requireAccountType(accountSlug, 'lsp');

  const client = getSupabaseServerClient();

  const { data: account, error: accountError } = await client
    .from('accounts')
    .select('id')
    .eq('slug', accountSlug)
    .single();

  if (accountError || !account) throw new Error('Account not found');

  await requireUserInServerComponent();

  const items = await getAssignedPos(account.id);

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={accountSlug}
        title={<Trans i18nKey={'purchase-orders:assignedPos.title'} />}
        description={<AppBreadcrumbs />}
      />
      <PageBody>
        <AssignedPosClient items={items} accountId={account.id} />
      </PageBody>
    </>
  );
}

export async function generateMetadata() {
  return { title: 'Assigned Purchase Orders' };
}

export default withI18n(AssignedPosPage);
