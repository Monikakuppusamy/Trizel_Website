import 'server-only';

import { SupabaseClient } from '@supabase/supabase-js';

import { type KeysetQuery, fetchAllRows } from '~/lib/server/fetch-all-rows';

// ----------------------------------------------------------------
// Date helpers
// ----------------------------------------------------------------

/**
 * Add days to a YYYY-MM-DD date string.
 * Uses 'T00:00:00' to avoid UTC timezone-shifted date parsing.
 */
function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + days);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Subtract days from a YYYY-MM-DD date string.
 */
function subtractDays(dateStr: string, days: number): string {
  return addDays(dateStr, -days);
}

/**
 * Get today's date as a YYYY-MM-DD string.
 */
function todayString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// daysBetween() was only used by the now-commented-out BR-05 block below
// (see computeRiskState). Left here, commented out, in case BR-05/BR-06
// are ever restored.
//
// /**
//  * Whole-day difference between two YYYY-MM-DD date strings (to - from).
//  */
// function daysBetween(fromDateStr: string, toDateStr: string): number {
//   const from = new Date(fromDateStr + 'T00:00:00');
//   const to = new Date(toDateStr + 'T00:00:00');
//   return Math.round((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24));
// }

// ----------------------------------------------------------------
// Risk calculation result type
// ----------------------------------------------------------------

export interface RiskCalculationResult {
  isAtRisk: boolean;
  riskReason: string | null;
  targetDeliveryDate: string | null;
}

interface RiskLeadTimeConfig {
  origin_days: number;
  p2p_days: number | null;
  destination_days: number;
  risk_threshold_days: number;
}

interface RiskShipmentInput {
  orderPlacementDate: string | null;
  eta: string | null;
  status: string;
}

/**
 * Pure risk-state calculation shared by recalculateShipmentRisk (single shipment)
 * and batchRecalculateAccountRisk (whole account), so the two never drift.
 *
 * Business rules:
 *   - BR-03: target_delivery_date = order_placement_date + origin_days + p2p_days + destination_days
 *   - BR-05/BR-06 (at-risk / delayed determination): COMMENTED OUT below. The
 *     shipments list (table At Risk column, KPIs, tabs, sort) no longer reads
 *     isAtRisk/riskReason — it computes a live tier directly from ETA vs
 *     target_delivery_date instead. See computeAtRiskTier() in shipment-utils.ts.
 *     BR-03 stays active: target_delivery_date is still the input the new
 *     calculation needs, and other pages (hierarchy view, MBL detail, shipment
 *     exports) still read is_at_risk/risk_reason from the DB — they'll simply
 *     stop seeing anything flagged at-risk now that this always resolves false/null.
 */
function computeRiskState(
  shipment: RiskShipmentInput,
  config: RiskLeadTimeConfig,
  // Only used by the now-commented-out BR-06 block below; kept in the
  // signature (call sites still pass todayString()) for a clean restore.
  _today: string,
): RiskCalculationResult {
  // BR-03 — target delivery date
  let targetDeliveryDate: string | null = null;

  if (shipment.orderPlacementDate) {
    const totalDays =
      config.origin_days + (config.p2p_days ?? 0) + config.destination_days;
    targetDeliveryDate = addDays(shipment.orderPlacementDate, totalDays);
  }

  // notDeliveredOrCompleted was only used by the now-commented-out BR-05/BR-06
  // blocks below.
  // const notDeliveredOrCompleted =
  //   shipment.status !== 'delivered' && shipment.status !== 'completed';

  const isAtRisk = false;
  const riskReason: string | null = null;

  // BR-05/BR-06 — commented out (see function doc comment above).
  //
  // // BR-05 — At-risk check. Skipped once delivered/completed: a finished
  // // shipment can't retroactively become "at risk" just because its ETA once
  // // sat inside the risk window.
  // if (shipment.eta && targetDeliveryDate && notDeliveredOrCompleted) {
  //   // BR-05: at-risk if ETA is more than risk_threshold_days past the target delivery date.
  //   // thresholdDate = target + threshold (e.g. target + 7 days).
  //   // Only shipments whose ETA lands ON or AFTER that extended date are flagged.
  //   const thresholdDate = addDays(targetDeliveryDate, config.risk_threshold_days);
  //
  //   if (shipment.eta >= thresholdDate) {
  //     isAtRisk = true;
  //
  //     const gapDays = daysBetween(targetDeliveryDate, shipment.eta);
  //     riskReason = `ETA (${shipment.eta}) is ${gapDays} days past target delivery (${targetDeliveryDate}), exceeding the ${config.risk_threshold_days}-day threshold`;
  //   }
  // }
  //
  // // BR-06 — Delayed check (takes priority over at-risk)
  // if (targetDeliveryDate && notDeliveredOrCompleted && today > targetDeliveryDate) {
  //   isAtRisk = true;
  //   riskReason = `DELAYED: Target delivery date (${targetDeliveryDate}) has passed`;
  // }
  //
  // if (!isAtRisk) {
  //   riskReason = null;
  // }

  return { isAtRisk, riskReason, targetDeliveryDate };
}

