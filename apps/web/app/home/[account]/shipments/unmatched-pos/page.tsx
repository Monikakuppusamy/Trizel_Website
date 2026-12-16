import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { withI18n } from '~/lib/i18n/with-i18n';

import { TeamAccountLayoutPageHeader } from '../../_components/team-account-layout-page-header';
import { UnmatchedPosTable } from '../_components/unmatched-pos-table';
import { requireAccountType } from '../../_lib/server/require-account-type';

interface UnmatchedPosPageProps {
  params: Promise<{ account: string }>;
}

async function UnmatchedPosPage({ params }: UnmatchedPosPageProps) {
  const { account } = await params;
  // D-10 — direct-URL backstop for the nav-side gate (T-46-10), now the shared check (TRZ-531)
  const workspace = await requireAccountType(account, 'shipper');

  // D-20 / D-21 — inline projection; do NOT widen shipment-queries.ts
  const client = getSupabaseServerClient();
  const { data, error } = await client
    .from('shipments')
    .select(
      'id, shipment_number, po_link_status, raw_po_reference, eta, container_number',
    )
    .eq('account_id', workspace.account.id)
    .in('po_link_status', ['unmatched', 'no_po'])
    .order('po_link_status', { ascending: false })
    .order('eta', { ascending: true, nullsFirst: false });

  if (error) {
    throw error;
  }

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account}
        title={
          <Trans
            i18nKey="teams:unmatchedPos.pageTitle"
            defaults="Unmatched POs"
          />
        }
        description={
          <Trans
            i18nKey="teams:unmatchedPos.pageDescription"
            defaults="Assign the correct PO to each unresolved shipment."
          />
        }
      />

      <PageBody>
        <UnmatchedPosTable
          accountId={workspace.account.id}
          rows={data ?? []}
        />
      </PageBody>
    </>
  );
}

export default withI18n(UnmatchedPosPage);
