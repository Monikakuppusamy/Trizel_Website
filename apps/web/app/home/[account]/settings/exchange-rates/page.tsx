import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { createTeamAccountsApi } from '@kit/team-accounts/api';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';

import { TeamAccountLayoutPageHeader } from '../../_components/team-account-layout-page-header';
import { ExchangeRatesContainer } from './_components/exchange-rates-container';
import { getAccountExchangeRates } from './_lib/server/exchange-rate-actions';
import { ExchangeRateService } from '../../rate-cards/_lib/server/exchange-rate-service';

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  const title = i18n.t('teams:settings.exchangeRates.pageTitle', {
    defaultValue: 'Exchange Rates',
  });

  return {
    title,
  };
};

interface ExchangeRatesPageProps {
  params: Promise<{ account: string }>;
}

async function ExchangeRatesPage({ params }: ExchangeRatesPageProps) {
  const { account: slug } = await params;
  const api = createTeamAccountsApi(getSupabaseServerClient());
  const accountData = await api.getTeamAccount(slug);

  // Load exchange rates and market rates in parallel
  const exchangeService = new ExchangeRateService();
  const [exchangeRates, marketRates] = await Promise.all([
    getAccountExchangeRates(accountData.id),
    exchangeService.getRates('USD', [
      'AUD', 'CNY', 'EUR', 'GBP', 'NZD', 'JPY', 'SGD', 'HKD',
      'INR', 'THB', 'KRW', 'TWD', 'MYR', 'IDR', 'PHP', 'VND',
      'ZAR', 'PLN', 'BRL', 'CAD',
    ]),
  ]);

  // Add USD to market rates for cross-rate calculations
  const allMarketRates = { USD: 1, ...marketRates };

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={slug}
        title={
          <Trans
            i18nKey="teams:settings.exchangeRates.pageTitle"
            defaults="Exchange Rates"
          />
        }
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <ExchangeRatesContainer
          accountId={accountData.id}
          accountSlug={slug}
          exchangeRates={exchangeRates}
          marketRates={allMarketRates}
        />
      </PageBody>
    </>
  );
}

export default withI18n(ExchangeRatesPage);
