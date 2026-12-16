import { Metadata } from 'next';
import { use } from 'react';

import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { TeamAccountLayoutPageHeader } from '../../_components/team-account-layout-page-header';
import { RoleManagementContainer } from './_components/role-management-container';

export const metadata: Metadata = {
  title: 'Role Management',
};

interface RoleManagementPageProps {
  params: Promise<{
    account: string;
  }>;
}

function RoleManagementPage({ params }: RoleManagementPageProps) {
  const { account } = use(params);

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account}
        title={<Trans i18nKey="teams:roles.title" />}
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <RoleManagementContainer accountSlug={account} />
      </PageBody>
    </>
  );
}

export default RoleManagementPage;