'use server';

import { revalidatePath } from 'next/cache';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { ResolvePoMappingSchema } from '../schemas/mapping.schema';

/**
 * Phase 46 Plan 03 (POOPT-MAP-03..05) — manual PO ↔ shipment mapping resolver.
 *
 * Thin server-action wrapper around the SECURITY DEFINER PG function
 * `public.resolve_po_mapping(p_account_id, p_shipment_id, p_purchase_order_id)`
 * authored in plan 46-01 and exposed to the typed client via the typegen run
 * in plan 46-02.
 *
 * Security model: the PG function performs the real authorization gate
 * (`shipments.manage` on `p_account_id`) inside its first executable
 * statement. This layer only validates input shape (3 UUIDs) and invalidates
 * Next.js route caches on success.
 */

export const resolvePoMapping = enhanceAction(
  async function (data, user) {
    const logger = await getLogger();
    const ctx = {
      name: 'shipments.mapping.resolvePoMapping',
      userId: user.id,
      accountId: data.accountId,
      shipmentId: data.shipmentId,
      purchaseOrderId: data.purchaseOrderId,
    };

    logger.info(ctx, 'Resolving PO mapping for shipment');

    const client = getSupabaseServerClient();
    const { error } = await client.rpc('resolve_po_mapping', {
      p_account_id: data.accountId,
      p_shipment_id: data.shipmentId,
      p_purchase_order_id: data.purchaseOrderId,
    });

    if (error) {
      logger.error({ ...ctx, error }, 'resolve_po_mapping RPC failed');
      throw error;
    }

    // Literal `[account]` bracket form per CONTEXT D-17 / RESEARCH callout #3
    // (canonical convention in mbl-actions.ts:99,136,169,202).
    revalidatePath('/home/[account]/shipments/unmatched-pos', 'page');
    revalidatePath('/home/[account]/shipments', 'page');

    logger.info(ctx, 'PO mapping resolved');

    return { success: true as const };
  },
  { auth: true, schema: ResolvePoMappingSchema },
);
