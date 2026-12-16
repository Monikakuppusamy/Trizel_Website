import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { withI18n } from '~/lib/i18n/with-i18n';
import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';
import { UnitsOfMeasurementView } from './_components/units-of-measurement-view';
import { requireAccountType } from '../_lib/server/require-account-type';

interface UnitsOfMeasurementPageProps {
  params: Promise<{ account: string }>;
}

async function UnitsOfMeasurementPage({ params }: UnitsOfMeasurementPageProps) {
  const { account } = await params;

  // Load workspace to keep the page header / breadcrumbs consistent with
  // the rest of the team-account section.
  await requireAccountType(account, 'shipper');

  // Fetch the global units-of-measurement reference data. This table is a
  // read-only lookup (RLS: select to authenticated using (true)) so any
  // member — including vendors — can view it.
  const client = getSupabaseServerClient();
  const { data: units, error } = await client
    .from('units_of_measurement')
    .select('id, uom_code, uom_name, description, uom_type, is_active')
    .eq('is_active', true)
    .order('uom_type', { ascending: true })
    .order('uom_code', { ascending: true });

  if (error) {
    console.error('Error fetching units of measurement:', error);
  }

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account}
        title={<Trans i18nKey="Units of Measurement" />}
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <UnitsOfMeasurementView units={units ?? []} />
      </PageBody>
    </>
  );
}

export default withI18n(UnitsOfMeasurementPage);
