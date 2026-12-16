import { Suspense } from 'react';
import { notFound } from 'next/navigation';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { PageBody } from '@kit/ui/page';
import { Spinner } from '@kit/ui/spinner';

import { TeamAccountLayoutPageHeader } from '../../_components/team-account-layout-page-header';
import { RateCardApprovalView } from './_components/rate-card-approval-view';

interface RateCardApprovalPageProps {
  params: Promise<{ account: string }>;
  searchParams: Promise<{ token?: string }>;
}

async function getRateCardForApproval(token: string) {
  const client = getSupabaseServerClient();
  
  const { data, error } = await (client.rpc as any)('get_rate_card_for_approval', {
    p_approval_token: token
  });
  
  if (error || !data) {
    return null;
  }
  
  return data;
}

export default async function RateCardApprovalPage(props: RateCardApprovalPageProps) {
  const { params, searchParams } = props;
  const { account } = await params;
  const { token } = await searchParams;
  
  if (!token) {
    notFound();
  }
  
  const approvalData = await getRateCardForApproval(token);
  
  if (!approvalData) {
    notFound();
  }
  
  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account}
        title="Rate Card Approval"
        description="Review and approve vendor rate card"
      />
      
      <PageBody>
        <Suspense fallback={<Spinner />}>
          <RateCardApprovalView
            accountSlug={account}
            approvalData={approvalData}
            token={token}
          />
        </Suspense>
      </PageBody>
    </>
  );
}