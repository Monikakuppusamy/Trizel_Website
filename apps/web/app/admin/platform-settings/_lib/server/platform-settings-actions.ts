'use server';

import 'server-only';

import { z } from 'zod';

import { isSuperAdmin } from '@kit/admin';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

// Keys must match po-assignment-settings.ts (the read side of these flags).
const PO_AUTO_ACCEPT_KEY = 'po_auto_accept_assignment';
const SHIPMENT_AUTO_GENERATE_KEY = 'shipment_auto_generate';

const UpdatePlatformSettingsSchema = z.object({
  poAutoAccept: z.boolean().optional(),
  shipmentAutoGenerate: z.boolean().optional(),
});

/**
 * Super-admin update of the platform assignment toggles (app_config).
 * A server action (not a fetch route) so CSRF protection is handled by the
 * framework — the proxy exempts server actions from the edge CSRF check.
 */
export const updatePlatformSettingsAction = enhanceAction(
  async function (data) {
    const client = getSupabaseServerClient();

    if (!(await isSuperAdmin(client))) {
      return { success: false as const, error: 'Unauthorized' };
    }

    const updates: Array<{ key: string; value: string }> = [];
    if (typeof data.poAutoAccept === 'boolean') {
      updates.push({ key: PO_AUTO_ACCEPT_KEY, value: String(data.poAutoAccept) });
    }
    if (typeof data.shipmentAutoGenerate === 'boolean') {
      updates.push({
        key: SHIPMENT_AUTO_GENERATE_KEY,
        value: String(data.shipmentAutoGenerate),
      });
    }

    if (updates.length === 0) {
      return { success: false as const, error: 'No settings provided' };
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const admin = getSupabaseServerAdminClient() as any;

    for (const u of updates) {
      const { error } = await admin
        .from('app_config')
        .upsert(
          { key: u.key, value: u.value, updated_at: new Date().toISOString() },
          { onConflict: 'key' },
        );

      if (error) {
        return { success: false as const, error: error.message };
      }
    }

    return { success: true as const };
  },
  {
    auth: true,
    schema: UpdatePlatformSettingsSchema,
  },
);
