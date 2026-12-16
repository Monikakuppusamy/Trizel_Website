import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';

import { withI18n } from '~/lib/i18n/with-i18n';
import { TeamAccountLayoutPageHeader } from '../../../_components/team-account-layout-page-header';
import { getMasterBillById } from '../../_lib/server/mbl-queries';
import { MblDetail } from './_components/mbl-detail';

interface MblDetailPageProps {
  params: Promise<{ account: string; mblId: string }>;
}

export async function generateMetadata() {
  return {
    title: 'MBL Detail',
  };
}

async function MblDetailPage({ params }: MblDetailPageProps) {
  const { account: accountSlug, mblId } = await params;

  const client = getSupabaseServerClient();

  // Fetch account by slug to get account.id
  const { data: account, error: accountError } = await client
    .from('accounts')
    .select('id')
    .eq('slug', accountSlug)
    .single();

  if (accountError || !account) {
    throw new Error('Account not found');
  }

  const mbl = await getMasterBillById(mblId, account.id);

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={accountSlug}
        title={mbl.mbl_number}
        description={<AppBreadcrumbs values={{ [mblId]: mbl.mbl_number }} />}
      />

      <PageBody>
        <div className="space-y-6">
          {/* Back navigation */}
          <Link
            href={`/home/${accountSlug}/shipments`}
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm transition-colors"
            data-test="back-to-shipments"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Shipments
          </Link>

          {/* MBL detail component */}
          <MblDetail mbl={mbl} accountSlug={accountSlug} />
        </div>
      </PageBody>
    </>
  );
}

export default withI18n(MblDetailPage);
