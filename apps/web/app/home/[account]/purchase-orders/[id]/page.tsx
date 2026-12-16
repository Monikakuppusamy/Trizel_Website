import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { withI18n } from '~/lib/i18n/with-i18n';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';
import { TeamAccountLayoutPageHeader } from '../../_components/team-account-layout-page-header';
import { PoDetailClient } from '../_components/po-detail-client';
import { getPurchaseOrderForReview, getLinkedShipments, getPoAuditLog, getPoUploadHistory } from '../_lib/server/po-queries';
import { getPoAssignment } from '../_lib/server/po-assignment-queries';
import { requireAccountType } from '../../_lib/server/require-account-type';

interface PurchaseOrderDetailPageProps {
  params: Promise<{ account: string; id: string }>;
}

async function PurchaseOrderDetailPage({ params }: PurchaseOrderDetailPageProps) {
  const { account: accountSlug, id: poId } = await params;
  await requireAccountType(accountSlug, 'shipper');

  const client = getSupabaseServerClient();

  const { data: account, error: accountError } = await client
    .from('accounts')
    .select('id')
    .eq('slug', accountSlug)
    .single();

  if (accountError || !account) throw new Error('Account not found');

  await requireUserInServerComponent();

  const [{ po, lineItems }, linkedShipments, auditLog, uploadHistory, assignment] = await Promise.all([
    getPurchaseOrderForReview(poId, account.id),
    getLinkedShipments(poId, account.id),
    getPoAuditLog(poId, account.id),
    getPoUploadHistory(poId, account.id),
    getPoAssignment(poId, account.id),
  ]);

  const pageTitle = `${po.po_number} — ${po.store_name ?? 'Purchase Order'}`;

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={accountSlug}
        title={pageTitle}
        description={<AppBreadcrumbs values={{ [poId]: po.po_number }} />}
      />
      <PageBody>
        <PoDetailClient
          po={po}
          lineItems={lineItems}
          linkedShipments={linkedShipments}
          auditLog={auditLog}
          uploadHistory={uploadHistory}
          assignment={assignment}
          accountId={account.id}
          accountSlug={accountSlug}
        />
      </PageBody>
    </>
  );
}

export async function generateMetadata() {
  return { title: 'Purchase Order Detail' };
}

export default withI18n(PurchaseOrderDetailPage);
