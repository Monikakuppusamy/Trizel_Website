import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';

import { FreightDashboard } from './_components/freight-dashboard';
import { VendorDashboard } from './_components/vendor-dashboard';
import { CustomerDashboard } from './_components/customer-dashboard';
import { PartnerDashboard } from './_components/partner-dashboard';
import { TeamAccountLayoutPageHeader } from './_components/team-account-layout-page-header';
import { checkIsVendor } from './_lib/server/check-vendor-status';
import { checkIsCustomer } from './_lib/server/check-customer-status';
import { checkIsPartner } from './_lib/server/check-partner-status';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';
import { loadTeamWorkspace } from './_lib/server/team-account-workspace.loader';
import { checkLSPProfileComplete } from './_lib/server/check-lsp-profile';


interface TeamAccountHomePageProps {
  params: Promise<{ account: string }>;
}

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  const title = i18n.t('teams:home.pageTitle');

  return {
    title,
  };
};

async function TeamAccountHomePage({ params }: TeamAccountHomePageProps) {
  const account = (await params).account;

  // Load all data in the main component
  const [user, workspace] = await Promise.all([
    requireUserInServerComponent(),
    loadTeamWorkspace(account)
  ]);

  // Check if LSP profile is complete (only for LSP accounts)
  if (workspace.account.account_type === 'lsp') {
    await checkLSPProfileComplete(workspace.account.id, workspace.account.account_type);
  }

  // Check user role to determine which dashboard to show
  const [isVendor, isCustomer, isPartner] = await Promise.all([
    checkIsVendor(user.id, workspace.account.id),
    checkIsCustomer(user.id, workspace.account.id),
    checkIsPartner(user.id, workspace.account.id)
  ]);

  // Determine which dashboard component to render
  let DashboardComponent;
  if (isPartner) {
    DashboardComponent = PartnerDashboard;
  } else if (isCustomer && workspace.account.account_type === 'lsp') {
    DashboardComponent = CustomerDashboard;
  } else if (isVendor) {
    DashboardComponent = VendorDashboard;
  } else {
    DashboardComponent = FreightDashboard;
  }

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account}
        title={<Trans i18nKey={'common:routes.dashboard'} />}
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <DashboardComponent accountSlug={account} />
      </PageBody>
    </>
  );
}

export default withI18n(TeamAccountHomePage);
