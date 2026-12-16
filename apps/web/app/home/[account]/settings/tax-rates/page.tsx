import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { createTeamAccountsApi } from '@kit/team-accounts/api';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';

import { TeamAccountLayoutPageHeader } from '../../_components/team-account-layout-page-header';
import { TaxRatesContainer } from './_components/tax-rates-container';
import {
  getAccountTaxRates,
  getAvailableTaxTypes,
} from './_lib/tax-rate-actions';

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  const title = i18n.t('teams:settings.taxRates.pageTitle', {
    defaultValue: 'Tax Rates',
  });

  return {
    title,
  };
};

interface TaxRatesPageProps {
  params: Promise<{ account: string }>;
}

async function TaxRatesPage({ params }: TaxRatesPageProps) {
  const { account: slug } = await params;
  const api = createTeamAccountsApi(getSupabaseServerClient());
  const accountData = await api.getTeamAccount(slug);

  // Load data in parallel
  const [taxRates, availableTaxTypes] = await Promise.all([
    getAccountTaxRates(accountData.id),
    getAvailableTaxTypes(),
  ]);

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={slug}
        title={
          <Trans
            i18nKey="teams:settings.taxRates.pageTitle"
            defaults="Tax Rates"
          />
        }
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <TaxRatesContainer
          accountId={accountData.id}
          accountSlug={slug}
          taxRates={taxRates}
          availableTaxTypes={availableTaxTypes}
        />
      </PageBody>
    </>
  );
}

export default withI18n(TaxRatesPage);
