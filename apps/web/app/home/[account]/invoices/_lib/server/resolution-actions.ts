'use server';

import { z } from 'zod';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getLogger } from '@kit/shared/logger';

import { InvoiceEmailService } from './email.service';

// Schema for resolving a single line item discrepancy
const ResolveLineItemSchema = z.object({
  validationId: z.string().uuid(),
  lineItemId: z.string().uuid(),
  resolution: z.object({
    type: z.enum(['accept_billed', 'use_expected', 'adjust_rate', 'dispute']),
    new_rate: z.number().optional(),
    reason: z.string().min(1),
    notes: z.string().optional(),
  }),
});

// Schema for inviting approvers
const InviteApproversSchema = z.object({
  invoiceId: z.string().uuid(),
  accountId: z.string().uuid(),
  approverEmails: z.array(z.string().email()).min(1),
  message: z.string().optional(),
});

// Schema for completing resolution
const CompleteResolutionSchema = z.object({
  invoiceId: z.string().uuid(),
  accountId: z.string().uuid(),
  resolutions: z.array(z.object({
    itemId: z.string().uuid(),
    resolution: z.object({
      type: z.enum(['accept_billed', 'use_expected', 'adjust_rate', 'dispute']),
      new_rate: z.number().optional(),
      reason: z.string(),
      notes: z.string().optional(),
    }),
  })),
});

/**
 * @name resolveLineItemAction
 * @description Resolve a single line item discrepancy
 */
