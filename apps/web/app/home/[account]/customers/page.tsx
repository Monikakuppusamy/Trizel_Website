import { use } from 'react';

import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';

import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';
import { CustomersListView } from './_components/customers-list-view';
import { requireAccountType } from '../_lib/server/require-account-type';

interface CustomersPageProps {
  params: Promise<{ account: string }>;
}

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  const title = i18n.t('teams:customers.pageTitle');

  return {
    title,
  };
};

function CustomersPage({ params }: CustomersPageProps) {
  const account = use(params).account;
  use(requireAccountType(account, 'lsp'));

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account}
        title={<Trans i18nKey={'teams:customers.pageTitle'} />}
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <CustomersListView accountSlug={account} />
      </PageBody>
    </>
  );
}

export default withI18n(CustomersPage);