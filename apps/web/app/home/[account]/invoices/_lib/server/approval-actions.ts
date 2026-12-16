'use server';

import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { Database } from '~/lib/database.types';
import appConfig from '~/config/app.config';
import { assertInvoiceAccess } from '~/lib/server/assert-access';

const CreateApprovalRequestSchema = z.object({
  invoiceId: z.string().uuid(),
  accountId: z.string().uuid(),
  approverEmails: z.array(z.string().email()),
  approvalType: z.enum(['discrepancy_resolution', 'invoice_approval', 'status_change']),
  approvalContext: z.record(z.any()),
  message: z.string().optional(),
});

export const createApprovalRequestAction = enhanceAction(
  async function createApprovalRequest(data, user) {
    // TRZ-314: the caller's own session reads the invoice in that account before the approval emails read it with the
    // service-role client.
    await assertInvoiceAccess(data.invoiceId, data.accountId);

    const client = getSupabaseServerClient();

    // Call the database function to create approval requests
    const { data: approvalRequests, error } = await client.rpc('create_approval_request', {
      p_invoice_id: data.invoiceId,
      p_account_id: data.accountId,
      p_approver_emails: data.approverEmails,
      p_approval_type: data.approvalType,
      p_approval_context: data.approvalContext,
      p_message: data.message || undefined,
    });

    if (error) {
      console.error('Error creating approval requests:', error);
      throw new Error('Failed to create approval requests');
    }

    // Send email notifications to external approvers
    const externalApprovers = approvalRequests?.filter(req => !req.is_team_member) || [];
    
    console.log('External approvers found:', externalApprovers.length);
    
    if (externalApprovers.length > 0) {
      // Queue email sending for external approvers
      await Promise.all(
        externalApprovers.map(async (approver) => {
          try {
            console.log('Sending approval email to:', approver.approver_email);
            await sendApprovalEmail(approver, data.invoiceId);
          } catch (error) {
            console.error('Failed to send email to:', approver.approver_email, error);
            // Don't fail the whole operation if email fails
          }
        })
      );
    }

    return { success: true, approvalRequests };
  },
  {
    auth: true,
    schema: CreateApprovalRequestSchema,
  }
);

const ProcessApprovalResponseSchema = z.object({
  approvalId: z.string().uuid(),
  approved: z.boolean(),
  responseNotes: z.string().optional(),
  magicToken: z.string().uuid().optional(),
});

export const processApprovalResponseAction = enhanceAction(
  async function processApprovalResponse(data, user) {
    const client = getSupabaseServerClient();

    const { data: result, error } = await client.rpc('process_approval_response', {
      p_approval_id: data.approvalId,
      p_approved: data.approved,
      p_response_notes: data.responseNotes || undefined,
      p_magic_token: data.magicToken || undefined,
    });

    if (error) {
      console.error('Error processing approval response:', error);
      throw new Error(error.message || 'Failed to process approval response');
    }

    return { success: true, result };
  },
  {
    auth: false, // Allow unauthenticated access for magic link users
    schema: ProcessApprovalResponseSchema,
  }
);

const CancelApprovalRequestSchema = z.object({
  approvalId: z.string().uuid(),
  accountId: z.string().uuid(),
});

export const cancelApprovalRequestAction = enhanceAction(
  async function cancelApprovalRequest(data, user) {
    const client = getSupabaseServerClient();

    try {
      // Use the database function to cancel the approval
      const { data: result, error } = await client.rpc('cancel_approval_request', {
        p_approval_id: data.approvalId,
        p_user_id: user.id
      });

      if (error) {
        console.error('Error cancelling approval request:', error);
        throw new Error(error.message || 'Failed to cancel approval request');
      }

      return { success: true };
    } catch (error) {
      console.error('Error in cancelApprovalRequestAction:', error);
      throw error;
    }
  },
  {
    auth: true,
    schema: CancelApprovalRequestSchema,
  }
);

// Helper function to send approval emails
async function sendApprovalEmail(
  approvalRequest: any,
  invoiceId: string
) {
  try {
    const { ApprovalEmailService } = await import('./approval-email.service');
    const { getSupabaseServerAdminClient } = await import('@kit/supabase/server-admin-client');
    
    const adminClient = getSupabaseServerAdminClient();
    const emailService = new ApprovalEmailService(adminClient);
    
    // Get additional invoice and requester details
    // First get the invoice
    const { data: invoice } = await adminClient
      .from('invoices')
      .select('invoice_number, total_amount, currency_id, account_id')
      .eq('id', invoiceId)
      .single();
      
    // Then get related data
    let currencyCode = 'USD';
    let accountName = 'Unknown';
    
    if (invoice) {
      // Get currency
      if (invoice.currency_id) {
        const { data: currency } = await adminClient
          .from('currencies')
          .select('currency_code')
          .eq('id', invoice.currency_id)
          .single();
        
        if (currency) {
          currencyCode = currency.currency_code;
        }
      }
      
      // Get account name
      const { data: account } = await adminClient
        .from('accounts')
        .select('name')
        .eq('id', invoice.account_id)
        .single();
        
      if (account) {
        accountName = account.name;
      }
    }
    
    const requesterResponse = await adminClient.auth.admin.getUserById(
      approvalRequest.requested_by
    );
    
    console.log('Invoice data:', invoice);
    console.log('Requester response:', requesterResponse);
    console.log('Requester ID:', approvalRequest.requested_by);
    
    if (requesterResponse.error || !requesterResponse.data.user) {
      console.error('Failed to fetch requester:', {
        requesterError: requesterResponse.error,
        hasUser: !!requesterResponse.data?.user
      });
      throw new Error('Failed to fetch requester details');
    }
    
    const requesterUser = requesterResponse.data.user;
    
    // Temporary production debug log
    if (process.env.NODE_ENV === 'production') {
      console.log('[Approval Email] App URL:', appConfig.url);
      console.log('[Approval Email] Magic link will use:', `${appConfig.url}/approve?token=...`);
    }
    
    await emailService.sendApprovalRequestEmail({
      approverEmail: approvalRequest.approver_email,
      approverName: approvalRequest.approver_name,
      invoiceNumber: invoice?.invoice_number || 'Unknown',
      invoiceAmount: invoice?.total_amount || 0,
      currency: currencyCode,
      approvalType: approvalRequest.approval_type,
      message: approvalRequest.message,
      magicLink: `${appConfig.url}/approve?token=${approvalRequest.magic_token}`,
      expiresAt: approvalRequest.token_expires_at,
      requesterName: requesterUser.user_metadata?.full_name || requesterUser.email || 'Unknown',
      requesterEmail: requesterUser.email || 'unknown@example.com',
      accountName: accountName,
    });
  } catch (error) {
    console.error('Failed to send approval email:', error);
    // Don't throw - we don't want to fail the whole operation if email fails
  }
}