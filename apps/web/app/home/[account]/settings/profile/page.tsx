import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { withI18n } from '~/lib/i18n/with-i18n';
import { TeamAccountLayoutPageHeader } from '../../_components/team-account-layout-page-header';
import { loadTeamWorkspace } from '../../_lib/server/team-account-workspace.loader';
import { CompanyProfileContainer } from './_components/company-profile-container';
import { fetchLSPProfile } from './_lib/server/lsp-profile-actions';

interface ProfileSettingsPageProps {
  params: Promise<{ account: string }>;
}

async function ProfileSettingsPage({ params }: ProfileSettingsPageProps) {
  const { account } = await params;
  
  // Load workspace to get account details
  const workspace = await loadTeamWorkspace(account);
  const client = getSupabaseServerClient();
  
  // Fetch profile based on account type
  let profile = null;
  if (workspace.account.account_type === 'lsp') {
    profile = await fetchLSPProfile(workspace.account.id);
  } else if (workspace.account.account_type === 'shipper') {
    // Fetch shipper profile
    const { data: shipperProfile } = await client
      .from('shipper_profiles')
      .select('*')
      .eq('account_id', workspace.account.id)
      .single();
    
    if (shipperProfile) {
      profile = shipperProfile;
    } else {
      // If no profile exists yet, create a basic one
      // This handles existing shipper accounts that don't have profiles yet
      profile = {
        account_id: workspace.account.id,
        legal_name: workspace.account.name,
        trading_name: workspace.account.name,
        primary_contact_email: (workspace.account as any).email,
        logo_url: workspace.account.picture_url,
        kyc_status: 'pending',
        onboarding_completed: false,
        profile_completion_percentage: 0,
      };
    }
  } else {
    // Fallback for other account types
    const { data } = await client
      .from('accounts')
      .select('*, public_data')
      .eq('id', workspace.account.id)
      .single();
    
    profile = {
      ...(typeof data?.public_data === 'object' && data?.public_data !== null ? data.public_data : {}),
      legal_name: data?.name,
      logo_url: data?.picture_url,
    };
  }

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account}
        title={<Trans i18nKey="Company Profile" />}
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <CompanyProfileContainer 
          profile={profile} 
          accountSlug={account}
          accountId={workspace.account.id}
          accountType={workspace.account.account_type}
        />
      </PageBody>
    </>
  );
}

export default withI18n(ProfileSettingsPage);