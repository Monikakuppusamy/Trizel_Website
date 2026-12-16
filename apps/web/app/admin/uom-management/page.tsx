import { AdminGuard } from '@kit/admin/components/admin-guard';
import { PageBody, PageHeader } from '@kit/ui/page';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';

import { ContainerSizesTable } from './_components/container-sizes-table';
import { UnitsOfMeasurementTable } from './_components/units-of-measurement-table';
import { CreateContainerSizeDialog } from './_components/create-container-size-dialog';
import { CreateUOMDialog } from './_components/create-uom-dialog';
import { ImportContainerSizesDialog } from './_components/import-container-sizes-dialog';
import { ImportUOMDialog } from './_components/import-uom-dialog';
import { getContainerSizes, getUnitsOfMeasurement } from './_lib/uom-actions';

async function UOMManagementPage() {
  const [containerSizes, unitsOfMeasurement] = await Promise.all([
    getContainerSizes(),
    getUnitsOfMeasurement()
  ]);

  return (
    <>
      <PageHeader 
        title="UOM Management" 
        description="Manage global units of measurement and container sizes available to all accounts"
      />

      <PageBody>
        <Tabs defaultValue="container-sizes" className="space-y-6">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="container-sizes">Container Sizes</TabsTrigger>
            <TabsTrigger value="units-of-measurement">Units of Measurement</TabsTrigger>
          </TabsList>
          
          <TabsContent value="container-sizes" className="space-y-4">
            <div className="flex justify-between items-center">
              <div>
                <h2 className="text-xl font-semibold">Container Sizes</h2>
                <p className="text-sm text-muted-foreground">
                  Manage standard container sizes (20GP, 40HC, etc.) with TEU factors
                </p>
              </div>
              <div className="flex gap-2">
                <ImportContainerSizesDialog />
                <CreateContainerSizeDialog />
              </div>
            </div>
            <ContainerSizesTable containerSizes={containerSizes} />
          </TabsContent>
          
          <TabsContent value="units-of-measurement" className="space-y-4">
            <div className="flex justify-between items-center">
              <div>
                <h2 className="text-xl font-semibold">Units of Measurement</h2>
                <p className="text-sm text-muted-foreground">
                  Manage freight units (TEU, CBM, KG, etc.) with conversion factors
                </p>
              </div>
              <div className="flex gap-2">
                <ImportUOMDialog />
                <CreateUOMDialog />
              </div>
            </div>
            <UnitsOfMeasurementTable unitsOfMeasurement={unitsOfMeasurement} />
          </TabsContent>
        </Tabs>
      </PageBody>
    </>
  );
}

export default AdminGuard(UOMManagementPage);