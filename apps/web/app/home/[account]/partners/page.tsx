import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';

import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';
import { getPartners, getPartnerInvitations } from './_lib/server/get-partners';
import { PartnersListView } from './_components/partners-list-view';
import { requireAccountType } from '../_lib/server/require-account-type';

interface PartnersPageProps {
  params: Promise<{
    account: string;
  }>;
}

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  const title = i18n.t('teams:partnerNetwork.pageTitle', 'Partner Network');

  return {
    title,
  };
};

async function PartnersPage({ params }: PartnersPageProps) {
  const { account } = await params;
  const workspace = await requireAccountType(account, 'lsp');
  
  // Fetch partners and invitations
  const [partners, invitations] = await Promise.all([
    getPartners(workspace.account.id),
    getPartnerInvitations(workspace.account.id)
  ]);

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account}
        title={<Trans i18nKey={'teams:partnerNetwork.pageTitle'} defaults="Partner Network" />}
        description={<Trans i18nKey={'teams:partnerNetwork.pageDescription'} defaults="Manage your LSP-to-LSP partner relationships" />}
      />

      <PageBody>
        <PartnersListView 
          partners={partners}
          invitations={invitations}
          accountSlug={account}
          accountId={workspace.account.id}
        />
      </PageBody>
    </>
  );
}

export default withI18n(PartnersPage);