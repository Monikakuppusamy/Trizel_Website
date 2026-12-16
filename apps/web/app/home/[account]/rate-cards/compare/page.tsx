import { use } from 'react';
import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';
import { TeamAccountLayoutPageHeader } from '../../_components/team-account-layout-page-header';
import { RateComparisonFilters } from '../_components/rate-comparison-filters';
import { loadTeamWorkspace } from '../../_lib/server/team-account-workspace.loader';

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  const title = i18n.t('teams:rateComparison.title');

  return {
    title,
  };
};

interface RateComparisonPageProps {
  params: Promise<{ account: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function RateComparisonPage({ params, searchParams }: RateComparisonPageProps) {
  const { account } = use(params);
  const filters = use(searchParams);

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account}
        title={<Trans i18nKey={'teams:rateComparison.title'} />}
        description={<Trans i18nKey={'teams:rateComparison.description'} />}
      />

      <PageBody>
        <RateComparisonPageContent accountSlug={account} filters={filters} />
      </PageBody>
    </>
  );
}

async function RateComparisonPageContent({ 
  accountSlug, 
  filters 
}: { 
  accountSlug: string;
  filters: Record<string, string | string[] | undefined>;
}) {
  const workspace = await loadTeamWorkspace(accountSlug);

  return (
    <RateComparisonFilters 
      accountId={workspace.account.id}
      accountSlug={accountSlug}
      accountType={workspace.account.account_type as 'lsp' | 'shipper'}
      initialFilters={filters}
    />
  );
}

export default withI18n(RateComparisonPage);