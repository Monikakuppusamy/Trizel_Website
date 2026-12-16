import { Suspense } from 'react';

import { AdminGuard } from '@kit/admin/components/admin-guard';
import { PageBody, PageHeader } from '@kit/ui/page';
import { Spinner } from '@kit/ui/spinner';

import { withI18n } from '~/lib/i18n/with-i18n';
import { UsageOverviewClient } from './_components/usage-overview-client';

async function AdminUsagePage() {
  return (
    <>
      <PageHeader
        title="Usage Monitoring"
        description="Monitor usage across all accounts with date range and account type filtering"
      />

      <PageBody>
        <Suspense fallback={
          <div className="flex items-center justify-center p-8">
            <Spinner className="h-8 w-8" />
          </div>
        }>
          <UsageOverviewClient />
        </Suspense>
      </PageBody>
    </>
  );
}

export default withI18n(AdminGuard(AdminUsagePage));
