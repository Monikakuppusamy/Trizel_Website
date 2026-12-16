import { redirect } from 'next/navigation';

import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';

import { TeamAccountLayoutPageHeader } from '../../../_components/team-account-layout-page-header';
import { RateCardCreationForm } from '../../../rate-cards/_components/rate-card-creation-form';
import { getAccountIdBySlug } from '../../../rate-cards/_lib/server/rate-card-actions';
import { checkIsPartnerWithRelationship } from '../../../_lib/server/get-partner-relationship';
import { requireAccountType } from '../../../_lib/server/require-account-type';

interface CreatePartnerRateCardPageProps {
  params: Promise<{
    account: string;
  }>;
}

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  const title = i18n.t('partner:rateCards.createTitle', 'Create Partner Rate Card');

  return {
    title,
  };
};

async function CreatePartnerRateCardPage({ params }: CreatePartnerRateCardPageProps) {
  const { account } = await params;
  await requireAccountType(account, 'lsp');
  
  // Get account ID from slug
  const accountId = await getAccountIdBySlug(account);

  if (!accountId) {
    redirect(`/home/${account}/partners/rate-cards`);
  }
  
  // Get current user and check partner status
  const user = await requireUserInServerComponent();
  const { isPartner, partnerRelationship } = await checkIsPartnerWithRelationship(user.id, accountId);
  
  if (!isPartner || !partnerRelationship) {
    redirect(`/home/${account}/partners/rate-cards`);
  }

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account}
        title={<Trans i18nKey={'partner:rateCards.createTitle'} defaults="Create Rate Card" />}
        description={<Trans i18nKey={'partner:rateCards.createDescription'} defaults="Create a new rate card for your LSP partner" />}
      />

      <PageBody>
        <PartnerRateCardCreationForm 
          accountId={accountId}
          accountSlug={account}
          partnerRelationshipId={partnerRelationship.id}
        />
      </PageBody>
    </>
  );
}

// Wrapper component to pass partner relationship to the form
function PartnerRateCardCreationForm({ 
  accountId, 
  accountSlug,
  partnerRelationshipId 
}: { 
  accountId: string;
  accountSlug: string;
  partnerRelationshipId: string;
}) {
  // Pass partner relationship as vendor relationship for now
  // The form uses vendor_relationship_id field
  return (
    <RateCardCreationForm 
      accountId={accountId}
      accountSlug={accountSlug}
      partnerRelationshipId={partnerRelationshipId}
    />
  );
}

export default withI18n(CreatePartnerRateCardPage);