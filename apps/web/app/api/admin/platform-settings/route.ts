import { NextResponse } from 'next/server';

import { isSuperAdmin } from '@kit/admin';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

/**
 * Super-admin platform toggles, stored in public.app_config (key/value).
 * Keys MUST match po-assignment-settings.ts (the read side of these flags).
 */
const PO_AUTO_ACCEPT_KEY = 'po_auto_accept_assignment';
const SHIPMENT_AUTO_GENERATE_KEY = 'shipment_auto_generate';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function readFlag(admin: any, key: string, def: boolean): Promise<boolean> {
  const { data } = await admin
    .from('app_config')
    .select('value')
    .eq('key', key)
    .maybeSingle();

  if (data?.value == null) return def;
  return String(data.value).trim().toLowerCase() === 'true';
}

export async function GET() {
  const client = getSupabaseServerClient();

  if (!(await isSuperAdmin(client))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = getSupabaseServerAdminClient() as any;

  return NextResponse.json({
    poAutoAccept: await readFlag(admin, PO_AUTO_ACCEPT_KEY, false),
    shipmentAutoGenerate: await readFlag(admin, SHIPMENT_AUTO_GENERATE_KEY, true),
  });
}

// Updates go through the updatePlatformSettingsAction server action (CSRF-safe);
// this route only serves the GET read for the form's initial load.
