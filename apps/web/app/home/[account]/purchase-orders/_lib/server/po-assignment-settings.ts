import 'server-only';

import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

/**
 * Platform-level toggles for the PO → LSP assignment workflow, stored as
 * key/value rows in `public.app_config`. Super-admin controlled (toggle via the
 * admin DB / a forthcoming admin settings UI). Read with the admin client since
 * app_config is not exposed to tenant users.
 *
 * Two INDEPENDENT switches (per requirement — separate PO vs shipment module):
 *  - po_auto_accept_assignment (default false): when ON, a PO assigned to an LSP
 *    is auto-accepted (status 'accepted') instead of waiting for the LSP to
 *    accept. Because the LSP-accept step is what creates the draft shipment,
 *    auto-accept therefore also means no shipment is auto-created.
 *  - shipment_auto_generate (default true): when an LSP MANUALLY accepts a PO,
 *    controls whether a draft shipment is auto-created. OFF = no auto shipment.
 */
export const PO_AUTO_ACCEPT_KEY = 'po_auto_accept_assignment';
export const SHIPMENT_AUTO_GENERATE_KEY = 'shipment_auto_generate';

async function readBooleanFlag(key: string, defaultValue: boolean): Promise<boolean> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const admin = getSupabaseServerAdminClient() as any;
    const { data } = await admin
      .from('app_config')
      .select('value')
      .eq('key', key)
      .maybeSingle();

    if (data?.value == null) return defaultValue;
    return String(data.value).trim().toLowerCase() === 'true';
  } catch {
    // Config read must never break the assignment flow — fall back to default.
    return defaultValue;
  }
}

/** PO module: auto-accept PO assignments on the LSP side. Default OFF. */
export function isPoAutoAcceptEnabled(): Promise<boolean> {
  return readBooleanFlag(PO_AUTO_ACCEPT_KEY, false);
}

/** Shipment module: auto-create a draft shipment when a PO is accepted. Default ON. */
export function isShipmentAutoGenerateEnabled(): Promise<boolean> {
  return readBooleanFlag(SHIPMENT_AUTO_GENERATE_KEY, true);
}
