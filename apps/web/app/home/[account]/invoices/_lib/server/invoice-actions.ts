'use server';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { type QueryResult, queryFailed, queryOk } from '~/lib/query-result';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import type {
  InvoiceComment,
  DiscrepancyResolution
} from '../types';
import {
  type InvoiceListPaging,
  InvoiceListPagingSchema,
} from '../invoice-list-paging';
import { getInvoiceDashboardData, type InvoiceDashboardData } from './invoice-queries';
import { assertMayChangeInvoiceStatus } from './invoice-decision-permission';

/**
 * AT-CRIT-014.
 *
 * On any query error this used to return two invented comments, one of them
 * asserting "Rate discrepancy found on Ocean Freight charge. Expected
 * $2,450.00 but invoiced $2,650.00." That is a fabricated finding about a real
 * invoice, printed under a real invoice number. A read failure now returns a
 * failure; the panel says so.
 */
export async function getInvoiceComments(
  invoiceId: string,
  accountId: string,
): Promise<QueryResult<InvoiceComment[]>> {
  const client = getSupabaseServerClient();

  const { data, error } = await client
    .from('invoice_comments')
    .select(`
      *,
      user:created_by (
        email,
        raw_user_meta_data
      )
    `)
    .eq('invoice_id', invoiceId)
    .order('created_at', { ascending: false });

  if (error) {
    return queryFailed('comments for this invoice', error);
  }

  return queryOk((data ?? []) as unknown as InvoiceComment[]);
}

// Add a comment to an invoice
export async function addInvoiceComment(
  invoiceId: string,
  accountId: string,
  content: string,
  commentType: 'general' | 'discrepancy' | 'approval' | 'system' = 'general',
  lineItemId?: string
) {
  const client = getSupabaseServerClient();

  const { data, error } = await client
    .from('invoice_comments')
    .insert({
      invoice_id: invoiceId,
      line_item_id: lineItemId,
      comment_type: commentType,
      content,
      is_pinned: false,
      created_by: (await client.auth.getUser()).data.user?.id ?? ''
    } as any)
    .select(`
      *,
      user:created_by(email, raw_user_meta_data)
    `)
    .single();

  if (error) {
    console.error('Error adding comment:', error);
    return { success: false, error: error.message };
  }

  revalidatePath(`/home/${accountId}/invoices/${invoiceId}`);
  return { success: true, data };
}

// Update a comment
export async function updateInvoiceComment(
  commentId: string,
  accountId: string,
  invoiceId: string,
  content: string,
  isPinned?: boolean
) {
  const client = getSupabaseServerClient();

  const updateData: any = {
    content,
    updated_at: new Date().toISOString(),
    updated_by: (await client.auth.getUser()).data.user?.id
  };

  if (isPinned !== undefined) {
    updateData.is_pinned = isPinned;
  }

  const { data, error } = await client
    .from('invoice_comments')
    .update(updateData)
    .eq('id', commentId)
    .select()
    .single();

  if (error) {
    console.error('Error updating comment:', error);
    return { success: false, error: error.message };
  }

  revalidatePath(`/home/${accountId}/invoices/${invoiceId}`);
  return { success: true, data };
}

// Get discrepancy resolutions for an invoice
export async function getDiscrepancyResolutions(invoiceId: string, accountId: string): Promise<DiscrepancyResolution[]> {
  const client = getSupabaseServerClient();

  const { data, error } = await client
    .from('discrepancy_resolutions')
    .select('*')
    .eq('invoice_id', invoiceId)
    .order('created_at', { ascending: false });

  if (error) {
    console.warn('Discrepancy resolutions table not found, returning empty array:', error);
    return [];
  }

  return (data || []) as unknown as DiscrepancyResolution[];
}

// Create a discrepancy resolution
export async function createDiscrepancyResolution(
  invoiceId: string,
  accountId: string,
  lineItemId: string,
  resolutionType: 'accept_invoiced' | 'accept_expected' | 'negotiate_rate' | 'dispute_charge',
  resolvedRate?: number,
  resolutionNotes?: string,
  impactAmount?: number
) {
  const client = getSupabaseServerClient();

  const { data, error } = await client
    .from('discrepancy_resolutions')
    .insert({
      invoice_id: invoiceId,
      line_item_id: lineItemId,
      resolution_type: resolutionType,
      resolved_rate: resolvedRate,
      resolution_notes: resolutionNotes,
      impact_amount: impactAmount || 0,
      status: 'pending',
      created_by: (await client.auth.getUser()).data.user?.id ?? ''
    } as any)
    .select()
    .single();

  if (error) {
    console.error('Error creating discrepancy resolution:', error);
    throw new Error('Failed to create discrepancy resolution');
  }

  // Add audit trail entry
  await client.from('invoice_audit_trail').insert({
    invoice_id: invoiceId,
    table_name: 'discrepancy_resolutions',
    record_id: data.id,
    action: 'INSERT',
    changed_data: data,
    user_id: (await client.auth.getUser()).data.user?.id
  });

  revalidatePath(`/home/${accountId}/invoices/${invoiceId}`);
  return data;
}

