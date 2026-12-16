'use server';

import 'server-only';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

export interface EtaHistoryEntry {
  id: string;
  fieldName: string;
  previousValue: string | null;
  newValue: string;
  isInitial: boolean;
  changedByName: string | null;
  changeSource: 'manual' | 'template' | 'system';
  createdAt: string;
}

// ----------------------------------------------------------------
// updateContainerMilestoneAction
// ----------------------------------------------------------------

const VALID_CONTAINER_FIELDS = [
  'empty_pickup_date',
  'container_loading_date',
  'gate_in_date',
] as const;

const UpdateContainerMilestoneSchema = z.object({
  accountId: z.string().uuid(),
  containerId: z.string().uuid(),
  field: z.enum(VALID_CONTAINER_FIELDS),
  newValue: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD'),
  reason: z.string().min(10, 'Reason must be at least 10 characters'),
});

export const updateContainerMilestoneAction = enhanceAction(
  async function (data, user) {
    const { containerId, field, newValue, reason } = data;

    const client = getSupabaseServerClient();

    // Fetch current container by id (RLS party policy enforces access — Model 2).
    const { data: container, error: containerError } = await client
      .from('shipment_containers')
      .select('id, shipment_id, account_id, empty_pickup_date, container_loading_date, gate_in_date')
      .eq('id', containerId)
      .single();

    if (containerError || !container) {
      throw new Error(`Container not found: ${containerId}`);
    }

    // Authorize as a MANAGING party of the parent shipment (shipper or linked
    // LSP) AND reject voided (cancelled) shipments — read-only for everyone
    // (Section 6). The audit write below targets a child table, so guard here.
    const { data: shipment } = await client
      .from('shipments')
      .select('account_id')
      .eq('id', container.shipment_id)
      .single();
    const ownerAccountId = (shipment?.account_id ?? container.account_id) as string;
    const { data: canManage } = await client.rpc('is_shipment_manageable', {
      p_shipment_id: container.shipment_id,
    });
    if (!canManage) {
      throw new Error(
        'You do not have permission to update this container, or the shipment has been cancelled',
      );
    }

    const currentValue = (container as Record<string, unknown>)[field] as string | null;

    // No-op if unchanged
    if (currentValue === newValue) {
      return { success: true, noChange: true };
    }

    // Update the container milestone field (RLS update party policy enforces).
    const { error: updateError } = await client
      .from('shipment_containers')
      .update({ [field]: newValue })
      .eq('id', containerId);

    if (updateError) {
      throw new Error(`Failed to update container milestone: ${updateError.message}`);
    }

    // Insert audit log under the shipment owner account so both parties see it.
    await client.from('shipment_audit_log').insert({
      shipment_id: container.shipment_id,
      account_id: ownerAccountId,
      field_name: `container.${field}`,
      old_value: currentValue,
      new_value: newValue,
      change_source: 'manual',
      changed_by: user.id,
      reason,
    });

    // Revalidate container detail page
    revalidatePath(`/home/[account]/shipments/container/${containerId}`, 'page');

    return { success: true, updatedField: field, newValue };
  },
  {
    auth: true,
    schema: UpdateContainerMilestoneSchema,
  },
);

// ----------------------------------------------------------------
// fetchContainerEtaHistoryAction
// ----------------------------------------------------------------

const FetchContainerEtaHistorySchema = z.object({
  shipmentId: z.string().uuid(),
  accountId: z.string().uuid(),
});

/**
 * Fetch ETA history for the parent shipment of a container.
 * ETA history is tracked at the shipment (HBL) level, not container level.
 */
export const fetchContainerEtaHistoryAction = enhanceAction(
  async function (data): Promise<EtaHistoryEntry[]> {
    const { shipmentId } = data;

    const client = getSupabaseServerClient();

    const { data: rows, error } = await client
      .from('shipment_eta_history')
      .select(
        'id, field_name, previous_value, new_value, is_initial, changed_by, change_source, created_at',
      )
      .eq('shipment_id', shipmentId)
      // RLS party SELECT policy on shipment_eta_history enforces access (Model 2)
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(`Failed to fetch ETA history: ${error.message}`);
    }

    // Resolve user names
    const userIds = [
      ...new Set((rows ?? []).map((r) => r.changed_by).filter(Boolean) as string[]),
    ];

    let nameMap: Record<string, string> = {};
    if (userIds.length > 0) {
      const { data: accounts } = await client
        .from('accounts')
        .select('id, name')
        .in('id', userIds);

      if (accounts) {
        nameMap = Object.fromEntries(accounts.map((a) => [a.id, a.name]));
      }
    }

    return (rows ?? []).map((row) => ({
      id: row.id,
      fieldName: row.field_name ?? '',
      previousValue: row.previous_value ?? null,
      newValue: row.new_value,
      isInitial: row.is_initial ?? false,
      changedByName: row.changed_by ? (nameMap[row.changed_by] ?? null) : null,
      changeSource: (row.change_source as 'manual' | 'template' | 'system') ?? 'manual',
      createdAt: row.created_at ?? '',
    }));
  },
  {
    auth: true,
    schema: FetchContainerEtaHistorySchema,
  },
);
