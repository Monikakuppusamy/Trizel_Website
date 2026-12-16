import { AdminGuard } from '@kit/admin/components/admin-guard';
import { PageBody, PageHeader } from '@kit/ui/page';

import { CreateBusinessAccountForm } from './_components/create-business-account-form';

function CreateBusinessAccountPage() {
  return (
    <>
      <PageHeader
        title="Create Business Account"
        description="Create a new LSP or Shipper account and invite the primary contact"
      />

      <PageBody>
        <div className="max-w-2xl">
          <CreateBusinessAccountForm />
        </div>
      </PageBody>
    </>
  );
}

export default AdminGuard(CreateBusinessAccountPage);