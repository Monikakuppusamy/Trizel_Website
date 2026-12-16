'use server';

import { z } from 'zod';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

const UpdateUserPreferenceSchema = z.object({
  dashboard_view: z.enum(['dilo', 'wilo', 'milo']).optional(),
  theme: z.enum(['light', 'dark', 'system']).optional(),
  locale: z.string().optional(),
  sidebar_collapsed: z.boolean().optional(),
  compact_mode: z.boolean().optional(),
});

export const updateUserPreferenceAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();

    // Check if user preference exists
    const { data: existingPref } = await client
      .from('user_preferences')
      .select('id')
      .eq('user_id', user.id)
      .single();

    if (existingPref) {
      // Update existing preference
      const { error } = await client
        .from('user_preferences')
        .update({
          ...data,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', user.id);

      if (error) {
        throw error;
      }
    } else {
      // Insert new preference
      const { error } = await client
        .from('user_preferences')
        .insert({
          user_id: user.id,
          ...data,
        });

      if (error) {
        throw error;
      }
    }

    return { success: true };
  },
  {
    auth: true,
    schema: UpdateUserPreferenceSchema,
  }
);