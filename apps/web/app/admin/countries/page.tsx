import { AdminGuard } from '@kit/admin/components/admin-guard';
import { PageBody, PageHeader } from '@kit/ui/page';

import { CountriesPageClient } from './_components/countries-page-client';
import { getCountries } from './_lib/server/country-actions';

interface CountriesManagementPageProps {
  searchParams: Promise<{
    page?: string;
    pageSize?: string;
    search?: string;
  }>;
}

async function CountriesManagementPage({ searchParams }: CountriesManagementPageProps) {
  const params = await searchParams;

  // Parse search params
  const page = parseInt(params.page || '1');
  const pageSize = parseInt(params.pageSize || '20');
  const search = params.search || '';

  // Fetch countries with pagination
  const data = await getCountries({
    page,
    pageSize,
    search
  });

  return (
    <>
      <PageHeader
        title="Country Management"
        description={`Manage ISO country codes available to all accounts (${data.totalCount} total)`}
      />

      <PageBody>
        <CountriesPageClient initialData={data} />
      </PageBody>
    </>
  );
}

export default AdminGuard(CountriesManagementPage);
