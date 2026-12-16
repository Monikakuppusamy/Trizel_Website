'use server';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { revalidatePath } from 'next/cache';
import { getLogger } from '@kit/shared/logger';

import { assertMayChangeInvoiceStatus } from './invoice-decision-permission';

export async function updateInvoiceStatus(
  invoiceId: string,
  accountId: string,
  status: 'received' | 'processing' | 'validated' | 'disputed' | 'approved' | 'paid',
  notes?: string,
  options?: {
    overrideTaskBlock?: boolean;
    overrideReason?: string;
  }
) {
  const client = getSupabaseServerClient();
  const logger = await getLogger();
  const user = await client.auth.getUser();
  
  const ctx = {
    invoiceId,
    accountId,
    status,
    userId: user.data.user?.id,
  };
  
  logger.info(ctx, `Updating invoice status to ${status}...`);

  try {
    // Get current invoice data first: who may make this change depends on where the invoice is now.
    const { data: invoice, error: fetchError } = await client
      .from('invoices')
      .select('status')
      .eq('id', invoiceId)
      .eq('account_id', accountId)
      .single();

    if (fetchError || !invoice) {
      throw new Error('Invoice not found');
    }

    const previousStatus = invoice.status;

    // Approving, disputing, marking paid, or undoing one of those needs invoices.approve (or invoices.admin, or the
    // owner); reopening a dispute also allows invoices.process. Checked before anything is written, the override's
    // audit row included. The database refuses the same changes (guard_invoice_decision).
    await assertMayChangeInvoiceStatus(client, {
      accountId,
      userId: user.data.user?.id,
      from: previousStatus,
      to: status,
    });

    // Import and run status check for validation
    if (status === 'validated' || status === 'approved') {
      const { checkInvoiceStatus } = await import('./check-invoice-status');
      const statusCheck = await checkInvoiceStatus(invoiceId);

      if (status === 'validated' && !statusCheck.canValidate) {
        const reason = statusCheck.reasons.join(', ');
        logger.error(ctx, `Cannot validate invoice: ${reason}`);
        throw new Error(`Cannot validate invoice: ${reason}`);
      }

      if (status === 'approved' && !statusCheck.canApprove) {
        // Check if override is being used for task blocking
        const isTaskBlockOnly = statusCheck.openTaskCount > 0 &&
                                statusCheck.unresolvedDiscrepancies === 0 &&
                                statusCheck.canOverrideTaskBlock;

        if (isTaskBlockOnly && options?.overrideTaskBlock && options?.overrideReason) {
          // User is overriding task block with proper authorization and reason
          logger.info(ctx, `Admin override: approving with ${statusCheck.openTaskCount} open tasks. Reason: ${options.overrideReason}`);

          // Add audit trail entry for the override
          await client.from('invoice_audit_trail').insert({
            invoice_id: invoiceId,
            table_name: 'invoices',
            record_id: invoiceId,
            action: 'APPROVAL_OVERRIDE',
            changed_data: {
              type: 'approval_with_open_tasks',
              open_task_count: statusCheck.openTaskCount,
              override_reason: options.overrideReason,
              overridden_by: user.data.user?.id,
            },
            user_id: user.data.user?.id || null,
            timestamp: new Date().toISOString(),
          });

          // Add system comment documenting the override
          if (user.data.user?.id) {
            await client.from('invoice_comments').insert({
              invoice_id: invoiceId,
              comment_type: 'system',
              content: `Invoice approved with ${statusCheck.openTaskCount} open task(s) via admin override. Reason: ${options.overrideReason}`,
              is_pinned: false,
              is_action_item: false,
              created_by: user.data.user.id,
            });
          }
        } else {
          logger.error(ctx, 'Cannot approve invoice: Not validated or has unresolved discrepancies/tasks');
          throw new Error(`Cannot approve invoice: ${statusCheck.reasons.join(', ')}`);
        }
      }
    }
    const { data, error } = await client
      .from('invoices')
      .update({
        status,
        processing_notes: notes,
        updated_by: user.data.user?.id,
        last_modified: new Date().toISOString()
      })
      .eq('id', invoiceId)
      .eq('account_id', accountId)
      .select()
      .single();

    if (error) {
      console.error('Error updating invoice status:', error);
      throw new Error('Failed to update invoice status');
    }

    // Add detailed audit trail entry
    await client.from('invoice_audit_trail').insert({
      invoice_id: invoiceId,
      table_name: 'invoices',
      record_id: invoiceId,
      action: 'Status Updated',
      changed_data: { 
        previous_status: previousStatus,
        new_status: status, 
        notes 
      },
      user_id: user.data.user?.id || null,
      timestamp: new Date().toISOString()
    });

    // Status-specific messages
    const statusMessages: Record<string, string> = {
      received: 'Invoice received and ready for validation',
      processing: 'Invoice validation in progress. Discrepancies are being reviewed',
      validated: 'Invoice validation completed successfully',
      disputed: 'Invoice disputed and requires further review',
      approved: 'Invoice approved for payment',
      paid: 'Invoice has been paid'
    };

    // Add system comment with enhanced message
    if (user.data.user?.id) {
      await client.from('invoice_comments').insert({
        invoice_id: invoiceId,
        comment_type: 'system',
        content: `Invoice status updated from ${previousStatus?.replace('_', ' ') || 'unknown'} to ${status.replace('_', ' ')}. ${statusMessages[status] || ''}${notes ? ` Note: ${notes}` : ''}`,
        is_pinned: false,
        is_action_item: false,
        created_by: user.data.user.id,
      });
    }

    logger.info(ctx, 'Invoice status updated successfully');

    revalidatePath(`/home/${accountId}/invoices/${invoiceId}`);
    revalidatePath(`/home/${accountId}/invoices`);
    
    return data;
  } catch (error) {
    logger.error({ ...ctx, error }, 'Failed to update invoice status');
    throw error;
  }
}

