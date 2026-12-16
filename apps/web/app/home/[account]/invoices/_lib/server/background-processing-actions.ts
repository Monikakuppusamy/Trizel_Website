'use server';

import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getLogger } from '@kit/shared/logger';

const TriggerBackgroundProcessingSchema = z.object({
  accountId: z.string().uuid(),
  batchSize: z.number().min(1).max(20).optional().default(5),
});

/**
 * Manually trigger background processing of pending invoices
 * This calls the process-pending-invoices Edge Function
 */
export const triggerBackgroundProcessingAction = enhanceAction(
  async (data, user) => {
    const logger = await getLogger();
    const ctx = {
      name: 'triggerBackgroundProcessingAction',
      userId: user.id,
      accountId: data.accountId,
    };

    logger.info(ctx, 'Triggering background invoice processing');

    const client = getSupabaseServerClient();

    // Verify user has permission
    const { data: hasPermission } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: data.accountId,
      permission_name: 'invoices.process',
    });

    if (!hasPermission) {
      throw new Error('You do not have permission to process invoices for this account');
    }

    // Call the background processor Edge Function
    const { data: result, error } = await client.functions.invoke(
      'process-pending-invoices',
      {
        body: {
          batchSize: data.batchSize,
          accountId: data.accountId,
        },
      }
    );

    if (error) {
      logger.error(
        { ...ctx, error },
        'Failed to trigger background processing'
      );
      throw new Error('Failed to trigger background processing');
    }

    logger.info(
      { ...ctx, result },
      'Background processing triggered successfully'
    );

    return {
      success: true,
      ...result,
    };
  },
  {
    auth: true,
    schema: TriggerBackgroundProcessingSchema,
  }
);

/**
 * Get count of pending invoices that need processing
 */
export const getPendingInvoicesCountAction = enhanceAction(
  async (data, user) => {
    const client = getSupabaseServerClient();

    const { count, error } = await client
      .from('invoices')
      .select('*', { count: 'exact', head: true })
      .eq('account_id', data.accountId)
      .eq('status', 'received')
      .not('file_path', 'is', null);

    if (error) {
      throw new Error('Failed to fetch pending invoices count');
    }

    return {
      success: true,
      pendingCount: count || 0,
    };
  },
  {
    auth: true,
    schema: z.object({
      accountId: z.string().uuid(),
    }),
  }
);
