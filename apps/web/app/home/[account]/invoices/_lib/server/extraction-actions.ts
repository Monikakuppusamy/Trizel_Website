'use server';

import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getLogger } from '@kit/shared/logger';
import {
  ConfirmExtractionSchema,
  SaveDraftSchema,
} from '../schemas/extraction-confirmation.schema';

/**
 * Confirm AI-extracted invoice data and trigger validation
 * This moves the invoice from 'processing' to 'validated' or 'discrepancy_found' status
 */
export const confirmExtractionAction = enhanceAction(
  async (data, user) => {
    const logger = await getLogger();
    const ctx = {
      name: 'confirmExtractionAction',
      userId: user.id,
      invoiceId: data.invoiceId,
      accountId: data.accountId,
      isDraft: data.isDraft,
    };

    logger.info(ctx, 'Starting extraction confirmation');

    const client = getSupabaseServerClient();

    // Verify user has permission to confirm invoices for this account
    const { data: hasPermission } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: data.accountId,
      permission_name: 'invoices.process',
    });

    if (!hasPermission) {
      logger.error(ctx, 'User does not have permission to confirm invoices');
      throw new Error('You do not have permission to confirm invoices for this account');
    }

    // Get the invoice to verify it exists and is in correct status
    const { data: invoice, error: fetchError } = await client
      .from('invoices')
      .select('id, status, account_id, extracted_data')
      .eq('id', data.invoiceId)
      .eq('account_id', data.accountId)
      .single();

    if (fetchError || !invoice) {
      logger.error({ ...ctx, error: fetchError }, 'Invoice not found');
      throw new Error('Invoice not found');
    }

    if (invoice.status !== 'processing') {
      logger.warn(
        { ...ctx, currentStatus: invoice.status },
        'Invoice is not in processing status'
      );
      throw new Error(
        `Invoice cannot be confirmed in ${invoice.status} status. It must be in processing status.`
      );
    }

    try {
      // If this is a draft save, just update the extracted_data with confirmed fields
      if (data.isDraft) {
        const { error: updateError } = await client
          .from('invoices')
          .update({
            extracted_data: {
              ...(invoice.extracted_data as object),
              ...data.confirmedData,
              confirmation_status: 'draft',
              last_confirmed_at: new Date().toISOString(),
              last_confirmed_by: user.id,
            },
            processing_notes: 'Draft confirmation saved',
            updated_by: user.id,
            last_modified: new Date().toISOString(),
          } as any)
          .eq('id', data.invoiceId)
          .eq('account_id', data.accountId);

        if (updateError) {
          logger.error({ ...ctx, error: updateError }, 'Failed to save draft confirmation');
          throw new Error('Failed to save draft confirmation');
        }

        logger.info(ctx, 'Draft confirmation saved successfully');

        return {
          success: true,
          message: 'Draft saved successfully',
          isDraft: true,
        };
      }

      // For full confirmation, update the invoice with confirmed data
      const { error: updateError } = await client
        .from('invoices')
        .update({
          invoice_number: data.confirmedData.invoice_number,
          invoice_date: data.confirmedData.invoice_date,
          bol_number: data.confirmedData.bol_number,
          booking_date: data.confirmedData.booking_date,
          bol_date: data.confirmedData.bol_date,
          total_amount: data.confirmedData.total_amount,
          extracted_data: {
            ...(invoice.extracted_data as object),
            ...data.confirmedData,
            confirmation_status: 'confirmed',
            confirmed_at: new Date().toISOString(),
            confirmed_by: user.id,
          },
          status: 'validated', // Move to validated status - ready for validation
          processing_notes: 'Extraction confirmed by user - ready for validation',
          updated_by: user.id,
          last_modified: new Date().toISOString(),
        } as any)
        .eq('id', data.invoiceId)
        .eq('account_id', data.accountId);

      if (updateError) {
        logger.error({ ...ctx, error: updateError }, 'Failed to confirm extraction');
        throw new Error('Failed to confirm extraction');
      }

      logger.info(ctx, 'Extraction confirmed successfully');

      // TODO: In a future task, trigger automatic validation here
      // For now, we just mark the invoice as ready for validation
      // The validation can be triggered manually or by the bulk validation feature

      return {
        success: true,
        message: 'Invoice data confirmed successfully. Ready for validation.',
        invoiceId: data.invoiceId,
      };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Error confirming extraction');
      throw error;
    }
  },
  {
    auth: true,
    schema: ConfirmExtractionSchema,
  }
);

/**
 * Save draft confirmation for incomplete data
 * Allows users to save partial confirmations and resume later
 */
export const saveDraftAction = enhanceAction(
  async (data, user) => {
    const logger = await getLogger();
    const ctx = {
      name: 'saveDraftAction',
      userId: user.id,
      invoiceId: data.invoiceId,
      accountId: data.accountId,
    };

    logger.info(ctx, 'Saving draft confirmation');

    const client = getSupabaseServerClient();

    // Verify user has permission
    const { data: hasPermission } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: data.accountId,
      permission_name: 'invoices.process',
    });

    if (!hasPermission) {
      throw new Error('You do not have permission to save drafts for this account');
    }

    // Get current invoice data
    const { data: invoice, error: fetchError } = await client
      .from('invoices')
      .select('extracted_data')
      .eq('id', data.invoiceId)
      .eq('account_id', data.accountId)
      .single();

    if (fetchError || !invoice) {
      logger.error({ ...ctx, error: fetchError }, 'Invoice not found');
      throw new Error('Invoice not found');
    }

    // Merge draft data with existing extracted data
    const { error: updateError } = await client
      .from('invoices')
      .update({
        extracted_data: {
          ...(invoice.extracted_data as object),
          ...data.draftData,
          confirmation_status: 'draft',
          draft_saved_at: new Date().toISOString(),
          draft_saved_by: user.id,
        },
        processing_notes: 'Draft confirmation in progress',
        updated_by: user.id,
        last_modified: new Date().toISOString(),
      } as any)
      .eq('id', data.invoiceId)
      .eq('account_id', data.accountId);

    if (updateError) {
      logger.error({ ...ctx, error: updateError }, 'Failed to save draft');
      throw new Error('Failed to save draft');
    }

    logger.info(ctx, 'Draft saved successfully');

    return {
      success: true,
      message: 'Draft saved successfully',
    };
  },
  {
    auth: true,
    schema: SaveDraftSchema,
  }
);

/**
 * Get invoice extraction data for confirmation
 */
export const getInvoiceExtractionAction = enhanceAction(
  async (data, user) => {
    const logger = await getLogger();
    const client = getSupabaseServerClient();

    const { data: invoice, error } = await client
      .from('invoices')
      .select('id, invoice_number, invoice_date, status, extracted_data, processing_notes, file_name')
      .eq('id', data.invoiceId)
      .eq('account_id', data.accountId)
      .single();

    if (error || !invoice) {
      logger.error(
        { error, userId: user.id, invoiceId: data.invoiceId },
        'Failed to fetch invoice extraction data'
      );
      throw new Error('Failed to fetch invoice data');
    }

    return {
      success: true,
      invoice,
    };
  },
  {
    auth: true,
    schema: z.object({
      invoiceId: z.string().uuid(),
      accountId: z.string().uuid(),
    }),
  }
);
