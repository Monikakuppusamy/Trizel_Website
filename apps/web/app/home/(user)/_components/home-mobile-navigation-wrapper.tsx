import { isSuperAdmin } from '@kit/admin';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { loadUserApplications } from '../_lib/server/load-user-applications';
import { getPersonalAccountNavigationWithApplications } from '../_lib/personal-account-navigation-with-applications';
import type { UserWorkspace } from '../_lib/server/load-user-workspace';
import { HomeMobileNavigationClient } from './home-mobile-navigation-client';

export async function HomeMobileNavigationWrapper(props: { workspace: UserWorkspace }) {
  const { user } = props.workspace;
  
  // Check if user has any applications
  const { hasApplications } = await loadUserApplications(user.id);
  
  // Check if user is super admin
  const client = getSupabaseServerClient();
  const isAdmin = await isSuperAdmin(client);
  
  // Get dynamic navigation configuration
  const navigationConfig = getPersonalAccountNavigationWithApplications(hasApplications, isAdmin);
  
  return (
    <HomeMobileNavigationClient 
      workspace={props.workspace} 
      navigationConfig={navigationConfig} 
    />
  );
}