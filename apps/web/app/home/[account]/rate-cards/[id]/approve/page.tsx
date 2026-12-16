import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';

import { withI18n } from '~/lib/i18n/with-i18n';
import { TeamAccountLayoutPageHeader } from '~/home/[account]/_components/team-account-layout-page-header';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

import { getRateCardById } from '../../_lib/server/rate-card-actions';
import { RateCardApprovalForm } from './_components/rate-card-approval-form';

interface RateCardApprovalPageProps {
  params: Promise<{
    account: string;
    id: string;
  }>;
  searchParams: Promise<{
    token?: string;
    approval?: string;
  }>;
}

// The approval is found by its token (the emailed link) or by its id (the in-app lists, which do not
// hold the token: it is not readable with a signed-in session). Either way it must be this rate
// card's, pending and unexpired. Whether the signed-in user may decide it in the app is a separate
// question, answered in `namedUser`: only the approver the row names by user id can (the by-id action
// checks the same thing). The caller decides what to show everyone else.
async function verifyApprovalToken(
  ref: { token?: string; approvalId?: string },
  rateCardId: string,
  userId: string,
  userEmail: string
) {
  const adminClient = getSupabaseServerAdminClient();
  
  // Named columns, never the token: this row is passed to a client component, and the form decides
  // through the by-id action, so the browser never holds a token that works without a session.
  let approvalQuery = adminClient
    .from('rate_card_approvals')
    .select('id, rate_card_id, approver_user_id, approver_email, approver_name, approval_role, approval_sequence, is_final_approver, approval_status')
    .eq('rate_card_id', rateCardId)
    .eq('approval_status', 'pending')
    // A live approval only: a token past its expiry cannot be decided (the database function refuses it).
    .gt('token_expires_at', new Date().toISOString());

  approvalQuery = ref.token
    ? approvalQuery.eq('approval_token', ref.token)
    : approvalQuery.eq('id', ref.approvalId!);

  const { data: row, error } = await approvalQuery.single();

  if (error || !row) {
    return null;
  }

  // The user id of another approver never goes on to the browser.
  const { approver_user_id: approverUserId, ...approval } = row;
  const namedUser = !!approverUserId && approverUserId === userId;
  const emailMatches =
    !!userEmail && approval.approver_email?.toLowerCase() === userEmail.toLowerCase();

  // Check if it's the approver's turn
  // Get all approvals for this rate card
  const { data: allApprovals } = await adminClient
    .from('rate_card_approvals')
    .select('id, approval_sequence, approval_status')
    .eq('rate_card_id', rateCardId)
    .order('approval_sequence', { ascending: true });

  if (!allApprovals) return null;

  if (!namedUser) {
    return { ...approval, canApprove: false, namedUser: false, emailMatches };
  }

  // Check that no earlier approver is still waiting. This is the rule the database function applies:
  // only a PENDING earlier row blocks. Approved rows are done, and rejected and expired rows belong to
  // a round that was closed (a rejection expires the round's other pending rows, and a card that was
  // submitted again keeps its old rows as history), so none of them blocks.
  const previousApprovals = allApprovals.filter(
    a => a.approval_sequence < approval.approval_sequence
  );
  
  const allPreviousApproved = previousApprovals.every(
    a => a.approval_status !== 'pending'
  );

  if (!allPreviousApproved) {
    return { ...approval, canApprove: false, namedUser: true, emailMatches };
  }

  return { ...approval, canApprove: true, namedUser: true, emailMatches };
}

async function RateCardApprovalPage(props: RateCardApprovalPageProps) {
  const params = await props.params;
  const searchParams = await props.searchParams;
  const { account: accountSlug, id: rateCardId } = params;
  const { token, approval: approvalId } = searchParams;

  // Verify user is authenticated
  const client = getSupabaseServerClient();
  const { data: { user } } = await client.auth.getUser();

  if (!user || (!token && !approvalId)) {
    redirect(`/home/${accountSlug}/rate-cards`);
  }

  // Verify the approval token
  const approval = await verifyApprovalToken({ token, approvalId }, rateCardId, user.id, user.email ?? '');

  if (!approval) {
    redirect(`/home/${accountSlug}/rate-cards`);
  }

  // Get the rate card details
  const rateCard = await getRateCardById(rateCardId, accountSlug);

  if (!rateCard) {
    redirect(`/home/${accountSlug}/rate-cards`);
  }

  // Someone who is not the named approver (an approver named by email only, or a manager who followed
  // a link from the account's list) gets a plain message, not a form that would only error. The row
  // was found by its id or token, and the rate card is one the user can read, so nothing is revealed
  // that the user could not already see.
  if (!approval.namedUser) {
    return (
      <>
        <TeamAccountLayoutPageHeader
          account={accountSlug}
          title={<Trans i18nKey={'Rate Card Approval'} />}
          description={<AppBreadcrumbs />}
        />

        <PageBody>
          <Card>
            <CardHeader>
              <CardTitle>This approval cannot be decided here</CardTitle>
              <CardDescription>
                {approval.emailMatches
                  ? 'This approval was sent to your email address, so it is decided from the link in that email. Please open the approval email and use its link.'
                  : 'Only the person this approval was sent to can decide it. If that is you, please open the approval email and use its link.'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Link href={`/home/${accountSlug}/rate-cards/${rateCardId}`}>
                <Button variant="outline">View the rate card</Button>
              </Link>
            </CardContent>
          </Card>
        </PageBody>
      </>
    );
  }

  // Get vendor information
  const { data: vendorRelationship } = await client
    .from('vendor_relationships')
    .select('*, vendor_account:vendor_account_id(name, email)')
    .eq('id', rateCard.rate_card.vendor_relationship_id!)
    .single();

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={accountSlug}
        title={<Trans i18nKey={'Rate Card Approval'} />}
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <RateCardApprovalForm
          rateCard={rateCard.rate_card}
          approval={approval}
          vendorInfo={vendorRelationship}
          accountSlug={accountSlug}
        />
      </PageBody>
    </>
  );
}

export default withI18n(RateCardApprovalPage);