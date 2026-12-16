import { use } from 'react';

import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';

import { TeamAccountLayoutPageHeader } from '../../_components/team-account-layout-page-header';
import { DashboardConfiguration } from './_components/dashboard-configuration';
import { loadDashboardWidgets } from './_lib/server/dashboard-widgets.loader';

interface DashboardSettingsPageProps {
  params: Promise<{ account: string }>;
}

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  const title = i18n.t('teams:settings.dashboard.pageTitle');

  return {
    title,
  };
};

function DashboardSettingsPage({ params }: DashboardSettingsPageProps) {
  const account = use(params).account;
  const widgets = use(loadDashboardWidgets());

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account}
        title={<Trans i18nKey={'teams:settings.dashboard.title'} />}
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <DashboardConfiguration widgets={widgets as any} />
      </PageBody>
    </>
  );
}

export default withI18n(DashboardSettingsPage);