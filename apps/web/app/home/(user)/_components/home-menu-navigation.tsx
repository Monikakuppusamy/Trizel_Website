import {
  BorderedNavigationMenu,
  BorderedNavigationMenuItem,
} from '@kit/ui/bordered-navigation-menu';
import { If } from '@kit/ui/if';
import { isSuperAdmin } from '@kit/admin';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { AppLogo } from '~/components/app-logo';
import { ProfileAccountDropdownContainer } from '~/components/personal-account-dropdown-container';
import featuresFlagConfig from '~/config/feature-flags.config';

// home imports
import { HomeAccountSelector } from '../_components/home-account-selector';
import { UserNotifications } from '../_components/user-notifications';
import { type UserWorkspace } from '../_lib/server/load-user-workspace';
import { loadUserApplications } from '../_lib/server/load-user-applications';
import { getPersonalAccountNavigationWithApplications } from '../_lib/personal-account-navigation-with-applications';

export async function HomeMenuNavigation(props: { workspace: UserWorkspace }) {
  const { workspace, user, accounts } = props.workspace;
  
  // Check if user has any applications
  const { hasApplications } = await loadUserApplications(user.id);
  
  // Check if user is super admin
  const client = getSupabaseServerClient();
  const isAdmin = await isSuperAdmin(client);
  
  // Get dynamic navigation configuration
  const navigationConfig = getPersonalAccountNavigationWithApplications(hasApplications, isAdmin);

  const routes = navigationConfig.routes.reduce<
    Array<{
      path: string;
      label: string;
      Icon?: React.ReactNode;
      end?: boolean | ((path: string) => boolean);
    }>
  >((acc, item) => {
    if ('children' in item) {
      return [...acc, ...item.children];
    }

    if ('divider' in item) {
      return acc;
    }

    return [...acc, item];
  }, []);

  return (
    <div className={'flex w-full flex-1 justify-between'}>
      <div className={'flex items-center space-x-8'}>
        <AppLogo />

        <BorderedNavigationMenu>
          {routes.map((route) => (
            <BorderedNavigationMenuItem {...route} key={route.path} />
          ))}
        </BorderedNavigationMenu>
      </div>

      <div className={'flex justify-end space-x-2.5'}>
        <UserNotifications userId={user.id} />

        <If condition={featuresFlagConfig.enableTeamAccounts}>
          <HomeAccountSelector userId={user.id} accounts={accounts} />
        </If>

        <div>
          <ProfileAccountDropdownContainer
            user={user}
            account={workspace}
            showProfileName={false}
          />
        </div>
      </div>
    </div>
  );
}
