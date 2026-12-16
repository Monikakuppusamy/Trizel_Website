import { notFound } from 'next/navigation';
import Link from 'next/link';
import { PageBody } from '@kit/ui/page';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { Trans } from '@kit/ui/trans';
import { Button } from '@kit/ui/button';
import { ChevronLeft } from 'lucide-react';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';
import { TeamAccountLayoutPageHeader } from '../../_components/team-account-layout-page-header';
import { getRateCardDetails } from '../_lib/server/my-rate-cards-actions';
import { RateCardDetailsView } from '../_components/rate-card-details-view';
import { requireAccountType } from '../../_lib/server/require-account-type';

interface RateCardDetailsPageProps {
  params: Promise<{ account: string; rateCardId: string }>;
  searchParams: Promise<{ lsp?: string }>;
}

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  const title = i18n.t('teams:myRateCards.detailsTitle');

  return {
    title: title || 'Rate Card Details',
  };
};

async function RateCardDetailsPage({ params, searchParams }: RateCardDetailsPageProps) {
  const { account, rateCardId } = await params;
  const { lsp } = await searchParams;
  
  // Load the team workspace; only a shipper account opens this page (TRZ-531)
  const workspace = await requireAccountType(account, 'shipper');

  try {
    // Fetch the rate card details
    const rateCard = await getRateCardDetails(rateCardId, workspace.account.id);

    return (
      <>
        <TeamAccountLayoutPageHeader
          account={account}
          title={rateCard.rate_card_name || `Rate Card ${rateCard.rate_card_id}`}
          description={
            <div className="flex items-center gap-2">
              <AppBreadcrumbs />
              <span className="text-muted-foreground">•</span>
              <span className="text-sm text-muted-foreground">
                {rateCard.accounts?.name}
              </span>
            </div>
          }
        />

        <PageBody>
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <Link href={`/home/${account}/my-rate-cards`}>
                <Button variant="ghost" size="sm">
                  <ChevronLeft className="mr-2 h-4 w-4" />
                  Back to My Rate Cards
                </Button>
              </Link>

              {lsp && (
                <Link href={`/home/${lsp}/rate-cards/${rateCard.rate_card_id}`}>
                  <Button variant="outline" size="sm">
                    View in {rateCard.accounts?.name} Portal
                  </Button>
                </Link>
              )}
            </div>

            <RateCardDetailsView
              rateCard={rateCard as any}
              lanePairs={(rateCard.rate_card_lane_pairs || []) as any}
              isReadOnly={true}
            />
          </div>
        </PageBody>
      </>
    );
  } catch (error) {
    console.error('Error loading rate card:', error);
    notFound();
  }
}

export default withI18n(RateCardDetailsPage);