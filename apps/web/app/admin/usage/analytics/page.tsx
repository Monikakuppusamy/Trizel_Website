import { AdminGuard } from '@kit/admin/components/admin-guard';
import { PageBody, PageHeader } from '@kit/ui/page';
import { withI18n } from '~/lib/i18n/with-i18n';
import { UsageAnalyticsDashboard } from './_components/usage-analytics-dashboard';

function AdminUsageAnalyticsPage() {
  return (
    <>
      <PageHeader 
        title="Usage Analytics"
        description="Comprehensive platform usage and revenue analytics"
      />
      <PageBody>
        <UsageAnalyticsDashboard />
      </PageBody>
    </>
  );
}

export default withI18n(AdminGuard(AdminUsageAnalyticsPage));