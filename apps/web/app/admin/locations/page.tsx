import { AdminGuard } from '@kit/admin/components/admin-guard';
import { PageBody, PageHeader } from '@kit/ui/page';

import { LocationsPageClient } from './_components/locations-page-client';
import { getLocations, getCountries } from './_lib/server/location-actions';

interface LocationsManagementPageProps {
  searchParams: Promise<{
    page?: string;
    pageSize?: string;
    search?: string;
  }>;
}

async function LocationsManagementPage({ searchParams }: LocationsManagementPageProps) {
  const params = await searchParams;
  
  // Parse search params
  const page = parseInt(params.page || '1');
  const pageSize = parseInt(params.pageSize || '20');
  const search = params.search || '';
  
  // Fetch locations with pagination and countries
  const [data, countries] = await Promise.all([
    getLocations({
      page,
      pageSize,
      search
    }),
    getCountries()
  ]);

  return (
    <>
      <PageHeader 
        title="Location Management" 
        description={`Manage global locations (ports, airports, cities) available to all accounts (${data.totalCount} total)`}
      />

      <PageBody>
        <LocationsPageClient initialData={data} countries={countries} />
      </PageBody>
    </>
  );
}

export default AdminGuard(LocationsManagementPage);