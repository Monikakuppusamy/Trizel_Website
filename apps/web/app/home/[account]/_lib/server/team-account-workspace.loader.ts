import 'server-only';

import { cache } from 'react';

import { redirect } from 'next/navigation';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { createTeamAccountsApi } from '@kit/team-accounts/api';

import pathsConfig from '~/config/paths.config';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';

export type TeamAccountWorkspace = Awaited<
  ReturnType<typeof loadTeamWorkspace>
>;

/**
 * Load the account workspace data.
 * We place this function into a separate file so it can be reused in multiple places across the server components.
 *
 * This function is used in the layout component for the account workspace.
 * It is cached so that the data is only fetched once per request.
 *
 * @param accountSlug
 */
export const loadTeamWorkspace = cache(workspaceLoader);

async function workspaceLoader(accountSlug: string) {
  console.log('[Team Workspace Loader] Loading workspace for slug:', accountSlug);
  
  const client = getSupabaseServerClient();
  const api = createTeamAccountsApi(client);

  const [workspace, user] = await Promise.all([
    api.getAccountWorkspace(accountSlug),
    requireUserInServerComponent(),
  ]);

  console.log('[Team Workspace Loader] Workspace result:', {
    hasData: !!workspace.data,
    hasAccount: !!workspace.data?.account,
    error: workspace.error,
    accountSlug,
    userId: user.id,
  });

  // we cannot find any record for the selected account
  // so we redirect the user to the home page
  if (!workspace.data?.account) {
    console.error('[Team Workspace Loader] No account found, redirecting to home');
    return redirect(pathsConfig.app.home);
  }

  console.log('[Team Workspace Loader] Successfully loaded workspace:', {
    accountId: workspace.data.account.id,
    accountName: workspace.data.account.name,
    accountType: workspace.data.account.account_type,
    userRole: workspace.data.account.role,
  });

  return {
    ...workspace.data,
    user,
  };
}
