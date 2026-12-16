import { use } from 'react';

import { PageBody, PageHeader } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';

import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';
import { SubscriptionStatusView } from './_components/subscription-status-view';

interface SubscriptionStatusPageProps {
  params: Promise<{
    account: string;
  }>;
}

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  const title = i18n.t('teams:subscription.status.pageTitle');

  return {
    title,
  };
};

function SubscriptionStatusPage({ params }: SubscriptionStatusPageProps) {
  const { account } = use(params);

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account}
        title={<Trans i18nKey={'teams:subscription.status.title'} />}
        description={<Trans i18nKey={'teams:subscription.status.description'} />}
      />

      <PageBody>
        <SubscriptionStatusView accountSlug={account} />
      </PageBody>
    </>
  );
}

export default withI18n(SubscriptionStatusPage);