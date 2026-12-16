import 'server-only';

import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getLogger } from '@kit/shared/logger';

import featuresFlagConfig from '~/config/feature-flags.config';

/**
 * Notifies super admin users when new carriers are auto-created
 * with pending_review status from a rate card upload.
 *
 * Finds super admin users by checking auth.users where
 * raw_app_meta_data->>'role' = 'super-admin', then creates
 * an in-app notification for each of their personal accounts.
 */
export async function notifyAdminOfPendingCarriers(
  carrierNames: string[],
  accountName: string,
): Promise<{ success: boolean; error?: string }> {
  const logger = await getLogger();
  const ctx = {
    name: 'pending_carrier_notification',
    carrierNames,
    accountName,
  };

  if (!carrierNames.length) {
    return { success: true };
  }

  // Check feature flag
  if (!featuresFlagConfig.enableNotifications) {
    logger.info(
      ctx,
      'Notifications disabled by feature flag, skipping pending carrier notification',
    );
    return { success: true };
  }

  try {
    const adminClient = getSupabaseServerAdminClient();

    // Find super admin user IDs by querying auth.users
    // Super admins have raw_app_meta_data->>'role' = 'super-admin'
    const { data: superAdminUsers, error: usersError } =
      await adminClient.auth.admin.listUsers();

    if (usersError) {
      logger.error(
        { ...ctx, error: usersError },
        'Failed to list users for super admin lookup',
      );
      return { success: false, error: usersError.message };
    }

    const superAdminIds = superAdminUsers.users
      .filter(
        (user) =>
          user.app_metadata?.role === 'super-admin',
      )
      .map((user) => user.id);

    if (!superAdminIds.length) {
      logger.info(ctx, 'No super admin users found, skipping notification');
      return { success: true };
    }

    // Build notification body
    const carrierList = carrierNames.join(', ');
    const carrierCount = carrierNames.length;
    const body = `${carrierCount} new carrier(s) pending review: ${carrierList}. Uploaded by account '${accountName}'.`;

    // Create a notification for each super admin's personal account
    // (personal account ID = user ID)
    const notifications = superAdminIds.map((adminUserId) => ({
      account_id: adminUserId,
      type: 'warning' as const,
      body,
      link: '/admin/carriers?status=pending_review',
      channel: 'in_app' as const,
      dismissed: false,
    }));

    const { error: insertError } = await adminClient
      .from('notifications')
      .insert(notifications);

    if (insertError) {
      logger.error(
        { ...ctx, error: insertError },
        'Failed to create pending carrier notifications',
      );
      return { success: false, error: insertError.message };
    }

    logger.info(
      { ...ctx, superAdminCount: superAdminIds.length },
      'Pending carrier notifications created successfully',
    );
    return { success: true };
  } catch (error) {
    logger.error(
      { ...ctx, error },
      'Error creating pending carrier notifications',
    );
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}
