import { use } from 'react';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';

import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';
import { VendorProfileWrapper } from './_components/vendor-profile-wrapper';
import { requireAccountType } from '../_lib/server/require-account-type';

interface VendorProfilePageProps {
  params: Promise<{ account: string }>;
}

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  const title = i18n.t('teams:vendorProfile.pageTitle');

  return {
    title,
  };
};

function VendorProfilePage({ params }: VendorProfilePageProps) {
  const account = use(params).account;
  use(requireAccountType(account, 'shipper'));

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account}
        title={<Trans i18nKey={'teams:vendorProfile.title'} defaults="Vendor Profile" />}
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <VendorProfileWrapper accountSlug={account} />
      </PageBody>
    </>
  );
}

export default withI18n(VendorProfilePage);