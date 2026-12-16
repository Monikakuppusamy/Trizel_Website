'use server';

import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getLogger } from '@kit/shared/logger';
import { revalidatePath } from 'next/cache';

const ResolveDisputeSchema = z.object({
  invoiceId: z.string().uuid(),
  accountId: z.string().uuid(),
  resolutionNotes: z.string().min(1, 'Resolution notes are required').max(2000),
});

/**
 * Resolves a disputed invoice by bulk-resolving all unresolved discrepancies,
 * closing all open tasks, and transitioning the invoice to 'validated' status.
 *
 * This handles the "dispute resolved externally" flow in a single operation.
 */
export const resolveDisputeAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const logger = await getLogger();

    const ctx = {
      name: 'resolve_dispute',
      invoiceId: data.invoiceId,
      accountId: data.accountId,
      userId: user.id,
    };

    logger.info(ctx, 'Starting dispute resolution...');

    try {
      // Verify user has permission to process invoices on this account
      const { data: hasPermission } = await client.rpc('has_permission', {
        user_id: user.id,
        account_id: data.accountId,
        permission_name: 'invoices.process',
      });

      if (!hasPermission) {
        throw new Error('Unauthorized: insufficient permissions to resolve disputes');
      }

      // 1. Get unresolved discrepancies
      const { data: invoice, error: invoiceError } = await client
        .from('invoices')
        .select(`
          id,
          status,
          invoice_number,
          invoice_line_items(
            id,
            description,
            total_amount,
            line_item_validations(
              id,
              validation_status,
              invoiced_rate,
              invoiced_amount,
              expected_rate,
              expected_amount,
              validation_result_id
            ),
            discrepancy_resolutions(
              id,
              status
            )
          )
        `)
        .eq('id', data.invoiceId)
        .eq('account_id', data.accountId)
        .single();

      if (invoiceError || !invoice) {
        throw new Error('Invoice not found');
      }

      if (invoice.status !== 'disputed') {
        throw new Error('Invoice is not in disputed status');
      }

      // Find unresolved discrepancy line items
      const unresolvedItems = (invoice.invoice_line_items || []).filter((item: any) => {
        const validation = item.line_item_validations?.[0];
        if (!validation) return false;

        const hasDiscrepancy =
          validation.validation_status === 'discrepancy' ||
          validation.validation_status === 'unmatched';

        const hasApprovedResolution = item.discrepancy_resolutions?.some(
          (res: any) => res.status === 'approved'
        );

        return hasDiscrepancy && !hasApprovedResolution;
      });

      // 2. Bulk-resolve all unresolved discrepancies
      let discrepanciesResolved = 0;
      for (const item of unresolvedItems) {
        const validation = (item as any).line_item_validations?.[0];
        if (!validation) continue;

        // Insert discrepancy resolution
        const { error: resError } = await client
          .from('discrepancy_resolutions')
          .insert({
            invoice_id: data.invoiceId,
            line_item_id: item.id,
            resolution_type: 'accept_invoiced',
            resolution_notes: `Dispute resolved externally: ${data.resolutionNotes}`,
            impact_amount: 0,
            status: 'approved',
            created_by: user.id,
          });

        if (resError) {
          logger.error({ ...ctx, lineItemId: item.id, error: resError }, 'Failed to resolve discrepancy');
          continue;
        }

        // Update the line item validation status to resolved
        const { error: valUpdateError } = await client
          .from('line_item_validations')
          .update({
            validation_status: 'resolved',
            resolution_type: 'accept_invoiced',
            resolution_reason: `Dispute resolved externally: ${data.resolutionNotes}`,
            resolved_at: new Date().toISOString(),
            resolved_by: user.id,
          })
          .eq('id', validation.id);

        if (valUpdateError) {
          logger.error({ ...ctx, lineItemId: item.id, error: valUpdateError }, 'Failed to update line item validation');
        }

        discrepanciesResolved++;
      }

      // 3. Auto-close all open tasks
      const { data: openTasks, error: tasksError } = await client
        .from('invoice_comments')
        .select('id')
        .eq('invoice_id', data.invoiceId)
        .eq('is_action_item', true)
        .in('task_status', ['open', 'in_progress']);

      let tasksClosed = 0;
      if (!tasksError && openTasks) {
        for (const task of openTasks) {
          const { error: taskError } = await client
            .from('invoice_comments')
            .update({
              task_status: 'cancelled',
              updated_by: user.id,
              updated_at: new Date().toISOString(),
            })
            .eq('id', task.id);

          if (!taskError) {
            tasksClosed++;
          }
        }
      }

      // 4. Update invoice status to validated (bypassing checkInvoiceStatus since we just resolved everything)
      const { error: statusError } = await client
        .from('invoices')
        .update({
          status: 'validated',
          processing_notes: `Dispute resolved: ${data.resolutionNotes}`,
          updated_by: user.id,
          last_modified: new Date().toISOString(),
        })
        .eq('id', data.invoiceId)
        .eq('account_id', data.accountId);

      if (statusError) {
        throw new Error('Failed to update invoice status');
      }

      // 5. Add audit trail entry
      await client.from('invoice_audit_trail').insert({
        invoice_id: data.invoiceId,
        table_name: 'invoices',
        record_id: data.invoiceId,
        action: 'Dispute Resolved',
        changed_data: {
          type: 'bulk_dispute_resolution',
          previous_status: 'disputed',
          new_status: 'validated',
          discrepancies_resolved: discrepanciesResolved,
          tasks_closed: tasksClosed,
          resolution_notes: data.resolutionNotes,
        },
        user_id: user.id,
        timestamp: new Date().toISOString(),
      });

      // 6. Add system comment
      await client.from('invoice_comments').insert({
        invoice_id: data.invoiceId,
        comment_type: 'system',
        content: `Dispute resolved. ${discrepanciesResolved} discrepancy(ies) accepted as invoiced, ${tasksClosed} task(s) closed. Reason: ${data.resolutionNotes}`,
        is_pinned: true,
        is_action_item: false,
        created_by: user.id,
      });

      logger.info(
        { ...ctx, discrepanciesResolved, tasksClosed },
        'Dispute resolved successfully'
      );

      revalidatePath(`/home/[account]/invoices/${data.invoiceId}`);
      revalidatePath(`/home/[account]/invoices`);

      return {
        success: true,
        data: {
          discrepanciesResolved,
          tasksClosed,
        },
      };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Failed to resolve dispute');
      throw error;
    }
  },
  {
    auth: true,
    schema: ResolveDisputeSchema,
  }
);
