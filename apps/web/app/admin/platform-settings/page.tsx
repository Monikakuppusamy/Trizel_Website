import { AdminGuard } from '@kit/admin/components/admin-guard';
import { PageBody, PageHeader } from '@kit/ui/page';

import { PlatformSettingsForm } from './_components/platform-settings-form';

function PlatformSettingsPage() {
  return (
    <>
      <PageHeader
        title="Platform Settings"
        description="Workflow toggles for the purchase order → LSP assignment flow"
      />
      <PageBody>
        <PlatformSettingsForm />
      </PageBody>
    </>
  );
}

export default AdminGuard(PlatformSettingsPage);
