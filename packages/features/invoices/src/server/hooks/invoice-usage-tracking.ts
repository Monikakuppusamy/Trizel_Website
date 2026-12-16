import 'server-only';

import { SupabaseClient } from '@supabase/supabase-js';
import { Database } from '@kit/supabase/database';
import { createRealTimeUsageService } from '@kit/usage-tracking/server';
import { getLogger } from '@kit/shared/logger';

/**
 * Hook to track invoice processing for usage billing
 */
export async function trackInvoiceUsage(
  client: SupabaseClient<Database>,
  invoiceId: string,
  accountId: string,
  action: 'created' | 'processed' | 'validated',
) {
  const logger = await getLogger();
  const usageService = createRealTimeUsageService(client);

  try {
    logger.info(
      { invoiceId, accountId, action },
      'Tracking invoice usage',
    );

    // Only track when invoice is processed (received or processing status)
    if (action === 'processed') {
      await usageService.trackInvoiceProcessed(accountId, {
        invoice_id: invoiceId,
        action,
      });
    }

    // Track API usage for any invoice action
    await usageService.trackApiCall(accountId, `/api/invoices/${action}`, {
      invoice_id: invoiceId,
    });
  } catch (error) {
    // Don't fail the main operation if usage tracking fails
    logger.error(
      { invoiceId, accountId, action, error },
      'Failed to track invoice usage',
    );
  }
}