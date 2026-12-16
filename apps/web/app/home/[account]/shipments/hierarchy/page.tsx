import { redirect } from 'next/navigation';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';

import { withI18n } from '~/lib/i18n/with-i18n';
import { TeamAccountLayoutPageHeader } from '../../_components/team-account-layout-page-header';
import { getHierarchyViewData } from '../_lib/server/hierarchy-queries';
import { HierarchyView } from './_components/hierarchy-view';

interface HierarchyPageProps {
  params: Promise<{ account: string }>;
}

async function HierarchyPage({ params }: HierarchyPageProps) {
  const { account: accountSlug } = await params;
  const client = getSupabaseServerClient();

  // Fetch account info
  const { data: account, error: accountError } = await client
    .from('accounts')
    .select('id, account_type')
    .eq('slug', accountSlug)
    .single();

  if (accountError || !account) {
    throw new Error('Account not found');
  }

  // Hierarchy view is LSP-only — redirect non-LSP accounts
  if (account.account_type !== 'lsp') {
    redirect(`/home/${accountSlug}/shipments`);
  }

  const data = await getHierarchyViewData(account.id);

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={accountSlug}
        title="Shipments"
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <HierarchyView data={data} accountSlug={accountSlug} />
      </PageBody>
    </>
  );
}

export async function generateMetadata() {
  return {
    title: 'Hierarchy View',
    description: 'View shipments organized by MBL hierarchy',
  };
}

export default withI18n(HierarchyPage);
