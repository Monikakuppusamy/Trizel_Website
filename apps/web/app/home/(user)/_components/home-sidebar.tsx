import { use } from 'react';

import { If } from '@kit/ui/if';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarNavigation,
} from '@kit/ui/shadcn-sidebar';
import { cn } from '@kit/ui/utils';
import { isSuperAdmin } from '@kit/admin';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { AppLogo } from '~/components/app-logo';
import { ProfileAccountDropdownContainer } from '~/components/personal-account-dropdown-container';
import featuresFlagConfig from '~/config/feature-flags.config';
import { personalAccountNavigationConfig } from '~/config/personal-account-navigation.config';
import { UserNotifications } from '~/home/(user)/_components/user-notifications';

// home imports
import type { UserWorkspace } from '../_lib/server/load-user-workspace';
import { HomeAccountSelector } from './home-account-selector';
import { loadUserApplications } from '../_lib/server/load-user-applications';
import { getPersonalAccountNavigationWithApplications } from '../_lib/personal-account-navigation-with-applications';
import { loadBlogMembership } from '../blog/_lib/server/blog-portal.loader';

interface HomeSidebarProps {
  workspace: UserWorkspace;
}

export async function HomeSidebar(props: HomeSidebarProps) {
  const { workspace, user, accounts } = props.workspace;
  
  // Check if user has any applications
  const { hasApplications } = await loadUserApplications(user.id);
  
  // Check if user is super admin
  const client = getSupabaseServerClient();
  const isAdmin = await isSuperAdmin(client);

  // Only blog members see the Blog entry - the portal 404s for everyone else
  const { isMember: isBlogMember } = await loadBlogMembership();

  // Get dynamic navigation configuration based on whether user has applications and admin status
  const navigationConfig = getPersonalAccountNavigationWithApplications(hasApplications, isAdmin, isBlogMember);
  const collapsible = navigationConfig.sidebarCollapsedStyle;

  return (
    <Sidebar collapsible={collapsible}>
      <SidebarHeader className={'h-16 justify-center'}>
        <div className={'flex items-center justify-between gap-x-3'}>
          <If
            condition={featuresFlagConfig.enableTeamAccounts}
            fallback={
              <AppLogo
                className={cn(
                  'p-2 group-data-[minimized=true]/sidebar:max-w-full group-data-[minimized=true]/sidebar:py-0',
                )}
              />
            }
          >
            <HomeAccountSelector userId={user.id} accounts={accounts} />
          </If>

          <div className={'group-data-[minimized=true]/sidebar:hidden'}>
            <UserNotifications userId={user.id} />
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarNavigation config={navigationConfig} />
      </SidebarContent>

      <SidebarFooter>
        <ProfileAccountDropdownContainer user={user} account={workspace} />
      </SidebarFooter>
    </Sidebar>
  );
}
