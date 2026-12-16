'use server';

import { z } from 'zod';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

const UpdateDashboardWidgetsSchema = z.object({
  widgets: z.array(
    z.object({
      id: z.string().uuid(),
      widget_id: z.string().uuid(),
      position: z.number().int().min(0),
      size: z.enum(['small', 'medium', 'large', 'full']),
      is_visible: z.boolean(),
      config: z.record(z.any()).optional(),
    })
  ),
});

export const updateDashboardWidgetsAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();

    // Delete existing widget configurations for the user
    const { error: deleteError } = await client
      .from('user_dashboard_widgets')
      .delete()
      .eq('user_id', user.id);

    if (deleteError) {
      throw deleteError;
    }

    // Insert new widget configurations
    if (data.widgets.length > 0) {
      const widgetsToInsert = data.widgets.map(widget => ({
        user_id: user.id,
        widget_id: widget.widget_id,
        position: widget.position,
        size: widget.size,
        is_visible: widget.is_visible,
        config: widget.config || {},
      }));

      const { error: insertError } = await client
        .from('user_dashboard_widgets')
        .insert(widgetsToInsert);

      if (insertError) {
        throw insertError;
      }
    }

    return { success: true };
  },
  {
    auth: true,
    schema: UpdateDashboardWidgetsSchema,
  }
);