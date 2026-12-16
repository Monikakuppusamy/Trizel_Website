import { AdminGuard } from '@kit/admin/components/admin-guard';
import { PageBody, PageHeader } from '@kit/ui/page';
import { withI18n } from '~/lib/i18n/with-i18n';
import { RealTimeUsageMonitor } from '../_components/real-time-usage-monitor';

function AdminRealTimeUsagePage() {
  return (
    <>
      <PageHeader 
        title="Real-time Usage Monitoring"
        description="Monitor platform usage across all accounts in real-time"
      />
      <PageBody>
        <RealTimeUsageMonitor />
      </PageBody>
    </>
  );
}

export default withI18n(AdminGuard(AdminRealTimeUsagePage));