// ----------------------------------------------------------------
// recalculateShipmentRisk — single shipment risk recalculation
// ----------------------------------------------------------------

/**
 * Recalculates risk status and target delivery date for a single shipment.
 *
 * Business rules:
 *   - BR-03: Auto-calculate target_delivery_date from order_placement_date + config days
 *   - BR-05: At-risk if ETA is within risk_threshold_days of target_delivery_date
 *   - BR-06: Delayed if today > target_delivery_date AND status not delivered/completed
 *
 * Logs system-generated risk flag changes to shipment_audit_log.
 *
 * @param client - Supabase client (passed in to allow caller to reuse across multiple calls)
 * @param shipmentId - UUID of shipment to recalculate
 * @param accountId - UUID of account (for RLS + config lookup)
 */
export async function recalculateShipmentRisk(
  client: SupabaseClient,
  shipmentId: string,
  accountId: string,
): Promise<RiskCalculationResult> {
  // 1. Fetch the shipment record
  const { data: shipment, error: shipmentError } = await client
    .from('shipments')
    .select(
      'id, order_placement_date, eta, target_delivery_date, target_delivery_date_source, status, is_at_risk, risk_reason',
    )
    .eq('id', shipmentId)
    .eq('account_id', accountId)
    .single();

  if (shipmentError || !shipment) {
    throw new Error(`Shipment not found: ${shipmentId}`);
  }

  // 2. Fetch the account's lead time config (maybeSingle — may not exist yet)
  const { data: config, error: configError } = await client
    .from('shipment_lead_time_config')
    .select('*')
    .eq('account_id', accountId)
    .maybeSingle();

  if (configError) {
    throw configError;
  }

  // If no config exists yet, return early — defaults are created on first settings access
  if (!config) {
    return {
      isAtRisk: shipment.is_at_risk,
      riskReason: shipment.risk_reason,
      targetDeliveryDate: shipment.target_delivery_date,
    };
  }

  // 3-5. BR-03/BR-05/BR-06 — shared pure calculation (see computeRiskState)
  const { isAtRisk, riskReason, targetDeliveryDate } = computeRiskState(
    {
      orderPlacementDate: shipment.order_placement_date,
      eta: shipment.eta,
      status: shipment.status,
    },
    config,
    todayString(),
  );

  // A target_delivery_date that was set manually (single milestone edit) or
  // via the bulk Target Delivery Date upload is protected from BR-03 —
  // otherwise this recalculation (which runs after nearly every shipment
  // mutation) would silently overwrite it back to the formula value.
  const hasManualTarget = shipment.target_delivery_date_source !== 'system';
  const newTargetDeliveryDate = hasManualTarget
    ? shipment.target_delivery_date
    : (targetDeliveryDate ?? shipment.target_delivery_date);

  // 7. Log if is_at_risk changed
  const previousIsAtRisk = shipment.is_at_risk;
  if (isAtRisk !== previousIsAtRisk) {
    await client.from('shipment_audit_log').insert({
      account_id: accountId,
      shipment_id: shipmentId,
      field_name: 'is_at_risk',
      old_value: String(previousIsAtRisk),
      new_value: String(isAtRisk),
      changed_by: null,
      change_source: 'system',
      reason: riskReason ?? 'Risk cleared',
    });
  }

  // 8. Update shipment
  const updatePayload: Record<string, unknown> = {
    is_at_risk: isAtRisk,
    risk_reason: riskReason,
  };

  if (!hasManualTarget && newTargetDeliveryDate !== shipment.target_delivery_date) {
    updatePayload.target_delivery_date = newTargetDeliveryDate;
  }

  const { error: updateError } = await client
    .from('shipments')
    .update(updatePayload)
    .eq('id', shipmentId)
    .eq('account_id', accountId);

  if (updateError) {
    throw updateError;
  }

  // 9. Return result
  return {
    isAtRisk,
    riskReason,
    targetDeliveryDate: newTargetDeliveryDate,
  };
}

// ----------------------------------------------------------------
// batchRecalculateAccountRisk — recalculate all shipments in account
// ----------------------------------------------------------------

export interface BatchRiskResult {
  updatedCount: number;
}

/** The columns batchRecalculateAccountRisk reads per shipment. */
interface BatchRiskShipment {
  id: string;
  order_placement_date: string | null;
  eta: string | null;
  target_delivery_date: string | null;
  target_delivery_date_source: string | null;
  status: string;
  is_at_risk: boolean | null;
  risk_reason: string | null;
}

