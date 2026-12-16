import { Suspense } from 'react';
import { PageBody } from '@kit/ui/page';
import { GlobalLoader } from '@kit/ui/global-loader';
import { Trans } from '@kit/ui/trans';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';
import { loadTeamWorkspace } from '../../../_lib/server/team-account-workspace.loader';
import { TeamAccountLayoutPageHeader } from '../../../_components/team-account-layout-page-header';
import { RateComparisonDashboard } from '../../_components/rate-comparison-dashboard';

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  const title = i18n.t('teams:rateComparison.pageTitle');

  return {
    title,
  };
};

interface RateComparisonDashboardPageProps {
  params: Promise<{
    account: string;
  }>;
  searchParams: Promise<{
    rates?: string; // comma-separated rate card IDs
    lanes?: string; // comma-separated lane IDs
  }>;
}

async function RateComparisonDashboardPage({ params, searchParams }: RateComparisonDashboardPageProps) {
  const resolvedParams = await params;
  const resolvedSearchParams = await searchParams;
  
  // Load workspace to get the actual account UUID
  const workspace = await loadTeamWorkspace(resolvedParams.account);
  const accountId = workspace.account.id; // This is the actual UUID
  
  const selectedRateCardIds = resolvedSearchParams.rates?.split(',').filter(Boolean) || [];
  const selectedLaneIds = resolvedSearchParams.lanes?.split(',').filter(Boolean) || [];

  if (selectedRateCardIds.length === 0) {
    return (
      <>
      <TeamAccountLayoutPageHeader
        account={resolvedParams.account}
        title={<Trans i18nKey={'teams:rateComparison.title'} />}
        description={<Trans i18nKey={'teams:rateComparison.description'} />}
      />
      <PageBody>
        <div className="container mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col items-center justify-center py-12">
            <h2 className="text-xl font-semibold mb-4">
              <Trans i18nKey="teams:rateComparison.noRatesSelected" />
            </h2>
            <p className="text-muted-foreground">
              <Trans i18nKey="teams:rateComparison.selectRatesToCompare" />
            </p>
          </div>
        </div>
      </PageBody>
      </>
    );
  }

  return (
    <>
    <TeamAccountLayoutPageHeader
        account={resolvedParams.account}
        title={<Trans i18nKey={'teams:rateComparison.title'} />}
        description={<Trans i18nKey={'teams:rateComparison.description'} />}
      />
    <PageBody>
      <div className="container mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              <Trans i18nKey="teams:rateComparison.pageTitle" />
            </h1>
            <p className="text-muted-foreground">
              <Trans 
                i18nKey="teams:rateComparison.comparingRateCards" 
                values={{ count: selectedRateCardIds.length }}
              />
            </p>
          </div>
        </div>

        <Suspense fallback={<GlobalLoader />}>
          <RateComparisonDashboard
            accountId={accountId}
            accountSlug={resolvedParams.account}
            selectedRateCardIds={selectedRateCardIds}
            selectedLaneIds={selectedLaneIds}
          />
        </Suspense>
      </div>
    </PageBody>
    </>
  );
}

export default withI18n(RateComparisonDashboardPage); 