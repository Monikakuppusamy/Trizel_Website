'use server';

import { SupabaseClient } from '@supabase/supabase-js';

import { getLogger } from '@kit/shared/logger';
import { Database } from '~/lib/database.types';

/**
 * Handles the side-effects of a rate card being approved.
 *
 * When a rate card is approved, any invoices that are stuck in
 * `pending_rate_card` status for the same vendor should be
 * re-queued for validation (set to `processing` so the nightly
 * cron picks them up).
 *
 * This function is idempotent: calling it multiple times for
 * the same rate card will not duplicate status changes because
 * invoices already in `processing` status will not be updated
 * again.
 */
export async function handleRateCardApproval(
  client: SupabaseClient<Database>,
  rateCardId: string,
  vendorAccountId: string,
  accountId: string,
) {
  const logger = await getLogger();
  const ctx = {
    name: 'rate-card-approval-handler',
    rateCardId,
    vendorAccountId,
    accountId,
  };

  logger.info(ctx, 'Processing rate card approval: queuing pending invoices for validation');

  try {
    // 1. Call existing RPC to identify pending invoices for this vendor
    const { data: pendingInvoices, error: rpcError } = await client
      .rpc('queue_invoices_for_validation', {
        p_vendor_account_id: vendorAccountId,
        p_shipper_account_id: accountId,
      });

    if (rpcError) {
      logger.error(
        { ...ctx, error: rpcError },
        'Failed to query invoices for validation after rate card approval',
      );
      throw rpcError;
    }

    const invoiceIds: string[] =
      pendingInvoices?.map((row: { invoice_id: string }) => row.invoice_id) ?? [];

    if (invoiceIds.length === 0) {
      logger.info(ctx, 'No pending invoices found for vendor after rate card approval');
      return { requeued: 0 };
    }

    logger.info(
      { ...ctx, invoiceCount: invoiceIds.length },
      'Found pending invoices to re-queue for validation',
    );

    // 2. Update invoices from pending_rate_card to processing status
    // Only update invoices that are currently in pending_rate_card status
    // to ensure idempotency.
    const { data: updatedInvoices, error: updateError } = await client
      .from('invoices')
      .update({
        status: 'processing' as any,
        processing_notes: `Re-queued for validation after rate card ${rateCardId} was approved.`,
        last_modified: new Date().toISOString(),
      } as any)
      .in('id', invoiceIds)
      .eq('status', 'pending_rate_card' as any)
      .select('id');

    if (updateError) {
      logger.error(
        { ...ctx, error: updateError },
        'Failed to update invoice statuses after rate card approval',
      );
      throw updateError;
    }

    const requeuedCount = updatedInvoices?.length ?? 0;

    // 3. Add audit trail entry for each re-queued invoice
    if (requeuedCount > 0) {
      const auditEntries = (updatedInvoices ?? []).map((inv: { id: string }) => ({
        invoice_id: inv.id,
        table_name: 'invoices',
        record_id: inv.id,
        action: 'Re-queued for Validation',
        changed_data: {
          previous_status: 'pending_rate_card',
          new_status: 'processing',
          reason: 'Re-queued for validation after rate card approval',
          rate_card_id: rateCardId,
          vendor_account_id: vendorAccountId,
        },
        user_id: null, // System action
        timestamp: new Date().toISOString(),
      }));

      const { error: auditError } = await client
        .from('invoice_audit_trail')
        .insert(auditEntries);

      if (auditError) {
        // Log but do not throw -- audit failure should not block the approval flow
        logger.error(
          { ...ctx, error: auditError },
          'Failed to create audit trail entries for re-queued invoices',
        );
      }
    }

    logger.info(
      { ...ctx, requeuedCount },
      'Successfully re-queued invoices for validation after rate card approval',
    );

    return { requeued: requeuedCount };
  } catch (error) {
    logger.error(
      { ...ctx, error },
      'Error handling rate card approval for pending invoices',
    );
    throw error;
  }
}
