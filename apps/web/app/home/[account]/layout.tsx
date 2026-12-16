import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { z } from 'zod';

import { TeamAccountWorkspaceContextProvider } from '@kit/team-accounts/components';
import { Page, PageMobileNavigation, PageNavigation } from '@kit/ui/page';
import { SidebarProvider } from '@kit/ui/shadcn-sidebar';

import { AppLogo } from '~/components/app-logo';
import { getTeamAccountSidebarConfig } from '~/config/team-account-navigation-enhanced.config';
import { withI18n } from '~/lib/i18n/with-i18n';

// local imports
import { TeamAccountLayoutMobileNavigation } from './_components/team-account-layout-mobile-navigation';
import { TeamAccountLayoutSidebar } from './_components/team-account-layout-sidebar';
import { TeamAccountNavigationMenu } from './_components/team-account-navigation-menu';
// Removed unused import
import { loadTeamWorkspace } from './_lib/server/team-account-workspace.loader';
import { checkIsVendor } from './_lib/server/check-vendor-status';
import { checkIsCustomer } from './_lib/server/check-customer-status';
import { checkIsSubcontractor } from './_lib/server/check-subcontractor-status';
import { checkIsPartner } from './_lib/server/check-partner-status';
import { FeedbackButton } from '~/home/_components/feedback-button';

type TeamWorkspaceLayoutProps = React.PropsWithChildren<{
  params: Promise<{ account: string }>;
}>;

/**
 * Filter the accounts list for external roles (vendor, customer, partner, subcontractor).
 * External users should only see the current account they're viewing — not other
 * shipper/LSP accounts they may have been invited to.
 */
function filterAccountsForExternalRole(
  accounts: Array<{ name: string; slug: string | null; picture_url: string | null; [key: string]: any }>,
  currentAccountSlug: string,
  isExternalRole: boolean,
) {
  if (!isExternalRole) return accounts;

  return accounts.filter((a) => a.slug === currentAccountSlug);
}

async function TeamWorkspaceLayout({ children, params }: TeamWorkspaceLayoutProps) {
  const { account } = await params;
  const workspace = await loadTeamWorkspace(account);
  const accountType = workspace.account.account_type as 'lsp' | 'shipper' | undefined;

  // Check subscription access for shipper and LSP accounts
  // Note: We can't redirect from layouts in Next.js 15, so we'll handle this in pages instead

  const state = await getLayoutState(
    account,
    accountType,
    workspace.user.id,
    workspace.account.id
  );

  // External roles (vendor/customer/partner/subcontractor) should not see
  // other accounts in the team switcher
  const isExternalRole = state.isVendor || state.isCustomer || state.isSubcontractor || state.isPartner;
  const filteredAccounts = filterAccountsForExternalRole(
    workspace.accounts as any,
    account,
    isExternalRole,
  );

  // Pass all data as props instead of using use() in child components
  const layoutProps = {
    account,
    workspace: { ...workspace, accounts: filteredAccounts },
    accountType,
    state,
    children
  };

  if (state.style === 'sidebar') {
    return <SidebarLayoutWrapper {...layoutProps} />;
  }

  return <HeaderLayoutWrapper {...layoutProps} />;
}

interface LayoutWrapperProps {
  account: string;
  workspace: any;
  accountType: 'lsp' | 'shipper' | undefined;
  state: any;
  children: React.ReactNode;
}

