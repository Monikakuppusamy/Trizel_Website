import { notFound } from 'next/navigation';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { PageBody } from '@kit/ui/page';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';

import { TeamAccountLayoutPageHeader } from '../../_components/team-account-layout-page-header';
import { PartnerProfileView } from './_components/partner-profile-view';
import { requireAccountType } from '../../_lib/server/require-account-type';

interface PartnerProfilePageProps {
  params: Promise<{
    account: string;
    id: string;
  }>;
}

export default async function PartnerProfilePage(props: PartnerProfilePageProps) {
  const params = await props.params;
  const { account: accountSlug, id: relationshipId } = params;
  
  const client = getSupabaseServerClient();
  const workspace = await requireAccountType(accountSlug, 'lsp');
  
  // Fetch partner relationship details
  const { data: relationship, error } = await client
    .from('partner_relationships')
    .select(`
      *,
      partner_user:partner_user_id (
        id,
        name,
        slug,
        email,
        picture_url
      )
    `)
    .eq('id', relationshipId)
    .eq('primary_lsp_account_id', workspace.account.id)
    .single() as { data: any; error: any };

  if (error || !relationship) {
    notFound();
  }

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={accountSlug}
        title={relationship.partner_user?.name}
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <PartnerProfileView
          relationship={relationship}
          accountId={workspace.account.id}
        />
      </PageBody>
    </>
  );
}

export async function generateMetadata(props: PartnerProfilePageProps) {
  const params = await props.params;
  const client = getSupabaseServerClient();
  
  const { data: relationship } = await client
    .from('partner_relationships')
    .select('partner_user:partner_user_id(name)')
    .eq('id', params.id)
    .single() as { data: any; error: any };

  return {
    title: relationship?.partner_user?.name || 'Partner Profile',
  };
}