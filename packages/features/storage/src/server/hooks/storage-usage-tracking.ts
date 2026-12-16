import 'server-only';

import { SupabaseClient } from '@supabase/supabase-js';
import { Database } from '@kit/supabase/database';
import { createRealTimeUsageService } from '@kit/usage-tracking/server';
import { getLogger } from '@kit/shared/logger';

/**
 * Hook to track storage usage for billing
 */
export async function trackStorageUsage(
  client: SupabaseClient<Database>,
  accountId: string,
  fileName: string,
  fileSize: number,
  operation: 'upload' | 'delete',
) {
  const logger = await getLogger();
  const usageService = createRealTimeUsageService(client);

  try {
    logger.info(
      { accountId, fileName, fileSize, operation },
      'Tracking storage usage',
    );

    await usageService.trackStorageUsage(
      accountId,
      fileSize,
      operation === 'upload' ? 'add' : 'remove',
    );
  } catch (error) {
    // Don't fail the main operation if usage tracking fails
    logger.error(
      { accountId, fileName, fileSize, operation, error },
      'Failed to track storage usage',
    );
  }
}