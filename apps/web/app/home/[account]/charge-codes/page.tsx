import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { withI18n } from '~/lib/i18n/with-i18n';
import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';
import { ChargeCodesView } from './_components/charge-codes-view';
import { requireAccountType } from '../_lib/server/require-account-type';

interface ChargeCodesPageProps {
  params: Promise<{ account: string }>;
}

async function ChargeCodesPage({ params }: ChargeCodesPageProps) {
  const { account } = await params;
  
  // Load workspace to get account details
  const workspace = await requireAccountType(account, 'shipper');
  
  // Fetch charge codes from the database
  const client = getSupabaseServerClient();
  const { data: chargeCodes, error } = await client
    .from('charge_codes')
    .select('*')
    .order('segment', { ascending: true })
    .order('charge_name', { ascending: true });
  
  // Log for debugging
  if (error) {
    console.error('Error fetching charge codes:', error);
  } else {
    console.log('Charge codes fetched:', chargeCodes?.length || 0, 'records');
  }

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account}
        title={<Trans i18nKey="Charge Codes" />}
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <ChargeCodesView 
          chargeCodes={(chargeCodes || []) as any}
          accountType={workspace.account.account_type}
        />
      </PageBody>
    </>
  );
}

export default withI18n(ChargeCodesPage);