/** TRZ-359 · the most shipments one batch recalculation reads; an account with more is refused, never half-done. */
const BATCH_RISK_MAX_ROWS = 500_000;

/**
 * Recalculates risk status and target delivery dates for ALL shipments in an account.
 *
 * Called when the lead time config is saved. Ensures all shipments reflect the
 * updated benchmark values.
 *
 * Logs target_delivery_date changes and is_at_risk changes to shipment_audit_log
 * with change_source='system'.
 *
 * @param client - Supabase client
 * @param accountId - UUID of account to batch recalculate
 * @param userId - UUID of the user who triggered the batch (for audit log attribution)
 */
export async function batchRecalculateAccountRisk(
  client: SupabaseClient,
  accountId: string,
  userId: string,
): Promise<BatchRiskResult> {
  // 1. Fetch all shipments with order_placement_date (only these can have target dates).
  // TRZ-359: every one, read a page at a time: a single select stopped at PostgREST's 1,000-row cap, so the shipments
  // after row 1,000 kept their old target dates and risk flags. No ceiling: a batch that recalculates "all" must not
  // stop part way, so the ceiling is set beyond any account and reaching it throws instead of skipping.
  const read = await fetchAllRows<BatchRiskShipment>(
    () =>
      client
        .from('shipments')
        .select(
          'id, order_placement_date, eta, target_delivery_date, target_delivery_date_source, status, is_at_risk, risk_reason',
        )
        .eq('account_id', accountId)
        .not('order_placement_date', 'is', null) as unknown as KeysetQuery<BatchRiskShipment>,
    { label: 'batch-recalculate-account-risk', maxRows: BATCH_RISK_MAX_ROWS },
  );
  if (read.truncated) {
    throw new Error(
      `batchRecalculateAccountRisk: account ${accountId} has more than ${BATCH_RISK_MAX_ROWS} shipments with an order date; refusing to recalculate only part of them`,
    );
  }
  const shipments = read.rows;

  if (shipments.length === 0) {
    return { updatedCount: 0 };
  }

  // 2. Fetch the account's lead time config
  const { data: config, error: configError } = await client
    .from('shipment_lead_time_config')
    .select('*')
    .eq('account_id', accountId)
    .maybeSingle();

  if (configError) {
    throw configError;
  }

  // 3. If no config, return early
  if (!config) {
    return { updatedCount: 0 };
  }

  const today = todayString();
  let updatedCount = 0;

  // 4. Process each shipment
  for (const shipment of shipments) {
    if (!shipment.order_placement_date) continue;

    // BR-03/BR-05/BR-06 — shared pure calculation (see computeRiskState)
    const { isAtRisk, riskReason, targetDeliveryDate } = computeRiskState(
      {
        orderPlacementDate: shipment.order_placement_date,
        eta: shipment.eta,
        status: shipment.status,
      },
      config,
      today,
    );
    // A manually/upload-set target_delivery_date is protected from BR-03 —
    // see the matching guard in recalculateShipmentRisk above.
    const hasManualTarget = shipment.target_delivery_date_source !== 'system';

    // order_placement_date is guaranteed non-null here (checked above), so
    // computeRiskState always returns a non-null targetDeliveryDate.
    const newTargetDeliveryDate = hasManualTarget
      ? (shipment.target_delivery_date as string)
      : (targetDeliveryDate as string);
    const targetDateChanged =
      !hasManualTarget && newTargetDeliveryDate !== shipment.target_delivery_date;

    // Log target_delivery_date change if needed
    if (targetDateChanged) {
      await client.from('shipment_audit_log').insert({
        account_id: accountId,
        shipment_id: shipment.id,
        field_name: 'target_delivery_date',
        old_value: shipment.target_delivery_date,
        new_value: newTargetDeliveryDate,
        changed_by: userId,
        change_source: 'system',
        reason: 'Lead time benchmark updated',
      });
    }

    // Log if is_at_risk changed
    const previousIsAtRisk = shipment.is_at_risk;
    if (isAtRisk !== previousIsAtRisk) {
      await client.from('shipment_audit_log').insert({
        account_id: accountId,
        shipment_id: shipment.id,
        field_name: 'is_at_risk',
        old_value: String(previousIsAtRisk),
        new_value: String(isAtRisk),
        changed_by: userId,
        change_source: 'system',
        reason: riskReason ?? 'Risk cleared',
      });
    }

    // Update shipment record
    const updatePayload: Record<string, unknown> = {
      is_at_risk: isAtRisk,
      risk_reason: riskReason,
    };

    if (!hasManualTarget) {
      updatePayload.target_delivery_date = newTargetDeliveryDate;
    }

    await client
      .from('shipments')
      .update(updatePayload)
      .eq('id', shipment.id)
      .eq('account_id', accountId);

    updatedCount++;
  }

  return { updatedCount };
}
