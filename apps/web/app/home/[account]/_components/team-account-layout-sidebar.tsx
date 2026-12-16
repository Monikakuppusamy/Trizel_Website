import type { User } from '@supabase/supabase-js';

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  useSidebar,
} from '@kit/ui/shadcn-sidebar';

import { ProfileAccountDropdownContainer } from '~/components//personal-account-dropdown-container';
import { AppLogo } from '~/components/app-logo';
import { getTeamAccountSidebarConfig } from '~/config/team-account-navigation-enhanced.config';
import { TeamAccountNotifications } from '~/home/[account]/_components/team-account-notifications';

import { TeamAccountAccountsSelector } from '../_components/team-account-accounts-selector';
import { TeamAccountLayoutSidebarNavigation } from './team-account-layout-sidebar-navigation';
import { SidebarLogo } from './sidebar-logo';

type AccountModel = {
  label: string | null;
  value: string | null;
  image: string | null;
};

export function TeamAccountLayoutSidebar(props: {
  account: string;
  accountId: string;
  accountPictureUrl?: string | null;
  accounts: AccountModel[];
  user: User;
  accountType?: 'lsp' | 'shipper';
  isVendor?: boolean;
  isCustomer?: boolean;
  isSubcontractor?: boolean;
  isPartner?: boolean;
}) {
  return (
    <SidebarContainer
      account={props.account}
      accountId={props.accountId}
      accountPictureUrl={props.accountPictureUrl}
      accounts={props.accounts}
      user={props.user}
      accountType={props.accountType}
      isVendor={props.isVendor}
      isCustomer={props.isCustomer}
      isSubcontractor={props.isSubcontractor}
      isPartner={props.isPartner}
    />
  );
}

function SidebarContainer(props: {
  account: string;
  accountId: string;
  accountPictureUrl?: string | null;
  accounts: AccountModel[];
  user: User;
  accountType?: 'lsp' | 'shipper';
  isVendor?: boolean;
  isCustomer?: boolean;
  isSubcontractor?: boolean;
  isPartner?: boolean;
}) {
  const { account, accounts, user, accountType, isVendor, isCustomer, isSubcontractor, isPartner, accountPictureUrl } = props;
  const userId = user.id;

  const config = getTeamAccountSidebarConfig(account, accountType, isVendor, isCustomer, isSubcontractor, isPartner);
  const collapsible = config.sidebarCollapsedStyle;

  return (
    <Sidebar collapsible={collapsible}>
      <SidebarHeader className={'h-16 justify-center'}>
        <div className={'flex items-center justify-between gap-x-3'}>
          <TeamAccountAccountsSelector
            userId={userId}
            selectedAccount={account}
            accounts={accounts}
          />

          <div className={'group-data-[minimized=true]:hidden'}>
            <TeamAccountNotifications
              userId={userId}
              accountId={props.accountId}
            />
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent className={`flex-1 overflow-y-auto`}>
        <TeamAccountLayoutSidebarNavigation config={config} />
      </SidebarContent>

      <SidebarFooter className="p-4 space-y-4">
        {/* Company Logo */}
        <SidebarLogo accountPictureUrl={accountPictureUrl} />
        
        {/* Profile Dropdown */}
        <SidebarContent>
          <ProfileAccountDropdownContainer user={props.user as any} />
        </SidebarContent>
      </SidebarFooter>
    </Sidebar>
  );
}
