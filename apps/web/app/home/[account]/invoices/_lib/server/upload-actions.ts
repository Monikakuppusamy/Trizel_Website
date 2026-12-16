'use server';

import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getLogger } from '@kit/shared/logger';

// File validation schema
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const ACCEPTED_FILE_TYPES = [
  'application/pdf',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/png',
  'image/jpeg',
];

const EXTENSION_BY_MIME_TYPE: Record<string, string> = {
  'application/pdf': 'pdf',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'image/png': 'png',
  'image/jpeg': 'jpg',
};

// Upload invoice files schema
const UploadInvoiceFilesSchema = z.object({
  accountId: z.string().uuid(),
  files: z.array(
    z.object({
      name: z.string(),
      type: z.string(),
      size: z.number().max(MAX_FILE_SIZE, 'File size must be less than 10MB'),
      data: z.string(), // Base64 encoded file data
    })
  ).min(1, 'At least one file is required'),
});

type UploadResult = {
  fileId: string;
  fileName: string;
  storagePath: string;
  invoiceId: string;
  status: 'queued' | 'error';
  error?: string;
};

/**
 * Upload invoice files to Supabase Storage and create invoice records
 * Files are queued for AI processing with priority flags
 */
export const uploadInvoiceFilesAction = enhanceAction(
  async (data, user) => {
    const logger = await getLogger();
    const ctx = {
      name: 'uploadInvoiceFilesAction',
      userId: user.id,
      accountId: data.accountId,
      fileCount: data.files.length,
    };

    logger.info(ctx, 'Starting direct file upload process');

    const client = getSupabaseServerClient();
    const results: UploadResult[] = [];

    // Verify user has permission to upload invoices for this account
    const { data: hasPermission } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: data.accountId,
      permission_name: 'invoices.process',
    });

    if (!hasPermission) {
      throw new Error('You do not have permission to upload invoices for this account');
    }

    // Process each file
    for (const file of data.files) {
      try {
        // Validate file type
        if (!ACCEPTED_FILE_TYPES.includes(file.type)) {
          results.push({
            fileId: '',
            fileName: file.name,
            storagePath: '',
            invoiceId: '',
            status: 'error',
            error: `File type ${file.type} is not supported`,
          });
          continue;
        }

        // Generate storage path: /invoices/{accountId}/{date}/{filename}
        const date = new Date().toISOString().split('T')[0];
        // The extension becomes part of the object path, and invoices.file_path only accepts
        // [A-Za-z0-9._-] segments. A name with no dot used to yield the WHOLE name here, so
        // anything outside a short alphanumeric extension falls back to one from the MIME type.
        const rawExtension = file.name.includes('.') ? (file.name.split('.').pop() ?? '') : '';
        const fileExtension = /^[A-Za-z0-9]{1,10}$/.test(rawExtension)
          ? rawExtension
          : (EXTENSION_BY_MIME_TYPE[file.type] ?? 'bin');
        const uniqueFileName = `${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExtension}`;
        const storagePath = `${data.accountId}/${date}/${uniqueFileName}`;

        logger.info(
          { ...ctx, fileName: file.name, storagePath },
          'Uploading file to storage'
        );

        // Convert base64 to buffer
        const fileBuffer = Buffer.from(file.data, 'base64');

        // Upload to Supabase Storage
        const { data: uploadData, error: uploadError } = await client.storage
          .from('invoices')
          .upload(storagePath, fileBuffer, {
            contentType: file.type,
            upsert: false,
          });

        if (uploadError) {
          logger.error(
            { ...ctx, error: uploadError, fileName: file.name },
            'Failed to upload file to storage'
          );

          results.push({
            fileId: '',
            fileName: file.name,
            storagePath: '',
            invoiceId: '',
            status: 'error',
            error: uploadError.message || 'Failed to upload file',
          });
          continue;
        }

        // Create invoice record with 'received' status
        const insertData = {
          account_id: data.accountId,
          file_name: file.name,
          status: 'received', // Start as received until AI processing completes
          created_by: user.id,
        };

        logger.info(
          { ...ctx, fileName: file.name, insertData },
          'Creating invoice record with data'
        );

        const { data: invoice, error: invoiceError } = await client
          .from('invoices')
          .insert(insertData as any) // Using 'as any' temporarily until database schema is updated
          .select('id')
          .single();

        if (invoiceError) {
          logger.error(
            {
              ...ctx,
              error: invoiceError,
              errorCode: invoiceError.code,
              errorMessage: invoiceError.message,
              errorDetails: invoiceError.details,
              errorHint: invoiceError.hint,
              fileName: file.name,
              insertData
            },
            'Failed to create invoice record'
          );

          // Clean up uploaded file
          await client.storage.from('invoices').remove([storagePath]);

          results.push({
            fileId: uploadData.path,
            fileName: file.name,
            storagePath,
            invoiceId: '',
            status: 'error',
            error: 'Failed to create invoice record',
          });
          continue;
        }

        // Store the storage path in the invoice record so it can be processed later. The
        // database guard refuses a path that is not {account_id}/{plain segments}; if this
        // write fails the object would be orphaned and the user told the file is queued, so
        // the failure is surfaced and the object and the empty row are removed (best effort).
        const { error: pathError } = await client
          .from('invoices')
          .update({
            file_path: storagePath,
          } as any)
          .eq('id', invoice.id);

        if (pathError) {
          logger.error(
            {
              ...ctx,
              error: pathError,
              errorCode: pathError.code,
              errorMessage: pathError.message,
              fileName: file.name,
              storagePath,
            },
            'Failed to store the file path on the invoice record'
          );

          const { error: removeError } = await client.storage
            .from('invoices')
            .remove([storagePath]);
          if (removeError) {
            logger.error(
              { ...ctx, error: removeError, storagePath },
              'Failed to remove the uploaded object after the path update failed (orphaned object)'
            );
          }

          const { error: deleteError } = await client
            .from('invoices')
            .delete()
            .eq('id', invoice.id);
          if (deleteError) {
            logger.error(
              { ...ctx, error: deleteError, invoiceId: invoice.id },
              'Failed to delete the empty invoice row after the path update failed (orphaned row)'
            );
          }

          results.push({
            fileId: uploadData.path,
            fileName: file.name,
            storagePath,
            invoiceId: '',
            status: 'error',
            error: 'Failed to attach the file to the invoice record',
          });
          continue;
        }

        // DO NOT call Edge Function immediately - let database trigger or background job handle it
        // This prevents multiple concurrent Edge Function calls that can cause stack overflow
        logger.info(
          { ...ctx, invoiceId: invoice.id, fileName: file.name },
          'Invoice queued - will be processed by background job'
        );

        logger.info(
          { ...ctx, invoiceId: invoice.id, fileName: file.name },
          'Successfully uploaded and queued file for processing'
        );

        results.push({
          fileId: uploadData.path,
          fileName: file.name,
          storagePath,
          invoiceId: invoice.id,
          status: 'queued',
        });
      } catch (error) {
        logger.error(
          { ...ctx, error, fileName: file.name },
          'Unexpected error processing file'
        );

        results.push({
          fileId: '',
          fileName: file.name,
          storagePath: '',
          invoiceId: '',
          status: 'error',
          error: error instanceof Error ? error.message : 'Unexpected error',
        });
      }
    }

    // Log summary
    const successCount = results.filter(r => r.status === 'queued').length;
    const errorCount = results.filter(r => r.status === 'error').length;

    logger.info(
      { ...ctx, successCount, errorCount },
      'File upload process completed'
    );

    return {
      success: successCount > 0,
      results,
      summary: {
        total: results.length,
        succeeded: successCount,
        failed: errorCount,
      },
    };
  },
  {
    auth: true,
    schema: UploadInvoiceFilesSchema,
  }
);

