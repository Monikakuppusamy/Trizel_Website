import { AdminGuard } from '@kit/admin/components/admin-guard';
import { PageBody, PageHeader } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { SubscriptionRequestsList } from './_components/subscription-requests-list';

function SubscriptionRequestsPage() {
  return (
    <>
      <PageHeader 
        title={<Trans i18nKey="admin:subscriptionRequests" />}
        description="Review and approve subscription requests" 
      />

      <PageBody>
        <SubscriptionRequestsList />
      </PageBody>
    </>
  );
}

export default AdminGuard(SubscriptionRequestsPage);