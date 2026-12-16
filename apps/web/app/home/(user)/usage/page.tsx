import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';

import { HomeLayoutPageHeader } from '../_components/home-page-header';
import { PersonalUsageDashboard } from './_components/personal-usage-dashboard';

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  const title = i18n.t('account:usage.pageTitle');

  return {
    title,
  };
};

function UserUsagePage() {
  return (
    <>
      <HomeLayoutPageHeader
        title={<Trans i18nKey={'account:usage.pageTitle'} />}
        description={<Trans i18nKey={'account:usage.pageDescription'} />}
      />

      <PageBody>
        <PersonalUsageDashboard />
      </PageBody>
    </>
  );
}

export default withI18n(UserUsagePage);