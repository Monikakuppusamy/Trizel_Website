'use server';

import 'server-only';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { z } from 'zod';

// ----------------------------------------------------------------
// Schemas
// ----------------------------------------------------------------

const FetchLspHblsSchema = z.object({
  accountId: z.string().uuid(),
});

const FetchLspContainersSchema = z.object({
  accountId: z.string().uuid(),
  shipmentId: z.string().uuid(),
});

// ----------------------------------------------------------------
// fetchLspHblsAction
// ----------------------------------------------------------------

/**
 * Fetch the LSP's assigned HBLs (shipments) for the entity selector dropdown.
 *
 * RLS on the shipments table handles account scoping automatically — only
 * records belonging to the authenticated user's account are returned.
 */
export const fetchLspHblsAction = enhanceAction(
  async function (data, user) {
    const logger = await getLogger();
    const ctx = { name: 'fetch-lsp-hbls', userId: user.id, accountId: data.accountId };

    logger.info(ctx, 'Fetching LSP HBLs');

    const client = getSupabaseServerClient();

    const { data: shipments, error } = await client
      .from('shipments')
      .select('id, shipment_number, po_number')
      .eq('account_id', data.accountId)
      .order('created_at', { ascending: false });

    if (error) {
      logger.error({ ...ctx, error }, 'Failed to fetch LSP HBLs');
      throw new Error('Failed to fetch HBLs');
    }

    logger.info({ ...ctx, count: shipments.length }, 'LSP HBLs fetched successfully');

    return shipments.map((s) => ({
      id: s.id,
      label: `${s.shipment_number ?? 'N/A'} (${s.po_number})`,
    }));
  },
  {
    auth: true,
    schema: FetchLspHblsSchema,
  },
);

// ----------------------------------------------------------------
// fetchLspContainersAction
// ----------------------------------------------------------------

/**
 * Fetch containers for a given HBL (shipment) for the second-step dropdown.
 *
 * RLS on the shipment_containers table handles account scoping automatically.
 */
export const fetchLspContainersAction = enhanceAction(
  async function (data, user) {
    const logger = await getLogger();
    const ctx = {
      name: 'fetch-lsp-containers',
      userId: user.id,
      accountId: data.accountId,
      shipmentId: data.shipmentId,
    };

    logger.info(ctx, 'Fetching LSP containers for shipment');

    const client = getSupabaseServerClient();

    const { data: containers, error } = await client
      .from('shipment_containers')
      .select('id, container_number, container_type')
      .eq('account_id', data.accountId)
      .eq('shipment_id', data.shipmentId)
      .order('container_number');

    if (error) {
      logger.error({ ...ctx, error }, 'Failed to fetch LSP containers');
      throw new Error('Failed to fetch containers');
    }

    logger.info({ ...ctx, count: containers.length }, 'LSP containers fetched successfully');

    return containers.map((c) => ({
      id: c.id,
      label: `${c.container_number}${c.container_type ? ` (${c.container_type})` : ''}`,
    }));
  },
  {
    auth: true,
    schema: FetchLspContainersSchema,
  },
);