export const resolveLineItemAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const logger = await getLogger();
    
    const ctx = {
      validationId: data.validationId,
      lineItemId: data.lineItemId,
      userId: user.id,
    };
    
    logger.info(ctx, 'Resolving line item discrepancy...');
    
    try {
      // Get the line item validation
      const { data: validation, error: fetchError } = await client
        .from('line_item_validations')
        .select('*, validation_result:invoice_validation_results!inner(*)')
        .eq('id', data.validationId)
        .eq('line_item_id', data.lineItemId)
        .single();
        
      if (fetchError || !validation) {
        throw new Error('Validation not found');
      }
      
      // Calculate resolved amount based on resolution type
      let resolvedRate = validation.invoiced_rate;
      let resolvedAmount = validation.invoiced_amount;
      
      switch (data.resolution.type) {
        case 'use_expected':
          resolvedRate = validation.expected_rate;
          resolvedAmount = validation.expected_amount;
          break;
        case 'adjust_rate':
          if (data.resolution.new_rate) {
            resolvedRate = data.resolution.new_rate;
            // Recalculate amount based on quantity
            const { data: lineItem } = await client
              .from('invoice_line_items')
              .select('quantity')
              .eq('id', data.lineItemId)
              .single();
              
            resolvedAmount = (lineItem?.quantity || 1) * data.resolution.new_rate;
          }
          break;
      }
      
      // Update the line item validation with resolution
      const { error: updateError } = await client
        .from('line_item_validations')
        .update({
          resolution_type: data.resolution.type,
          resolution_reason: data.resolution.reason,
          resolution_notes: data.resolution.notes,
          resolved_rate: resolvedRate,
          resolved_amount: resolvedAmount,
          resolved_at: new Date().toISOString(),
          resolved_by: user.id,
          validation_status: data.resolution.type === 'dispute' ? 'disputed' : 'resolved',
        })
        .eq('id', data.validationId);
        
      if (updateError) {
        throw updateError;
      }
      
      // Get line item details for the comment
      const { data: lineItem } = await client
        .from('invoice_line_items')
        .select('description, charge_code:charge_codes(charge_code, charge_name)')
        .eq('id', data.lineItemId)
        .single();
      
      // Add comment for this specific resolution
      const resolutionTypeText = data.resolution.type.replace(/_/g, ' ');
      const amountDiff = (validation.invoiced_amount ?? 0) - (resolvedAmount ?? 0);
      
      await client.from('invoice_comments').insert({
        invoice_id: validation.validation_result.invoice_id,
        line_item_id: data.lineItemId,
        comment_type: 'discrepancy',
        content: `Discrepancy resolved for ${lineItem?.description || 'line item'}: ${resolutionTypeText}. Reason: ${data.resolution.reason}. ${amountDiff !== 0 ? `Amount adjusted by $${Math.abs(amountDiff).toFixed(2)}.` : ''}${data.resolution.notes ? ` Note: ${data.resolution.notes}` : ''}`,
        is_pinned: false,
        created_by: user.id,
        created_at: new Date().toISOString()
      });
      
      // Log the resolution in audit trail
      await client.from('validation_audit_log').insert({
        invoice_id: validation.validation_result.invoice_id,
        action: 'line_item_resolved',
        action_data: {
          line_item_id: data.lineItemId,
          line_item_description: lineItem?.description,
          resolution_type: data.resolution.type,
          resolution_reason: data.resolution.reason,
          resolution_notes: data.resolution.notes,
          original_amount: validation.invoiced_amount,
          resolved_amount: resolvedAmount,
          amount_difference: (validation.invoiced_amount ?? 0) - (resolvedAmount ?? 0),
        },
        performed_by: user.id,
      });
      
      // Also add to invoice audit trail for visibility
      await client.from('invoice_audit_trail').insert({
        invoice_id: validation.validation_result.invoice_id,
        table_name: 'line_item_validations',
        record_id: data.validationId,
        action: `Discrepancy Resolved: ${resolutionTypeText}`,
        changed_data: {
          line_item: lineItem?.description || 'Unknown',
          charge_code: lineItem?.charge_code?.charge_code || 'N/A',
          resolution_type: data.resolution.type,
          resolution_reason: data.resolution.reason,
          resolution_notes: data.resolution.notes,
          original_rate: validation.invoiced_rate,
          resolved_rate: resolvedRate,
          original_amount: validation.invoiced_amount,
          resolved_amount: resolvedAmount,
          savings: (validation.invoiced_amount ?? 0) - (resolvedAmount ?? 0),
        },
        user_id: user.id,
        timestamp: new Date().toISOString()
      });
      
      logger.info({ ...ctx, resolutionType: data.resolution.type }, 'Line item resolved');
      
      return {
        success: true,
        data: {
          resolvedRate,
          resolvedAmount,
        },
      };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Failed to resolve line item');
      return {
        success: false,
        error: 'Failed to resolve discrepancy',
      };
    }
  },
  {
    schema: ResolveLineItemSchema,
    auth: true,
  },
);

/**
 * @name inviteApproversAction
 * @description Invite approvers to review and approve resolutions
 */