// Complete discrepancy resolution
export async function completeDiscrepancyResolution(
  resolutionId: string,
  accountId: string,
  invoiceId: string
) {
  const client = getSupabaseServerClient();

  // Update the resolution status
  const { data: resolution, error: resolutionError } = await client
    .from('discrepancy_resolutions')
    .update({
      status: 'approved',
      updated_at: new Date().toISOString(),
      updated_by: (await client.auth.getUser()).data.user?.id
    })
    .eq('id', resolutionId)
    .select()
    .single();

  if (resolutionError) {
    console.error('Error completing resolution:', resolutionError);
    throw new Error('Failed to complete resolution');
  }

  // Update the corresponding invoice validation
  const { error: validationError } = await client
    .from('invoice_validations')
    .update({
      approved_rate: resolution.resolved_rate,
      approval_notes: resolution.resolution_notes,
      reviewed_by: (await client.auth.getUser()).data.user?.id,
      reviewed_at: new Date().toISOString()
    })
    .eq('invoice_id', invoiceId)
    .eq('line_item_id', resolution.line_item_id);

  if (validationError) {
    console.warn('Could not update invoice validation:', validationError);
  }

  // Add audit trail entry
  await client.from('invoice_audit_trail').insert({
    invoice_id: invoiceId,
    table_name: 'discrepancy_resolutions',
    record_id: resolutionId,
    action: 'UPDATE',
    changed_data: { status: 'approved', completed_at: new Date().toISOString() },
    user_id: (await client.auth.getUser()).data.user?.id
  });

  // Add system comment
  await addInvoiceComment(
    invoiceId,
    accountId,
    `Discrepancy resolution completed: ${resolution.resolution_type.replace('_', ' ')}${resolution.resolved_rate ? ` at rate $${resolution.resolved_rate}` : ''}`,
    'system'
  );

  revalidatePath(`/home/${accountId}/invoices/${invoiceId}`);
  return resolution;
}

