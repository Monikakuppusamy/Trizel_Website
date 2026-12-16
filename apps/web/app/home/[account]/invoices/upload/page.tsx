import { use } from 'react';
import Link from 'next/link';

import { PageBody, PageHeader } from '@kit/ui/page';
import { Button } from '@kit/ui/button';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { ArrowLeft } from 'lucide-react';

import { withI18n } from '~/lib/i18n/with-i18n';
import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { loadTeamWorkspace } from '../../_lib/server/team-account-workspace.loader';

import { InvoiceUploadWithConfirmationFlow } from '../_components/invoice-upload-with-confirmation-flow';

interface UploadInvoicePageProps {
  params: Promise<{ account: string }>;
}

export async function generateMetadata() {
  const i18n = await createI18nServerInstance();
  return {
    title: i18n.t('common:uploadInvoices', 'Upload Invoices'),
  };
}

async function UploadInvoicePage({ params }: UploadInvoicePageProps) {
  // eslint-disable-next-line react-hooks/rules-of-hooks -- React 19 use() in async server component is valid
  const { account } = use(params);

  // Load workspace to get accountId
  const workspace = await loadTeamWorkspace(account);

  return (
    <>
      <PageHeader
        title="Upload Invoices"
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <div className="mb-6">
          <Button variant="ghost" size="sm" asChild>
            <Link href={`/home/${account}/invoices`}>
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to Invoices
            </Link>
          </Button>
        </div>

        <InvoiceUploadWithConfirmationFlow
          accountId={workspace.account.id}
          accountSlug={account}
        />
      </PageBody>
    </>
  );
}

export default withI18n(UploadInvoicePage);