export const inviteApproversAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const logger = await getLogger();
    
    const ctx = {
      invoiceId: data.invoiceId,
      accountId: data.accountId,
      userId: user.id,
      approverCount: data.approverEmails.length,
    };
    
    logger.info(ctx, 'Inviting approvers for resolution...');
    
    try {
      // Check if user has permission to invite approvers
      const { data: hasPermission } = await client.rpc('has_permission', {
        user_id: user.id,
        account_id: data.accountId,
        permission_name: 'invoices.admin' as any,
      });
      
      if (!hasPermission) {
        throw new Error('Insufficient permissions');
      }
      
      // Create approval requests for each approver
      const approvalRequests = data.approverEmails.map(email => ({
        invoice_id: data.invoiceId,
        account_id: data.accountId,
        approver_email: email,
        requested_by: user.id,
        approval_status: 'pending',
        message: data.message,
        created_at: new Date().toISOString(),
      }));
      
      const { error: insertError } = await client
        .from('invoice_approval_requests')
        .insert(approvalRequests as any);
        
      if (insertError) {
        // Table might not exist yet, so we'll just log
        logger.warn({ ...ctx, error: insertError }, 'Could not create approval requests');
      }
      
      // Log in audit trail
      await client.from('validation_audit_log').insert({
        invoice_id: data.invoiceId,
        action: 'approvers_invited',
        action_data: {
          approver_emails: data.approverEmails,
          message: data.message,
        },
        performed_by: user.id,
      });
      
      // Send email notifications to approvers
      try {
        const emailService = new InvoiceEmailService(client);
        
        // Get invoice details
        const { data: invoice } = await client
          .from('invoices')
          .select(`
            invoice_number,
            account:accounts!inner(name, slug)
          `)
          .eq('id', data.invoiceId)
          .single();
          
        // Get validation result for discrepancy count
        const { data: validation } = await client
          .from('invoice_validation_results')
          .select('total_discrepancies')
          .eq('invoice_id', data.invoiceId)
          .order('created_at', { ascending: false })
          .limit(1)
          .single();
        
        // Get user details
        const { data: userData } = await client
          .from('accounts')
          .select('name, email')
          .eq('id', user.id)
          .single();
        
        if (invoice && userData) {
          const invoiceAccount = (invoice as any).account as { slug: string; name: string } | null;
          const resolutionLink = `${process.env.NEXT_PUBLIC_SITE_URL}/home/${invoiceAccount?.slug}/invoices/${data.invoiceId}`;

          // Send email to each approver
          const emailPromises = data.approverEmails.map(email =>
            emailService.sendResolutionInvitation({
              inviterName: userData.name || userData.email?.split('@')[0] || '',
              inviterEmail: userData.email || '',
              approverEmail: email,
              approverName: email.split('@')[0] || email, // Default to email prefix
              invoiceNumber: invoice.invoice_number || '',
              discrepancyCount: validation?.total_discrepancies || 0,
              resolutionLink,
              accountName: invoiceAccount?.name || '',
            })
          );
          
          await Promise.all(emailPromises);
          logger.info(ctx, 'Email notifications sent to approvers');
        }
      } catch (emailError) {
        logger.error({ ...ctx, error: emailError }, 'Failed to send email notifications');
        // Don't fail the action if email sending fails
      }
      
      logger.info(ctx, 'Approvers invited successfully');
      
      return {
        success: true,
        message: `Invited ${data.approverEmails.length} approvers`,
      };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Failed to invite approvers');
      return {
        success: false,
        error: 'Failed to invite approvers',
      };
    }
  },
  {
    schema: InviteApproversSchema,
    auth: true,
  },
);

/**
 * @name completeResolutionAction
 * @description Complete resolution for all discrepancies in an invoice
 */
