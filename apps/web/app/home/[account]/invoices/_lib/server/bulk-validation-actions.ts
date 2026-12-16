'use server';

import { z } from 'zod';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getLogger } from '@kit/shared/logger';

import { createRateValidationService } from '@kit/team-accounts/server/services';

// Schema for bulk validation request
const BulkValidateInvoicesSchema = z.object({
  invoiceIds: z.array(z.string().uuid()).min(1).max(100), // Limit to 100 invoices per batch
  accountId: z.string().uuid(),
});

// Schema for checking bulk validation status
const GetBulkValidationStatusSchema = z.object({
  batchId: z.string().uuid(),
  accountId: z.string().uuid(),
});

interface ValidationResult {
  invoiceId: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  error?: string;
  result?: any;
}

/**
 * @name bulkValidateInvoicesAction
 * @description Server action to validate multiple invoices in a batch
 * Processes invoices sequentially to manage resource usage
 */
export const bulkValidateInvoicesAction = enhanceAction(
  async function (data, user) {
    const logger = await getLogger();
    const client = getSupabaseServerClient();
    const validationService = createRateValidationService(client);

    const batchId = crypto.randomUUID();
    const results: ValidationResult[] = [];

    logger.info(
      {
        name: 'bulkValidateInvoicesAction',
        batchId,
        userId: user.id,
        invoiceCount: data.invoiceIds.length,
      },
      'Starting bulk validation'
    );

    try {
      // Verify all invoices belong to the account and can be validated
      const { data: invoices, error: fetchError } = await client
        .from('invoices')
        .select('id, status, account_id')
        .in('id', data.invoiceIds)
        .eq('account_id', data.accountId);

      if (fetchError) {
        logger.error(
          { name: 'bulkValidateInvoicesAction', error: fetchError, batchId },
          'Failed to fetch invoices'
        );

        return {
          success: false,
          error: 'Failed to fetch invoices for validation',
        };
      }

      // Check that all requested invoices exist and belong to the account
      if (!invoices || invoices.length !== data.invoiceIds.length) {
        logger.warn(
          {
            name: 'bulkValidateInvoicesAction',
            requested: data.invoiceIds.length,
            found: invoices?.length || 0,
            batchId,
          },
          'Invoice count mismatch'
        );

        return {
          success: false,
          error: 'Some invoices not found or do not belong to this account',
        };
      }

      // Create a batch tracking record
      const { data: batchRecord, error: batchError } = await client
        .from('bulk_validation_batches')
        .insert({
          id: batchId,
          account_id: data.accountId,
          invoice_ids: data.invoiceIds,
          total_count: data.invoiceIds.length,
          status: 'processing',
          created_by: user.id,
        })
        .select()
        .single();

      if (batchError) {
        logger.error(
          { name: 'bulkValidateInvoicesAction', error: batchError, batchId },
          'Failed to create batch record'
        );
      }

      // Process each invoice sequentially
      for (const invoiceId of data.invoiceIds) {
        const result: ValidationResult = {
          invoiceId,
          status: 'processing',
        };

        try {
          // Update invoice status to processing
          await client
            .from('invoices')
            .update({ status: 'processing' })
            .eq('id', invoiceId);

          // Force refresh validation to get fresh rate card data
          await client.rpc('force_refresh_validation', {
            p_invoice_id: invoiceId,
          });

          // Perform validation
          const validationResult = await validationService.validateInvoice(
            invoiceId,
            data.accountId
          );

          result.status = 'completed';
          result.result = validationResult;

          logger.info(
            {
              name: 'bulkValidateInvoicesAction',
              batchId,
              invoiceId,
              status: 'completed',
            },
            'Invoice validated successfully'
          );
        } catch (error) {
          result.status = 'failed';
          result.error = error instanceof Error ? error.message : 'Validation failed';

          logger.error(
            {
              name: 'bulkValidateInvoicesAction',
              batchId,
              invoiceId,
              error,
            },
            'Invoice validation failed'
          );

          // Update invoice status to received (failed validation)
          await client
            .from('invoices')
            .update({
              status: 'received',
              processing_notes: `Validation failed: ${result.error}`,
            })
            .eq('id', invoiceId);
        }

        results.push(result);

        // Update batch progress
        const completed = results.filter(r => r.status === 'completed').length;
        const failed = results.filter(r => r.status === 'failed').length;

        await client
          .from('bulk_validation_batches')
          .update({
            completed_count: completed,
            failed_count: failed,
            last_processed_invoice_id: invoiceId,
          })
          .eq('id', batchId);
      }

      // Update batch status to completed
      const allCompleted = results.every(r => r.status === 'completed');
      const batchStatus = allCompleted ? 'completed' : 'completed_with_errors';

      await client
        .from('bulk_validation_batches')
        .update({
          status: batchStatus,
          completed_at: new Date().toISOString(),
        })
        .eq('id', batchId);

      logger.info(
        {
          name: 'bulkValidateInvoicesAction',
          batchId,
          status: batchStatus,
          completed: results.filter(r => r.status === 'completed').length,
          failed: results.filter(r => r.status === 'failed').length,
        },
        'Bulk validation completed'
      );

      return {
        success: true,
        data: {
          batchId,
          results,
          summary: {
            total: data.invoiceIds.length,
            completed: results.filter(r => r.status === 'completed').length,
            failed: results.filter(r => r.status === 'failed').length,
          },
        },
      };
    } catch (error) {
      logger.error(
        {
          name: 'bulkValidateInvoicesAction',
          batchId,
          error,
        },
        'Bulk validation failed with exception'
      );

      // Update batch status to failed
      try {
        await client
          .from('bulk_validation_batches')
          .update({
            status: 'failed',
            completed_at: new Date().toISOString(),
          })
          .eq('id', batchId);
      } catch {
        // Ignore batch update errors in error handler
      }

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Bulk validation failed',
      };
    }
  },
  {
    schema: BulkValidateInvoicesSchema,
    auth: true,
  }
);

/**
 * @name getBulkValidationStatusAction
 * @description Get the status of a bulk validation batch
 */
export const getBulkValidationStatusAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();

    const { data: batchStatus, error } = await client
      .from('bulk_validation_batches')
      .select('*')
      .eq('id', data.batchId)
      .eq('account_id', data.accountId)
      .single();

    if (error) {
      return {
        success: false,
        error: 'Failed to fetch batch status',
      };
    }

    return {
      success: true,
      data: batchStatus,
    };
  },
  {
    schema: GetBulkValidationStatusSchema,
    auth: true,
  }
);

/**
 * @name cancelBulkValidationAction
 * @description Cancel an in-progress bulk validation batch
 */
export const cancelBulkValidationAction = enhanceAction(
  async function (data, user) {
    const logger = await getLogger();
    const client = getSupabaseServerClient();

    logger.info(
      {
        name: 'cancelBulkValidationAction',
        batchId: data.batchId,
        userId: user.id,
      },
      'Cancelling bulk validation batch'
    );

    // Update batch status to cancelled
    const { error } = await client
      .from('bulk_validation_batches')
      .update({
        status: 'cancelled',
        completed_at: new Date().toISOString(),
      })
      .eq('id', data.batchId)
      .eq('account_id', data.accountId);

    if (error) {
      logger.error(
        {
          name: 'cancelBulkValidationAction',
          error,
          batchId: data.batchId,
        },
        'Failed to cancel batch'
      );

      return {
        success: false,
        error: 'Failed to cancel batch',
      };
    }

    return {
      success: true,
    };
  },
  {
    schema: GetBulkValidationStatusSchema,
    auth: true,
  }
);
