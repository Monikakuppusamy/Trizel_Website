'use server';

import 'server-only';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

// ----------------------------------------------------------------
// Container corrections
// ----------------------------------------------------------------
//
// Uploads are add-only — a re-upload can't fix a wrongly-entered container (it
// would add a second container and leave the wrong one in place). These actions
// are the explicit correction path from the shipment detail page.

// ----------------------------------------------------------------
// renameShipmentContainerAction
// ----------------------------------------------------------------
//
// Corrects a container number. Managing parties (shipper or linked LSP) may
// rename; cancelled shipments are read-only. The denormalized
// shipments.container_number ("first container" fallback) is kept in sync.

const RenameContainerSchema = z.object({
  accountId: z.string().uuid(),
  containerId: z.string().uuid(),
  // shipment_containers.container_number is varchar(20) NOT NULL.
  newContainerNumber: z.string().trim().min(1, 'Container number is required').max(20),
  reason: z.string().trim().max(500).optional(),
});

export const renameShipmentContainerAction = enhanceAction(
  async function (data, user) {
    const { containerId, newContainerNumber, reason } = data;

    const client = getSupabaseServerClient();

    const { data: container, error: containerError } = await client
      .from('shipment_containers')
      .select('id, shipment_id, account_id, container_number')
      .eq('id', containerId)
      .single();

    if (containerError || !container) {
      throw new Error(`Container not found: ${containerId}`);
    }

    // Managing party + not-cancelled guard (same RPC as milestone edits).
    const { data: canManage } = await client.rpc('is_shipment_manageable', {
      p_shipment_id: container.shipment_id,
    });
    if (!canManage) {
      throw new Error(
        'You do not have permission to edit this container, or the shipment has been cancelled',
      );
    }

    const oldNumber = container.container_number;

    // No-op if unchanged.
    if (oldNumber === newContainerNumber) {
      return { success: true, noChange: true };
    }

    // Reject a duplicate within the same shipment (containers are a set per HBL).
    const { data: dupe } = await client
      .from('shipment_containers')
      .select('id')
      .eq('shipment_id', container.shipment_id)
      .eq('container_number', newContainerNumber)
      .neq('id', containerId)
      .maybeSingle();

    if (dupe) {
      throw new Error(
        `Container "${newContainerNumber}" already exists on this shipment`,
      );
    }

    const { error: updateError } = await client
      .from('shipment_containers')
      .update({ container_number: newContainerNumber })
      .eq('id', containerId);

    if (updateError) {
      throw new Error(`Failed to rename container: ${updateError.message}`);
    }

    // Keep the denormalized shipments.container_number ("first container"
    // fallback) in sync when it pointed at the old value.
    const { data: shipment } = await client
      .from('shipments')
      .select('account_id, container_number')
      .eq('id', container.shipment_id)
      .single();
    const ownerAccountId = (shipment?.account_id ?? container.account_id) as string;
    if (shipment?.container_number === oldNumber) {
      await client
        .from('shipments')
        .update({ container_number: newContainerNumber })
        .eq('id', container.shipment_id);
    }

    // Audit under the shipment owner account so both parties see it.
    await client.from('shipment_audit_log').insert({
      shipment_id: container.shipment_id,
      account_id: ownerAccountId,
      field_name: 'container.container_number',
      old_value: oldNumber,
      new_value: newContainerNumber,
      change_source: 'manual',
      changed_by: user.id,
      reason: reason && reason.length > 0 ? reason : null,
    });

    revalidatePath(`/home/[account]/shipments/${container.shipment_id}`, 'page');
    revalidatePath(`/home/[account]/shipments/container/${containerId}`, 'page');

    return { success: true, oldNumber, newNumber: newContainerNumber };
  },
  {
    auth: true,
    schema: RenameContainerSchema,
  },
);

// ----------------------------------------------------------------
// deleteShipmentContainerAction
// ----------------------------------------------------------------
//
// Removes a wrongly-added container. Stricter than rename: the RLS delete policy
// on shipment_containers requires shipments.admin OR account owner, so this is
// gated to owner-side admins/owners. Cancelled shipments stay read-only. If the
// removed container was the denormalized shipments.container_number, it's
// repointed to a remaining container (or cleared).

const DeleteContainerSchema = z.object({
  accountId: z.string().uuid(),
  containerId: z.string().uuid(),
  reason: z.string().trim().max(500).optional(),
});

export const deleteShipmentContainerAction = enhanceAction(
  async function (data, user) {
    const { containerId, reason } = data;

    const client = getSupabaseServerClient();

    const { data: container, error: containerError } = await client
      .from('shipment_containers')
      .select('id, shipment_id, account_id, container_number')
      .eq('id', containerId)
      .single();

    if (containerError || !container) {
      throw new Error(`Container not found: ${containerId}`);
    }

    const { data: shipment } = await client
      .from('shipments')
      .select('account_id, status, container_number')
      .eq('id', container.shipment_id)
      .single();

    if (shipment?.status === 'cancelled') {
      throw new Error('This shipment has been cancelled and is read-only');
    }

    const ownerAccountId = (shipment?.account_id ?? container.account_id) as string;

    // Delete is admin/owner only (mirrors the shipment_containers_delete RLS).
    const { data: isAdmin } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: ownerAccountId,
      permission_name: 'shipments.admin',
    });
    const { data: isOwner } = await client.rpc('is_account_owner', {
      account_id: ownerAccountId,
    });
    if (!isAdmin && !isOwner) {
      throw new Error('Only an account owner or admin can remove a container');
    }

    const { error: deleteError } = await client
      .from('shipment_containers')
      .delete()
      .eq('id', containerId);

    if (deleteError) {
      throw new Error(`Failed to remove container: ${deleteError.message}`);
    }

    // Repoint the denormalized shipments.container_number if it referenced the
    // removed one — otherwise the detail view's "no child containers" fallback
    // would resurrect it as a ghost row.
    if (shipment?.container_number === container.container_number) {
      const { data: remaining } = await client
        .from('shipment_containers')
        .select('container_number')
        .eq('shipment_id', container.shipment_id)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      await client
        .from('shipments')
        .update({ container_number: remaining?.container_number ?? null })
        .eq('id', container.shipment_id);
    }

    await client.from('shipment_audit_log').insert({
      shipment_id: container.shipment_id,
      account_id: ownerAccountId,
      field_name: 'container.removed',
      old_value: container.container_number,
      new_value: null,
      change_source: 'manual',
      changed_by: user.id,
      reason: reason && reason.length > 0 ? reason : null,
    });

    revalidatePath(`/home/[account]/shipments/${container.shipment_id}`, 'page');

    return { success: true, removed: container.container_number };
  },
  {
    auth: true,
    schema: DeleteContainerSchema,
  },
);
