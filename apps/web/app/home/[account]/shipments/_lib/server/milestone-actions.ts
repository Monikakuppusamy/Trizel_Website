'use server';

import 'server-only';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { MILESTONES_CONFIG } from '~/home/[account]/shipments/[shipmentId]/_lib/server/shipment-detail-queries';
import { recalculateShipmentRisk } from './risk-engine';

// ----------------------------------------------------------------
// Schema
// ----------------------------------------------------------------

const UpdateMilestoneSchema = z.object({
  accountId: z.string().uuid(),
  shipmentId: z.string().uuid(),
  field: z.string(), // milestone field name from MILESTONES_CONFIG keys
  newValue: z.string(), // ISO date string YYYY-MM-DD
  reason: z.string().min(10, 'Reason must be at least 10 characters'), // BR-09
});

// ----------------------------------------------------------------
// Helper: Phase/Status auto-calculation
// ----------------------------------------------------------------

type ShipmentPhase = 'origin' | 'in_transit' | 'final_mile';
type ShipmentStatus =
  | 'created'
  | 'booked'
  | 'in_transit'
  | 'arrived'
  | 'customs'
  | 'delivered'
  | 'completed';

function calculatePhaseAndStatus(
  shipmentFields: Record<string, string | null>,
): { phase: ShipmentPhase; status: ShipmentStatus } {
  // Phase calculation
  let phase: ShipmentPhase = 'origin';
  if (shipmentFields['ata']) {
    phase = 'final_mile';
  } else if (shipmentFields['atd']) {
    phase = 'in_transit';
  }

  // Status calculation — cascade from most-advanced milestone set
  // Default to 'created' (never 'draft' — not a valid DB enum value)
  let status: ShipmentStatus = 'created';
  if (shipmentFields['empty_return_date']) {
    status = 'completed';
  } else if (shipmentFields['actual_delivery_date']) {
    status = 'delivered';
  } else if (shipmentFields['customs_clearance_date']) {
    status = 'customs';
  } else if (shipmentFields['ata']) {
    status = 'arrived';
  } else if (shipmentFields['atd']) {
    status = 'in_transit';
  } else if (shipmentFields['booking_date']) {
    status = 'booked';
  }

  return { phase, status };
}

// ----------------------------------------------------------------
// updateMilestone action
// ----------------------------------------------------------------

const VALID_MILESTONE_KEYS = new Set(
  MILESTONES_CONFIG.map((m) => m.key as string),
);

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const updateMilestone = enhanceAction(
  async function (
    data,
    user,
  ): Promise<{ success: true; updatedField: string; newValue: string } | { success: true; noChange: boolean }> {
    const { accountId, shipmentId, field, newValue, reason } = data;

    const client = getSupabaseServerClient();

    // 1. Fail-fast account access check
    const { data: account, error: accountError } = await client
      .from('accounts')
      .select('id')
      .eq('id', accountId)
      .single();

    if (accountError || !account) {
      throw new Error('Account not found or access denied');
    }

    // 2. Fetch current shipment by id — the shipments RLS party policy ensures
    //    only the shipment's shipper or linked LSP can read it (Model 2).
    const { data: shipment, error: shipmentError } = await client
      .from('shipments')
      .select('*')
      .eq('id', shipmentId)
      .single();

    if (shipmentError || !shipment) {
      throw new Error(`Shipment not found: ${shipmentId}`);
    }

    // The shipment's owning account. Child rows (history/audit) and the update
    // target are written under this account so the timeline stays complete for
    // both parties, whichever party is acting.
    const ownerAccountId = shipment.account_id as string;

    // 2b. Authorize the acting user as a managing party AND reject voided
    //     (cancelled) shipments — read-only for everyone (Section 6). The child
    //     audit/eta writes below target other tables, so this upfront guard
    //     prevents partial writes; the shipments BEFORE UPDATE trigger is the
    //     final hard backstop.
    const { data: canManage } = await client.rpc('is_shipment_manageable', {
      p_shipment_id: shipmentId,
    });
    if (!canManage) {
      throw new Error(
        'You do not have permission to update this shipment, or it has been cancelled',
      );
    }

    // 3. Get current value of the field being edited
    const currentValue = (shipment as Record<string, unknown>)[field] as string | null;

    // 4. If new value equals current value, return early
    if (currentValue === newValue) {
      return { success: true, noChange: true };
    }

    // 5. Validate field is a valid milestone key
    if (!VALID_MILESTONE_KEYS.has(field)) {
      throw new Error(`Invalid milestone field: ${field}`);
    }

    // 6. Validate newValue is a valid date format YYYY-MM-DD
    if (!DATE_REGEX.test(newValue)) {
      throw new Error('Invalid date format — expected YYYY-MM-DD');
    }

    // 7. BR-13/BR-14: ETD/ETA versioning
    if (field === 'etd' || field === 'eta') {
      const { data: existingHistory } = await client
        .from('shipment_eta_history')
        .select('id')
        .eq('shipment_id', shipmentId)
        .eq('field_name', field)
        .limit(1);

      const isInitial = !existingHistory || existingHistory.length === 0;

      await client.from('shipment_eta_history').insert({
        shipment_id: shipmentId,
        account_id: ownerAccountId,
        field_name: field,
        previous_value: isInitial ? null : currentValue,
        new_value: newValue,
        is_initial: isInitial,
        change_source: 'manual',
        changed_by: user.id,
      });
    }

    // 8. BR-10: Insert into shipment_audit_log
    await client.from('shipment_audit_log').insert({
      shipment_id: shipmentId,
      account_id: ownerAccountId,
      field_name: field,
      old_value: currentValue,
      new_value: newValue,
      change_source: 'manual',
      changed_by: user.id,
      reason,
    });

    // 9. Build merged milestone fields for phase/status calculation
    const milestoneFields: Record<string, string | null> = {};
    for (const m of MILESTONES_CONFIG) {
      const key = m.key as string;
      milestoneFields[key] = key === field ? newValue : ((shipment as Record<string, unknown>)[key] as string | null) ?? null;
    }

    // 10. Auto-recalculate phase and status
    const { phase, status } = calculatePhaseAndStatus(milestoneFields);

    // 9. Update shipment record
    // Editing target_delivery_date directly marks it 'manual' so BR-03
    // (recalculateShipmentRisk, called right below) doesn't overwrite this
    // edit back to the system-calculated value.
    const updatePayload: Record<string, unknown> = {
      [field]: newValue,
      phase,
      status,
      updated_by: user.id,
    };
    if (field === 'target_delivery_date') {
      updatePayload.target_delivery_date_source = 'manual';
    }

    const { error: updateError } = await client
      .from('shipments')
      .update(updatePayload)
      .eq('id', shipmentId)
      .eq('account_id', ownerAccountId);

    if (updateError) {
      throw new Error(`Failed to update milestone: ${updateError.message}`);
    }

    // BR-03/BR-05/BR-06: Recalculate risk after milestone change
    await recalculateShipmentRisk(client, shipmentId, ownerAccountId);

    // 11. Revalidate the shipment detail and list pages
    revalidatePath(`/home/[account]/shipments/${shipmentId}`, 'page');
    revalidatePath('/home/[account]/shipments', 'page');

    // 12. Return success
    return { success: true, updatedField: field, newValue };
  },
  {
    auth: true,
    schema: UpdateMilestoneSchema,
  },
);
