'use server';

import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

const UpdateApprovalSettingsSchema = z.object({
  accountId: z.string().uuid(),
  settings: z.object({
    approval_link_validity_hours: z.number().min(1).max(168),
  }),
});

export const updateApprovalSettingsAction = enhanceAction(
  async function updateApprovalSettings(data, user) {
    const client = getSupabaseServerClient();

    // Check permissions
    const { data: hasPermission } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: data.accountId,
      permission_name: 'settings.manage',
    });

    if (!hasPermission) {
      throw new Error('You do not have permission to update settings');
    }

    // Get current settings
    const { data: account, error: fetchError } = await client
      .from('accounts')
      .select('settings')
      .eq('id', data.accountId)
      .single();

    if (fetchError) {
      throw new Error('Failed to fetch current settings');
    }

    // Merge settings
    const currentSettings = (account?.settings || {}) as Record<string, unknown>;
    const updatedSettings = {
      ...currentSettings,
      approval_link_validity_hours: data.settings.approval_link_validity_hours,
    };

    // Update account settings
    const { error } = await client
      .from('accounts')
      .update({
        settings: updatedSettings,
      })
      .eq('id', data.accountId);

    if (error) {
      console.error('Error updating approval settings:', error);
      throw new Error('Failed to update approval settings');
    }

    return { success: true };
  },
  {
    auth: true,
    schema: UpdateApprovalSettingsSchema,
  }
);