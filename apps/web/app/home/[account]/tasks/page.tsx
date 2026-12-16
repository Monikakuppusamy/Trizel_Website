import { PageBody, PageHeader } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';

import { loadTeamWorkspace } from '../_lib/server/team-account-workspace.loader';
import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';
import { TaskDashboardClient } from './_components/task-dashboard-client';
import { loadTaskDashboardData } from './_lib/server/tasks.loader';

interface TasksPageProps {
  params: Promise<{ account: string }>;
}

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  const title = i18n.t('teams:tasks.pageTitle', { defaultValue: 'Tasks' });

  return {
    title,
  };
};

async function TasksPage({ params }: TasksPageProps) {
  const { account } = await params;

  const [user, workspace] = await Promise.all([
    requireUserInServerComponent(),
    loadTeamWorkspace(account),
  ]);

  const accountType = workspace.account.account_type || 'shipper';

  // Load initial task data
  const taskData = await loadTaskDashboardData(
    workspace.account.id,
    accountType,
    user.id
  );

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account}
        title={<Trans i18nKey="teams:tasks.pageTitle" defaults="Tasks" />}
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <TaskDashboardClient
          accountId={workspace.account.id}
          accountSlug={account}
          accountType={accountType}
          userId={user.id}
          initialData={taskData}
        />
      </PageBody>
    </>
  );
}

export default withI18n(TasksPage);