/**
 * Get processing status for uploaded invoices
 */
export const getProcessingStatusAction = enhanceAction(
  async (data, user) => {
    const logger = await getLogger();
    const client = getSupabaseServerClient();

    const { data: invoices, error } = await client
      .from('invoices')
      .select('id, file_name, status, processing_progress, processing_error, created_at')
      .in('id', data.invoiceIds)
      .eq('account_id', data.accountId);

    if (error) {
      logger.error({ error, userId: user.id }, 'Failed to fetch processing status');
      throw new Error('Failed to fetch processing status');
    }

    return {
      success: true,
      statuses: invoices || [],
    };
  },
  {
    auth: true,
    schema: z.object({
      accountId: z.string().uuid(),
      invoiceIds: z.array(z.string().uuid()),
    }),
  }
);

/**
 * Retry failed invoice processing
 */
export const retryProcessingAction = enhanceAction(
  async (data, user) => {
    const logger = await getLogger();
    const client = getSupabaseServerClient();

    // KNOWN: this action was already non-functional before this change. The write below
    // names processing_error and processing_progress, which exist on no table, so it fails
    // before the function is ever invoked. It is left exactly as it was on purpose: reviving
    // retry is a separate decision (it needs a status restriction, received/partial only,
    // and a restore-on-failure design), not something a security fix should do silently.
    // Update invoice status to processing
    const { error: updateError } = await client
      .from('invoices')
      .update({
        status: 'processing',
        processing_error: null,
        processing_progress: 0,
      })
      .eq('id', data.invoiceId)
      .eq('account_id', data.accountId);

    if (updateError) {
      logger.error(
        { error: updateError, invoiceId: data.invoiceId },
        'Failed to update invoice for retry'
      );
      throw new Error('Failed to retry processing');
    }

    // Confirm the invoice has a file. The path itself is NOT sent on: the edge function
    // reads it from the invoice row and checks it belongs to the invoice's account.
    const { data: invoice } = await client
      .from('invoices')
      .select('file_path')
      .eq('id', data.invoiceId)
      .single();

    if (!invoice?.file_path) {
      throw new Error('Invoice file path not found');
    }

    // Re-queue for processing
    const { error: queueError } = await client.functions.invoke(
      'process-invoice',
      {
        body: {
          invoiceId: data.invoiceId,
          priority: 'high',
          source: 'retry',
        },
      }
    );

    if (queueError) {
      logger.error(
        { error: queueError, invoiceId: data.invoiceId },
        'Failed to re-queue invoice for processing'
      );
      throw new Error('Failed to retry processing');
    }

    return {
      success: true,
      message: 'Invoice queued for reprocessing',
    };
  },
  {
    auth: true,
    schema: z.object({
      accountId: z.string().uuid(),
      invoiceId: z.string().uuid(),
    }),
  }
);
