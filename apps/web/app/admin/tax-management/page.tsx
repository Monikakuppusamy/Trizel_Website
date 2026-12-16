import { AdminGuard } from '@kit/admin/components/admin-guard';
import { PageBody, PageHeader } from '@kit/ui/page';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';

import { TaxJurisdictionsTab } from './_components/tax-jurisdictions-tab';
import { TaxTypesTab } from './_components/tax-types-tab';
import {
  getTaxJurisdictions,
  getTaxTypes,
  getTaxTypesWithJurisdictionCount,
} from './_lib/tax-actions';

async function TaxManagementPage() {
  // Load data in parallel
  const [jurisdictionsWithCount, jurisdictions, taxTypes] = await Promise.all([
    getTaxTypesWithJurisdictionCount(),
    getTaxJurisdictions(),
    getTaxTypes(),
  ]);

  return (
    <>
      <PageHeader
        title="Tax Configuration"
        description="Manage global tax jurisdictions and tax types for all accounts"
      />

      <PageBody>
        <Tabs defaultValue="jurisdictions" className="w-full">
          <TabsList className="mb-4">
            <TabsTrigger value="jurisdictions">
              Jurisdictions ({jurisdictionsWithCount.length})
            </TabsTrigger>
            <TabsTrigger value="tax-types">
              Tax Types ({taxTypes.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="jurisdictions">
            <TaxJurisdictionsTab jurisdictions={jurisdictionsWithCount} />
          </TabsContent>

          <TabsContent value="tax-types">
            <TaxTypesTab taxTypes={taxTypes as any} jurisdictions={jurisdictions} />
          </TabsContent>
        </Tabs>
      </PageBody>
    </>
  );
}

export default AdminGuard(TaxManagementPage);
