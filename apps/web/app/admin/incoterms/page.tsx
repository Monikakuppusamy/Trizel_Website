import { AdminGuard } from '@kit/admin/components/admin-guard';
import { PageBody, PageHeader } from '@kit/ui/page';

import { IncotermsTable } from './_components/incoterms-table';

function IncotermsPage() {
  return (
    <>
      <PageHeader
        title="Incoterms Management"
        description="Manage international commercial terms"
      />
      <PageBody>
        <IncotermsTable />
      </PageBody>
    </>
  );
}

export default AdminGuard(IncotermsPage);