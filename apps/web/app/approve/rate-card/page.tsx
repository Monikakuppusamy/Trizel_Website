import { use } from 'react';
import { notFound } from 'next/navigation';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { RateCardApprovalForm } from './_components/rate-card-approval-form';

interface RateCardApprovalPageProps {
  searchParams: Promise<{
    token?: string;
  }>;
}

export default function RateCardApprovalPage({ searchParams }: RateCardApprovalPageProps) {
  const { token } = use(searchParams);

  if (!token) {
    notFound();
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900 p-4">
      <RateCardApprovalFormWrapper token={token} />
    </div>
  );
}

async function RateCardApprovalFormWrapper({ token }: { token: string }) {
  const adminClient = getSupabaseServerAdminClient();

  // Get approval request details using the approval token
  const { data: approvalRequest, error } = await adminClient
    .from('rate_card_approvals')
    .select(`
      id,
      approval_token,
      approval_status,
      approver_name,
      approval_role,
      approval_sequence,
      is_final_approver,
      rate_card:rate_cards(
        id,
        rate_card_name,
        effective_from,
        effective_to,
        base_currency,
        vendor_name,
        vendor_relationship:vendor_relationships(
          vendor_name,
          vendor_code,
          shipper_account:accounts!vendor_relationships_shipper_account_id_fkey(
            name
          )
        ),
        vendor_account:accounts!rate_cards_vendor_account_id_fkey(
          name,
          account_type
        )
      )
    `)
    .eq('approval_token', token)
    .single();

  // Never log the row: it carries the approval token.
  console.log('Rate card approval request query result:', {
    found: !!approvalRequest,
    error,
    hasVendorRelationship: !!approvalRequest?.rate_card?.vendor_relationship,
    hasVendorAccount: !!approvalRequest?.rate_card?.vendor_account,
  });

  if (error || !approvalRequest) {
    return (
      <div className="max-w-md w-full bg-white dark:bg-gray-800 rounded-lg shadow-lg p-8 text-center">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-4">
          Invalid Approval Link
        </h1>
        <p className="text-gray-600 dark:text-gray-400">
          This approval link is invalid or has already been used.
        </p>
      </div>
    );
  }

  // Check if already responded - show appropriate message based on status
  if (approvalRequest.approval_status !== 'pending') {
    const isApproved = approvalRequest.approval_status === 'approved';
    const isRejected = approvalRequest.approval_status === 'rejected';

    return (
      <div className="max-w-md w-full bg-white dark:bg-gray-800 rounded-lg shadow-lg p-8 text-center">
        {isApproved ? (
          <>
            <div className="mx-auto w-16 h-16 bg-green-100 dark:bg-green-900/30 rounded-full flex items-center justify-center mb-4">
              <svg className="w-8 h-8 text-green-600 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-4">
              Rate Card Approved
            </h1>
            <p className="text-gray-600 dark:text-gray-400">
              Thank you! This rate card has been approved successfully.
            </p>
          </>
        ) : isRejected ? (
          <>
            <div className="mx-auto w-16 h-16 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center mb-4">
              <svg className="w-8 h-8 text-red-600 dark:text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-4">
              Rate Card Rejected
            </h1>
            <p className="text-gray-600 dark:text-gray-400">
              This rate card has been rejected. The vendor will be notified.
            </p>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-4">
              Already Processed
            </h1>
            <p className="text-gray-600 dark:text-gray-400">
              This approval request has already been processed.
            </p>
            <p className="mt-4 font-medium">
              Status: <span className="capitalize">{approvalRequest.approval_status}</span>
            </p>
          </>
        )}
        {approvalRequest.rate_card && (
          <div className="mt-6 pt-6 border-t border-gray-200 dark:border-gray-700">
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Rate Card: <span className="font-medium text-gray-700 dark:text-gray-300">{approvalRequest.rate_card.rate_card_name}</span>
            </p>
          </div>
        )}
      </div>
    );
  }

  return <RateCardApprovalForm approvalRequest={approvalRequest as any} />;
}