function SidebarLayoutWrapper({
  account,
  workspace,
  accountType,
  state,
  children,
}: LayoutWrapperProps) {
  const accounts = workspace.accounts.map(({ name, slug, picture_url }: any) => ({
    label: name,
    value: slug,
    image: picture_url,
  }));

  return (
    <TeamAccountWorkspaceContextProvider value={workspace}>
      <SidebarProvider defaultOpen={state.open}>
        <Page style={'sidebar'}>
          <PageNavigation>
            <TeamAccountLayoutSidebar
              account={account}
              accountId={workspace.account.id}
              accountPictureUrl={workspace.account.picture_url}
              accounts={accounts}
              user={workspace.user}
              accountType={accountType}
              isVendor={state.isVendor}
              isCustomer={state.isCustomer}
              isSubcontractor={state.isSubcontractor}
              isPartner={state.isPartner}
            />
          </PageNavigation>

          <PageMobileNavigation className={'flex items-center justify-between'}>
            <AppLogo companyLogo={workspace.account.picture_url} />

            <div className={'flex space-x-4'}>
              <TeamAccountLayoutMobileNavigation
                userId={workspace.user.id}
                accounts={accounts}
                account={account}
                accountType={accountType}
                isVendor={state.isVendor}
                isCustomer={state.isCustomer}
                isSubcontractor={state.isSubcontractor}
                isPartner={state.isPartner}
              />
            </div>
          </PageMobileNavigation>

          {children}
        </Page>
      </SidebarProvider>

      <FeedbackButton
        userName={
          (workspace.user.user_metadata?.name as string) ??
          workspace.user.email.split('@')[0]
        }
        userEmail={workspace.user.email}
        accountSlug={account}
        accountType={accountType}
      />
    </TeamAccountWorkspaceContextProvider>
  );
}

function HeaderLayoutWrapper({
  account,
  workspace,
  accountType,
  state,
  children,
}: LayoutWrapperProps) {
  const accounts = workspace.accounts.map(({ name, slug, picture_url }: any) => ({
    label: name,
    value: slug,
    image: picture_url,
  }));

  return (
    <TeamAccountWorkspaceContextProvider value={workspace}>
      <Page style={'header'}>
        <PageNavigation>
          <TeamAccountNavigationMenu workspace={workspace} />
        </PageNavigation>

        <PageMobileNavigation className={'flex items-center justify-between'}>
          <AppLogo />

          <div className={'group-data-[mobile:hidden]'}>
            <TeamAccountLayoutMobileNavigation
              userId={workspace.user.id}
              accounts={accounts}
              account={account}
              accountType={accountType}
              isVendor={state.isVendor}
              isCustomer={state.isCustomer}
              isSubcontractor={state.isSubcontractor}
              isPartner={state.isPartner}
            />
          </div>
        </PageMobileNavigation>

        {children}
      </Page>

      <FeedbackButton
        userName={
          (workspace.user.user_metadata?.name as string) ??
          workspace.user.email.split('@')[0]
        }
        userEmail={workspace.user.email}
        accountSlug={account}
        accountType={accountType}
      />
    </TeamAccountWorkspaceContextProvider>
  );
}

async function getLayoutState(
  account: string, 
  accountType?: 'lsp' | 'shipper',
  userId?: string,
  accountId?: string
) {
  const cookieStore = await cookies();

  // These are React cache()-wrapped, so calls elsewhere in the request (page,
  // nested components) with the same args reuse this result instead of re-querying.
  const [isVendor, isCustomer, isSubcontractor, isPartner] = await Promise.all([
    userId && accountId && accountType === 'shipper'
      ? checkIsVendor(userId, accountId)
      : Promise.resolve(false),
    userId && accountId && accountType === 'lsp'
      ? checkIsCustomer(userId, accountId)
      : Promise.resolve(false),
    userId && accountId && accountType === 'lsp'
      ? checkIsSubcontractor(userId, accountId)
      : Promise.resolve(false),
    userId && accountId && accountType === 'lsp'
      ? checkIsPartner(userId, accountId)
      : Promise.resolve(false),
  ]);

  const config = getTeamAccountSidebarConfig(account, accountType, isVendor, isCustomer, isSubcontractor, isPartner);

  const LayoutStyleSchema = z
    .enum(['sidebar', 'header', 'custom'])
    .default(config.style);

  const sidebarOpenCookie = cookieStore.get('sidebar:state');
  const layoutCookie = cookieStore.get('layout-style');

  const layoutStyle = LayoutStyleSchema.safeParse(layoutCookie?.value);

  const sidebarOpenCookieValue = sidebarOpenCookie
    ? sidebarOpenCookie.value === 'false'
    : !config.sidebarCollapsed;

  const style = layoutStyle.success ? layoutStyle.data : config.style;

  return {
    open: sidebarOpenCookieValue,
    style,
    isVendor,
    isCustomer,
    isSubcontractor,
    isPartner,
  };
}

export default withI18n(TeamWorkspaceLayout);
