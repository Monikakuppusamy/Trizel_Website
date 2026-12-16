import { use } from 'react';

import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';

import { VendorsList } from './_components/vendors-list';
import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';
import { requireAccountType } from '../_lib/server/require-account-type';

interface VendorsPageProps {
  params: Promise<{ account: string }>;
}

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  const title = i18n.t('teams:vendors.pageTitle');

  return {
    title,
  };
};

function VendorsPage({ params }: VendorsPageProps) {
  const { account } = use(params);
  use(requireAccountType(account, 'shipper'));

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account}
        title={<Trans i18nKey={'teams:vendors.pageTitle'} />}
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <VendorsList accountSlug={account} />
      </PageBody>
    </>
  );
}

export default withI18n(VendorsPage);