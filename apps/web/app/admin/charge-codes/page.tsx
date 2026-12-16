import { AdminGuard } from '@kit/admin/components/admin-guard';
import { PageBody, PageHeader } from '@kit/ui/page';

import { ChargeCodesTable } from './_components/charge-codes-table';
import { CreateChargeCodeDialog } from './_components/create-charge-code-dialog';
import { ImportChargeCodesDialog } from './_components/import-charge-codes-dialog';
import { getChargeCodes } from './_lib/charge-codes-actions';

async function ChargeCodesPage() {
  const chargeCodes = await getChargeCodes();

  return (
    <>
      <PageHeader 
        title="Charge Codes" 
        description="Manage global freight charge codes available to all accounts"
      >
        <div className="flex gap-2">
          <ImportChargeCodesDialog />
          <CreateChargeCodeDialog />
        </div>
      </PageHeader>

      <PageBody>
        <ChargeCodesTable chargeCodes={chargeCodes} />
      </PageBody>
    </>
  );
}

export default AdminGuard(ChargeCodesPage); 