import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';

import { withI18n } from '~/lib/i18n/with-i18n';
import { TeamAccountLayoutPageHeader } from '../../_components/team-account-layout-page-header';
import { UploadTemplatePage } from '../_components/upload-template-page';

interface UploadPageProps {
  params: Promise<{ account: string }>;
}

async function UploadPage({ params }: UploadPageProps) {
  const { account: accountSlug } = await params;
  const client = getSupabaseServerClient();

  const { data: account, error: accountError } = await client
    .from('accounts')
    .select('id, account_type')
    .eq('slug', accountSlug)
    .single();

  if (accountError || !account) {
    throw new Error('Account not found');
  }

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={accountSlug}
        title="Upload Template"
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <UploadTemplatePage
          accountId={account.id}
          accountSlug={accountSlug}
        />
      </PageBody>
    </>
  );
}

export async function generateMetadata() {
  return {
    title: 'Upload Template',
    description: 'Bulk upload shipment milestone updates via CSV template',
  };
}

export default withI18n(UploadPage);
