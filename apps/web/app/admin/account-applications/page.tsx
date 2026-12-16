import { AdminGuard } from '@kit/admin/components/admin-guard';
import { PageBody, PageHeader } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';

import { AccountApplicationsList } from './_components/account-applications-list';

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  const title = i18n.t('admin:accountApplications.pageTitle');

  return {
    title,
  };
};

function AccountApplicationsPage() {
  return (
    <>
      <PageHeader
        title={<Trans i18nKey={'admin:accountApplications.title'} />}
        description={<Trans i18nKey={'admin:accountApplications.description'} />}
      />

      <PageBody>
        <AccountApplicationsList />
      </PageBody>
    </>
  );
}

export default withI18n(AdminGuard(AccountApplicationsPage));