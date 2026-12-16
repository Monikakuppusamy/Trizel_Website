import { AdminGuard } from '@kit/admin/components/admin-guard';
import { PageBody, PageHeader } from '@kit/ui/page';

import { CarriersPageClient } from './_components/carriers-page-client';
import { CarriersTabs } from './_components/carriers-tabs';
import { PendingCarriersReview } from './_components/pending-carriers-review';
import { getCarriers } from './_lib/carriers-actions';
import {
  getPendingCarriers,
  getPendingCarriersCount,
  getActiveCarriersForMerge,
} from './_lib/pending-carriers-actions';

interface CarriersPageProps {
  searchParams: Promise<{
    page?: string;
    pageSize?: string;
    search?: string;
    tab?: string;
  }>;
}

async function CarriersPage({ searchParams }: CarriersPageProps) {
  const params = await searchParams;

  // Parse search params
  const page = parseInt(params.page || '1');
  const pageSize = parseInt(params.pageSize || '20');
  const search = params.search || '';
  const activeTab = params.tab || 'active';
  const status = activeTab === 'rejected' ? 'rejected' : 'active';

  // Fetch data in parallel
  const [data, pendingCarriers, pendingCount, activeCarriersForMerge] =
    await Promise.all([
      getCarriers({ page, pageSize, search, status }),
      getPendingCarriers(),
      getPendingCarriersCount(),
      getActiveCarriersForMerge(),
    ]);

  return (
    <>
      <PageHeader
        title="Global Carriers"
        description={`Manage global carriers available to all accounts (${data.totalCount} total)`}
      />

      <PageBody>
        <CarriersTabs activeTab={activeTab} pendingCount={pendingCount}>
          {{
            active: <CarriersPageClient initialData={data} />,
            pending: (
              <PendingCarriersReview
                pendingCarriers={pendingCarriers}
                activeCarriers={activeCarriersForMerge}
              />
            ),
            rejected: <CarriersPageClient initialData={data} />,
          }}
        </CarriersTabs>
      </PageBody>
    </>
  );
}

export default AdminGuard(CarriersPage);