/**
 * Auto-update invoice status based on validation results
 * Called after validation is complete
 */
export async function autoUpdateInvoiceStatus(invoiceId: string, accountId: string) {
  const client = getSupabaseServerClient();
  const logger = await getLogger();
  
  const ctx = { invoiceId, accountId };
  
  logger.info(ctx, 'Auto-updating invoice status based on validation...');
  
  try {
    // Get invoice with validation results
    const { data: invoice, error } = await client
      .from('invoices')
      .select(`
        *,
        validation_results:invoice_validation_results(
          total_discrepancies,
          total_savings_amount,
          validation_status
        )
      `)
      .eq('id', invoiceId)
      .order('validation_results.created_at', { ascending: false })
      .limit(1)
      .single();
      
    if (error || !invoice) {
      throw new Error('Invoice not found');
    }
    
    const validationResults = invoice.validation_results as Array<{
      total_discrepancies: number | null;
      total_savings_amount: number | null;
      validation_status: string;
    }> | null;
    const validation = validationResults?.[0];
    
    if (!validation) {
      logger.warn(ctx, 'No validation results found');
      return;
    }
    
    // Determine new status based on validation results
    let newStatus: string | null = null;
    let statusReason = '';
    
    // Plan 50-18: trigger on 'extracted' (AI complete) not 'received' (pre-extraction).
    // The cron at app/api/cron/validate-invoices/route.ts is the PRIMARY promotion path;
    // this function is the client-triggered fallback for sync re-validation flows.
    if (invoice.status === 'extracted') {
      const discrepancyCount = validation.total_discrepancies ?? 0;
      if (discrepancyCount === 0) {
        newStatus = 'validated';
        statusReason = 'No discrepancies found during automatic validation';
      } else if (discrepancyCount > 0) {
        // Plan 50-18: 'processing' now strictly means "AI extraction in flight".
        // Promote to 'discrepancy_found' (never back to 'processing').
        newStatus = 'discrepancy_found';
        statusReason = `${discrepancyCount} discrepancies found requiring review`;
      }
    }
    
    if (newStatus && newStatus !== invoice.status) {
      // Update status
      await updateInvoiceStatus(invoiceId, accountId, newStatus as any, statusReason);
      
      logger.info({ ...ctx, newStatus }, 'Invoice status auto-updated');
    }
  } catch (error) {
    logger.error({ ...ctx, error }, 'Failed to auto-update invoice status');
  }
}