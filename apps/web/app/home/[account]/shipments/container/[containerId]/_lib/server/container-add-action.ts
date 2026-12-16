'use server';

import 'server-only';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

// ----------------------------------------------------------------
// addShipmentContainerAction
// ----------------------------------------------------------------
//
// Adds a container directly to an existing shipment (uploads only add the
// containers present in the CSV). Manager-gated; cancelled shipments are
// read-only. Mirrors the shipment_containers_insert RLS (can_manage_shipments).

const AddContainerSchema = z.object({
  accountId: z.string().uuid(),
  shipmentId: z.string().uuid(),
  // shipment_containers.container_number is varchar(20) NOT NULL.
  containerNumber: z.string().trim().min(1, 'Container number is required').max(20),
  reason: z.string().trim().max(500).optional(),
});

export const addShipmentContainerAction = enhanceAction(
  async function (data, user) {
    const { shipmentId, containerNumber, reason } = data;

    const client = getSupabaseServerClient();

    // Managing party + not-cancelled guard.
    const { data: canManage } = await client.rpc('is_shipment_manageable', {
      p_shipment_id: shipmentId,
    });
    if (!canManage) {
      throw new Error(
        'You do not have permission to add a container, or the shipment has been cancelled',
      );
    }

    const { data: shipment, error: shipmentError } = await client
      .from('shipments')
      .select('account_id, container_number')
      .eq('id', shipmentId)
      .single();

    if (shipmentError || !shipment) {
      throw new Error(`Shipment not found: ${shipmentId}`);
    }
    const ownerAccountId = shipment.account_id as string;

    // Existing child containers — used to reject duplicates and to detect the
    // "legacy denormalized only" case below.
    const { data: existing } = await client
      .from('shipment_containers')
      .select('id, container_number')
      .eq('shipment_id', shipmentId);

    const childRows = existing ?? [];
    if (childRows.some((c) => c.container_number === containerNumber)) {
      throw new Error(
        `Container "${containerNumber}" already exists on this shipment`,
      );
    }

    // Legacy fallback: a shipment can carry a denormalized
    // shipments.container_number with no child rows (the detail page synthesizes
    // a "legacy-…" container for it). Adding a real child stops that synthesis,
    // so materialize the denormalized value as a real row first — otherwise it
    // would silently disappear from the detail view.
    if (
      childRows.length === 0 &&
      shipment.container_number &&
      shipment.container_number !== containerNumber
    ) {
      await client.from('shipment_containers').insert({
        account_id: ownerAccountId,
        shipment_id: shipmentId,
        container_number: shipment.container_number,
      });
    }

    const { error: insertError } = await client
      .from('shipment_containers')
      .insert({
        account_id: ownerAccountId,
        shipment_id: shipmentId,
        container_number: containerNumber,
      });

    if (insertError) {
      throw new Error(`Failed to add container: ${insertError.message}`);
    }

    // Keep the denormalized shipments.container_number ("first container"
    // fallback the list/dashboard read) populated when it was empty.
    if (!shipment.container_number) {
      await client
        .from('shipments')
        .update({ container_number: containerNumber })
        .eq('id', shipmentId);
    }

    await client.from('shipment_audit_log').insert({
      shipment_id: shipmentId,
      account_id: ownerAccountId,
      field_name: 'container.added',
      old_value: null,
      new_value: containerNumber,
      change_source: 'manual',
      changed_by: user.id,
      reason: reason && reason.length > 0 ? reason : null,
    });

    revalidatePath(`/home/[account]/shipments/${shipmentId}`, 'page');

    return { success: true, added: containerNumber };
  },
  {
    auth: true,
    schema: AddContainerSchema,
  },
);
