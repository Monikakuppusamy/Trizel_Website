import { AdminGuard } from '@kit/admin/components/admin-guard';
import { PageBody, PageHeader } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { withI18n } from '~/lib/i18n/with-i18n';
import { TransportModeMappingsContainer } from './_components/transport-mode-mappings-container';

export const metadata = {
  title: 'Transport Mode Container Mappings | Admin',
};

function TransportModeMappingsPage() {
  return (
    <>
      <PageHeader 
        title={<Trans i18nKey="admin:transportModeMappings.title" />}
        description={<Trans i18nKey="admin:transportModeMappings.description" />}
      />

      <PageBody>
        <TransportModeMappingsContainer />
      </PageBody>
    </>
  );
}

export default withI18n(AdminGuard(TransportModeMappingsPage));