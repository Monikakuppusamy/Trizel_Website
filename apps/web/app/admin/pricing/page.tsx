import { AdminGuard } from '@kit/admin/components/admin-guard';
import { PageBody, PageHeader } from '@kit/ui/page';

import { PricingTiersManager } from './_components/pricing-tiers-manager';

function AdminPricingPage() {
  return (
    <>
      <PageHeader
        title="Pricing Management"
        description="Manage pricing tiers, limits, and overage rates"
      />
      <PageBody>
        <PricingTiersManager />
      </PageBody>
    </>
  );
}

export default AdminGuard(AdminPricingPage);