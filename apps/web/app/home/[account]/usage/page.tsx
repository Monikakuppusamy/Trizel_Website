import { use } from 'react';

import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';

import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';
import { CustomerUsageDashboard } from './_components/customer-usage-dashboard';

interface UsagePageProps {
  params: Promise<{ account: string }>;
}

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  const title = i18n.t('teams:usage.pageTitle');

  return {
    title,
  };
};

function TeamAccountUsagePage({ params }: UsagePageProps) {
  const { account } = use(params);

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account}
        title={<Trans i18nKey={'teams:usage.pageTitle'} />}
        description={<Trans i18nKey={'teams:usage.pageDescription'} />}
      />

      <PageBody>
        <CustomerUsageDashboard accountSlug={account} />
      </PageBody>
    </>
  );
}

export default withI18n(TeamAccountUsagePage);