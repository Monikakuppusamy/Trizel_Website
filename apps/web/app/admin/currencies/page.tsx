import { AdminGuard } from '@kit/admin/components/admin-guard';
import { PageBody, PageHeader } from '@kit/ui/page';

import { CurrenciesPageClient } from './_components/currencies-page-client';
import { getCurrencies } from './_lib/server/currency-actions';

async function CurrenciesPage() {
  const currencies = await getCurrencies();

  return (
    <>
      <PageHeader
        title="Currencies"
        description={`Manage supported currencies (${currencies.length} total)`}
      />

      <PageBody>
        <CurrenciesPageClient currencies={currencies} />
      </PageBody>
    </>
  );
}

export default AdminGuard(CurrenciesPage);