// Update invoice status
export async function updateInvoiceStatus(
  invoiceId: string,
  accountId: string,
  status: 'received' | 'processing' | 'validated' | 'discrepancy_found' | 'approved' | 'disputed' | 'paid',
  notes?: string
) {
  const client = getSupabaseServerClient();

  // Invoice decisions need invoices.approve (invoice-decision-permission.ts); the database refuses them too.
  const { data: current } = await client
    .from('invoices')
    .select('status')
    .eq('id', invoiceId)
    .eq('account_id', accountId)
    .maybeSingle();

  await assertMayChangeInvoiceStatus(client, {
    accountId,
    userId: (await client.auth.getUser()).data.user?.id,
    from: current?.status ?? null,
    to: status,
  });

  const { data, error } = await client
    .from('invoices')
    .update({
      status,
      processing_notes: notes,
      updated_by: (await client.auth.getUser()).data.user?.id,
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

  // Add audit trail entry
  await client.from('invoice_audit_trail').insert({
    invoice_id: invoiceId,
    table_name: 'invoices',
    record_id: invoiceId,
    action: 'UPDATE',
    changed_data: { status, notes },
    user_id: (await client.auth.getUser()).data.user?.id
  });

  // Add system comment
  await addInvoiceComment(
    invoiceId,
    accountId,
    `Invoice status updated to: ${status.replace('_', ' ')}${notes ? ` - ${notes}` : ''}`,
    'system'
  );

  revalidatePath(`/home/${accountId}/invoices/${invoiceId}`);
  return data;
}

// Approve invoice (using the database function)
export async function approveInvoice(
  invoiceId: string,
  accountId: string,
  approvalNotes?: string,
  overrideDiscrepancies: boolean = false
) {
  const client = getSupabaseServerClient();

  const { data, error } = await client.rpc('approve_invoice' as any, {
    target_invoice_id: invoiceId,
    approval_notes: approvalNotes,
    override_discrepancies: overrideDiscrepancies
  } as any);

  if (error) {
    console.error('Error approving invoice:', error);
    throw new Error(error.message || 'Failed to approve invoice');
  }

  revalidatePath(`/home/${accountId}/invoices/${invoiceId}`);
  revalidatePath(`/home/${accountId}/invoices`);
  return data;
}

// Dispute invoice (using the database function)
export async function disputeInvoice(
  invoiceId: string,
  accountId: string,
  disputeReason: string
) {
  const client = getSupabaseServerClient();

  const { data, error } = await client.rpc('dispute_invoice', {
    target_invoice_id: invoiceId,
    dispute_reason: disputeReason
  });

  if (error) {
    console.error('Error disputing invoice:', error);
    throw new Error(error.message || 'Failed to dispute invoice');
  }

  revalidatePath(`/home/${accountId}/invoices/${invoiceId}`);
  revalidatePath(`/home/${accountId}/invoices`);
  return data;
}

// Get invoice dashboard data action (for client-side refresh and paging the invoice list).
// TRZ-522: `paging` comes from the browser, so it is parsed; a value that does not parse falls back to its default.
export async function getInvoiceDashboardDataAction(params: {
  accountId: string;
  paging?: Partial<InvoiceListPaging>;
}): Promise<{
  success: boolean;
  data?: InvoiceDashboardData;
  error?: string;
}> {
  try {
    const paging = InvoiceListPagingSchema.parse(params.paging ?? {});
    const data = await getInvoiceDashboardData(params.accountId, paging);
    return { success: true, data };
  } catch (error) {
    console.error('Error in getInvoiceDashboardDataAction:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to fetch dashboard data'
    };
  }
}

// Delete invoice action
export async function deleteInvoiceAction(params: { invoiceId: string }): Promise<{
  success: boolean;
  error?: string;
}> {
  const client = getSupabaseServerClient();

  try {
    // Get current user
    const { data: { user }, error: userError } = await client.auth.getUser();

    if (userError || !user) {
      return {
        success: false,
        error: 'Unauthorized: You must be logged in to delete invoices'
      };
    }

    // Get invoice data for audit trail (before deletion)
    const { data: invoice, error: fetchError } = await client
      .from('invoices')
      .select('*')
      .eq('id', params.invoiceId)
      .single();

    if (fetchError || !invoice) {
      console.error('Error fetching invoice for deletion:', fetchError);
      return {
        success: false,
        error: 'Invoice not found'
      };
    }

    // Create system audit log entry BEFORE deletion
    // This survives even after the invoice is deleted
    const { error: auditError } = await client
      .from('system_audit_log')
      .insert({
        action: 'invoice_deleted',
        entity_type: 'invoice',
        entity_id: invoice.id,
        entity_snapshot: {
          invoice_number: invoice.invoice_number,
          bol_number: invoice.bol_number,
          total_amount: invoice.total_amount,
          status: invoice.status,
          account_id: invoice.account_id,
          carrier_id: invoice.carrier_id,
          organization_id: invoice.organization_id,
          invoice_date: invoice.invoice_date,
          file_path: invoice.file_path,
          created_at: invoice.created_at,
          extracted_data: invoice.extracted_data,
        },
        performed_by: user.id,
        performed_by_email: user.email,
        metadata: {
          account_id: invoice.account_id,
        }
      });

    if (auditError) {
      console.error('Error creating audit log:', auditError);
      // Continue with deletion even if audit fails (but log it)
    }

    // Delete the invoice file from storage if it exists
    if (invoice.file_path) {
      const { error: storageError } = await client.storage
        .from('invoices')
        .remove([invoice.file_path]);

      if (storageError) {
        console.error('Error deleting invoice file from storage:', storageError);
        // Don't fail the whole operation if storage delete fails
      }
    }

    // Delete the invoice record (cascade deletes will handle related records)
    const { error: deleteError } = await client
      .from('invoices')
      .delete()
      .eq('id', params.invoiceId);

    if (deleteError) {
      console.error('Error deleting invoice:', deleteError);
      return {
        success: false,
        error: deleteError.message || 'Failed to delete invoice'
      };
    }

    // Revalidate the invoice list page
    revalidatePath(`/home/${invoice.account_id}/invoices`);

    return { success: true };
  } catch (error) {
    console.error('Error in deleteInvoiceAction:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to delete invoice'
    };
  }
} 