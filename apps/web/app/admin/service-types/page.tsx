import { AdminGuard } from '@kit/admin/components/admin-guard';
import { PageBody, PageHeader } from '@kit/ui/page';

import { ServiceTypesTable } from './_components/service-types-table';
import { CreateServiceTypeDialog } from './_components/create-service-type-dialog';
import { ImportServiceTypesDialog } from './_components/import-service-types-dialog';
import { getServiceTypes } from './_lib/service-types-actions';

async function ServiceTypesPage() {
  const serviceTypes = await getServiceTypes();

  return (
    <>
      <PageHeader 
        title="Service Types" 
        description="Manage global freight service types available to all accounts"
      >
        <div className="flex gap-2">
          <ImportServiceTypesDialog />
          <CreateServiceTypeDialog />
        </div>
      </PageHeader>

      <PageBody>
        <ServiceTypesTable serviceTypes={serviceTypes} />
      </PageBody>
    </>
  );
}

export default AdminGuard(ServiceTypesPage); 