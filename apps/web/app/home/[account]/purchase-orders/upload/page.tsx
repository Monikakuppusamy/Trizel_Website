import { redirect } from 'next/navigation';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';

import { withI18n } from '~/lib/i18n/with-i18n';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';
import { TeamAccountLayoutPageHeader } from '../../_components/team-account-layout-page-header';
import { PoUploadPage } from '../_components/po-upload-page';
import { requireAccountType } from '../../_lib/server/require-account-type';

interface UploadPageProps {
  params: Promise<{ account: string }>;
}

async function UploadPage({ params }: UploadPageProps) {
  const { account: accountSlug } = await params;
  await requireAccountType(accountSlug, 'shipper');
  const client = getSupabaseServerClient();

  const { data: account, error: accountError } = await client
    .from('accounts')
    .select('id')
    .eq('slug', accountSlug)
    .single();

  if (accountError || !account) {
    throw new Error('Account not found');
  }

  const user = await requireUserInServerComponent();

  const { data: canUploadRaw } = await client.rpc('has_permission', {
    user_id: user.id,
    account_id: account.id,
    permission_name: 'purchase_orders.manage',
  });
  const canUpload = canUploadRaw ?? false;

  if (!canUpload) {
    redirect(`/home/${accountSlug}/purchase-orders`);
  }

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={accountSlug}
        title="Upload Purchase Orders"
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <PoUploadPage accountSlug={accountSlug} accountId={account.id} />
      </PageBody>
    </>
  );
}

export async function generateMetadata() {
  return {
    title: 'Upload Purchase Orders',
  };
}

export default withI18n(UploadPage);