export const completeResolutionAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const logger = await getLogger();
    
    const ctx = {
      invoiceId: data.invoiceId,
      accountId: data.accountId,
      userId: user.id,
      resolutionCount: data.resolutions.length,
    };
    
    logger.info(ctx, 'Completing invoice resolution...');
    
    try {
      // Get the validation result
      const { data: validationResult, error: fetchError } = await client
        .from('invoice_validation_results')
        .select('*')
        .eq('invoice_id', data.invoiceId)
        .order('created_at', { ascending: false })
        .limit(1)
        .single();
        
      if (fetchError || !validationResult) {
        throw new Error('Validation result not found');
      }
      
      // Process each resolution
      let totalImpactAmount = 0;
      
      for (const { itemId, resolution } of data.resolutions) {
        // First, find the validation ID for this line item
        const { data: lineValidation } = await client
          .from('line_item_validations')
          .select('id, invoiced_amount, expected_amount')
          .eq('validation_result_id', validationResult.id)
          .eq('line_item_id', itemId)
          .single();
          
        if (lineValidation) {
          // Calculate impact amount based on resolution type
          let impactAmount = 0;
          let resolvedRate = null;
          
          if (resolution.type === 'use_expected' && lineValidation.expected_amount) {
            impactAmount = (lineValidation.invoiced_amount || 0) - lineValidation.expected_amount;
          } else if (resolution.type === 'adjust_rate' && resolution.new_rate) {
            // Get quantity to calculate impact
            const { data: lineItem } = await client
              .from('invoice_line_items')
              .select('quantity')
              .eq('id', itemId)
              .single();
              
            const newAmount = (lineItem?.quantity || 1) * resolution.new_rate;
            impactAmount = (lineValidation.invoiced_amount || 0) - newAmount;
            resolvedRate = resolution.new_rate;
          }
          
          totalImpactAmount += impactAmount;
          
          // Save to discrepancy_resolutions table
          const { error: resolutionError } = await client
            .from('discrepancy_resolutions')
            .insert({
              invoice_id: data.invoiceId,
              line_item_id: itemId,
              resolution_type: resolution.type,
              resolved_rate: resolvedRate,
              resolution_notes: resolution.reason + (resolution.notes ? ` - ${resolution.notes}` : ''),
              impact_amount: impactAmount,
              status: 'approved',
              created_by: user.id,
              created_at: new Date().toISOString(),
            });
            
          if (resolutionError) {
            logger.error({ ...ctx, error: resolutionError }, 'Failed to save discrepancy resolution');
          }
          
          // Also update the line item validation
          await resolveLineItemAction({
            validationId: lineValidation.id,
            lineItemId: itemId,
            resolution,
          });
        } else {
          logger.warn({ ...ctx, lineItemId: itemId }, 'No validation found for line item');
        }
      }
      
      // Update validation result status
      const { error: updateError } = await client
        .from('invoice_validation_results')
        .update({
          validation_status: 'resolved',
          resolution_completed_at: new Date().toISOString(),
          resolved_by: user.id,
        })
        .eq('id', validationResult.id);
        
      if (updateError) {
        throw updateError;
      }
      
      // Update invoice status
      await client
        .from('invoices')
        .update({
          status: 'validated',
          updated_by: user.id,
        })
        .eq('id', data.invoiceId);
      
      // Add comprehensive audit trail entry
      await client.from('invoice_audit_trail').insert({
        invoice_id: data.invoiceId,
        table_name: 'invoice_validation_results',
        record_id: validationResult.id,
        action: 'Discrepancy Resolution Completed',
        changed_data: {
          resolution_count: data.resolutions.length,
          resolution_summary: data.resolutions.map(r => ({
            type: r.resolution.type,
            reason: r.resolution.reason,
            notes: r.resolution.notes
          })),
          total_discrepancies_resolved: validationResult.total_discrepancies,
          total_savings_realized: validationResult.total_savings_amount
        },
        user_id: user.id,
        timestamp: new Date().toISOString()
      });
      
      // Add detailed comment about resolution
      const resolutionDetails = data.resolutions.map((r, index) => {
        return `${index + 1}. ${r.resolution.type.replace(/_/g, ' ').toUpperCase()}: ${r.resolution.reason}${r.resolution.notes ? ` (${r.resolution.notes})` : ''}`;
      }).join('\n');
      
      await client.from('invoice_comments').insert({
        invoice_id: data.invoiceId,
        comment_type: 'system',
        content: `All ${data.resolutions.length} discrepancies have been resolved. Total savings: $${validationResult.total_savings_amount || 0}\n\nResolution Details:\n${resolutionDetails}`,
        is_pinned: true,
        created_by: user.id,
        created_at: new Date().toISOString()
      });
      
      // Log completion in validation audit log
      await client.from('validation_audit_log').insert({
        invoice_id: data.invoiceId,
        action: 'resolution_completed',
        action_data: {
          resolution_count: data.resolutions.length,
          validation_result_id: validationResult.id,
        },
        performed_by: user.id,
      });
      
      logger.info(ctx, 'Invoice resolution completed');
      
      return {
        success: true,
        message: 'All discrepancies resolved successfully',
      };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Failed to complete resolution');
      return {
        success: false,
        error: 'Failed to complete resolution',
      };
    }
  },
  {
    schema: CompleteResolutionSchema,
    auth: true,
  },
);