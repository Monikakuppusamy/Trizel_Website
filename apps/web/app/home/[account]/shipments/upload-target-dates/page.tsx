import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';

import { withI18n } from '~/lib/i18n/with-i18n';
import { TeamAccountLayoutPageHeader } from '../../_components/team-account-layout-page-header';
import { TargetDeliveryDateUploadPage } from '../_components/target-delivery-date-upload-page';

interface UploadTargetDatesPageProps {
  params: Promise<{ account: string }>;
}

async function UploadTargetDatesPage({ params }: UploadTargetDatesPageProps) {
  const { account: accountSlug } = await params;
  const client = getSupabaseServerClient();

  const { data: account, error: accountError } = await client
    .from('accounts')
    .select('id')
    .eq('slug', accountSlug)
    .single();

  if (accountError || !account) {
    throw new Error('Account not found');
  }

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={accountSlug}
        title="Update Target Delivery Dates"
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <TargetDeliveryDateUploadPage accountId={account.id} accountSlug={accountSlug} />
      </PageBody>
    </>
  );
}

export async function generateMetadata() {
  return {
    title: 'Update Target Delivery Dates',
    description: 'Bulk update shipment target delivery dates via CSV/XLSX upload matched by HBL',
  };
}

export default withI18n(UploadTargetDatesPage);
