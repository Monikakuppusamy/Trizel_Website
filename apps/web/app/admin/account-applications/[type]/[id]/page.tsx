import { notFound } from 'next/navigation';

import { AdminGuard } from '@kit/admin/components/admin-guard';
import { PageBody, PageHeader, PageHeaderActions } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';

import { ApplicationDetailView } from './_components/application-detail-view';
import { ApplicationActionDropdown } from './_components/application-action-dropdown';
import { getApplicationDetails } from './_lib/server/get-application-details';

interface ApplicationDetailPageProps {
  params: Promise<{
    type: 'shipper' | 'lsp';
    id: string;
  }>;
}

export const generateMetadata = async ({ params }: ApplicationDetailPageProps) => {
  const { type } = await params;
  const i18n = await createI18nServerInstance();
  const title = i18n.t('admin:accountApplications.detailPageTitle', { type });

  return {
    title,
  };
};

async function ApplicationDetailPage({ params }: ApplicationDetailPageProps) {
  const { type, id } = await params;
  
  if (type !== 'shipper' && type !== 'lsp') {
    notFound();
  }

  const application = await getApplicationDetails(type, id);

  if (!application) {
    notFound();
  }

  return (
    <>
      <PageHeader
        title={application.company_name}
        description={
          <Trans 
            i18nKey="admin:accountApplications.detailPageDescription" 
            values={{ type }}
          />
        }
      >
        <PageHeaderActions>
          <ApplicationActionDropdown
            application={application}
            type={type}
          />
        </PageHeaderActions>
      </PageHeader>

      <PageBody>
        <ApplicationDetailView 
          application={application} 
          type={type}
        />
      </PageBody>
    </>
  );
}

export default withI18n(AdminGuard(ApplicationDetailPage));