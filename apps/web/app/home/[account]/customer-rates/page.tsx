import { use } from 'react';

import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';

import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';
import { CustomerRateCardsView } from './_components/customer-rate-cards-view';
import { requireAccountType } from '../_lib/server/require-account-type';

interface CustomerRatesPageProps {
  params: Promise<{ account: string }>;
}

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  const title = i18n.t('Customer Rate Cards');

  return {
    title,
  };
};

function CustomerRatesPage({ params }: CustomerRatesPageProps) {
  const { account } = use(params);
  use(requireAccountType(account, 'shipper'));

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account}
        title={<Trans i18nKey={'Customer Rate Cards'} />}
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <CustomerRateCardsView accountSlug={account} />
      </PageBody>
    </>
  );
}

export default withI18n(CustomerRatesPage);