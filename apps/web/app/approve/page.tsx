import { use } from 'react';
import { notFound } from 'next/navigation';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { ApprovalResponseForm } from './_components/approval-response-form';

interface ApprovalPageProps {
  searchParams: Promise<{
    token?: string;
  }>;
}

export default function ApprovalPage({ searchParams }: ApprovalPageProps) {
  const { token } = use(searchParams);

  if (!token) {
    notFound();
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900 p-4">
      <ApprovalResponseFormWrapper token={token} />
    </div>
  );
}

async function ApprovalResponseFormWrapper({ token }: { token: string }) {
  const adminClient = getSupabaseServerAdminClient();

  // Get approval request details using the magic token
  const { data: approvalRequest, error } = await adminClient
    .from('invoice_approval_requests')
    .select(`
      *,
      invoice:invoices(
        id,
        invoice_number,
        total_amount,
        currency_id
      )
    `)
    .eq('magic_token', token)
    .single();

  console.log('Approval request query result:', { data: approvalRequest, error });

  // Debug query removed — `debug_approval_request` RPC is not in generated types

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

  // Fetch currency information separately if invoice exists
  let approvalRequestWithCurrency = approvalRequest;
  if (approvalRequest.invoice && approvalRequest.invoice.currency_id) {
    const { data: currency } = await adminClient
      .from('currencies')
      .select('code, symbol')
      .eq('id', approvalRequest.invoice.currency_id)
      .single();
    
    // Create a new object with currency added to invoice
    const invoiceWithCurrency = {
      ...approvalRequest.invoice,
      currency: currency || { code: 'USD', symbol: '$' }
    };
    
    approvalRequestWithCurrency = {
      ...approvalRequest,
      invoice: invoiceWithCurrency as any
    };
  }

  // Check if the token has expired
  if (approvalRequest.token_expires_at && new Date(approvalRequest.token_expires_at) < new Date()) {
    return (
      <div className="max-w-md w-full bg-white dark:bg-gray-800 rounded-lg shadow-lg p-8 text-center">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-4">
          Approval Link Expired
        </h1>
        <p className="text-gray-600 dark:text-gray-400">
          This approval link has expired. Please contact the requester for a new link.
        </p>
      </div>
    );
  }

  // Check if already responded
  if (approvalRequest.status !== 'pending') {
    return (
      <div className="max-w-md w-full bg-white dark:bg-gray-800 rounded-lg shadow-lg p-8 text-center">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-4">
          Already Responded
        </h1>
        <p className="text-gray-600 dark:text-gray-400">
          You have already responded to this approval request.
        </p>
        <p className="mt-4 font-medium">
          Status: <span className="capitalize">{approvalRequest.status}</span>
        </p>
      </div>
    );
  }

  return <ApprovalResponseForm approvalRequest={approvalRequestWithCurrency as any} />;
}