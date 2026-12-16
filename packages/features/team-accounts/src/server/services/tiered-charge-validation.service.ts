import 'server-only';

import { SupabaseClient } from '@supabase/supabase-js';

import { getLogger } from '@kit/shared/logger';
import { Database } from '@kit/supabase/database';

import {
  evaluateTolerance,
  DEFAULT_TOLERANCE,
  type ToleranceConfig,
} from './tolerance.utils';

type Tables = Database['public']['Tables'];

/**
 * Result of a tiered charge validation (one invoice line item).
 */
export interface TieredValidationResult {
  status: 'matched' | 'overcharge' | 'undercharge' | 'no_tariff' | 'no_trigger_date';
  expectedAmount: number;
  billedAmount: number;
  difference: number;
  chargeableUnits: number;
  freeDays: number;
  tariffId: string | null;
  carrierId: string | null;
  geoScopeType: string | null;
  geoScopeValue: string | null;
  triggerDateSource: 'milestone' | 'externally_reported' | null;
  triggerStartDate: string | null;
  triggerEndDate: string | null;
  isUnverified: boolean;
  bandBreakdown: BandBreakdownItem[];
  message: string;
}

interface BandBreakdownItem {
  bandFrom: number;
  bandTo: number | null;
  unitsInBand: number;
  ratePerUnit: number;
  bandCharge: number;
}

interface ShipmentMilestones {
  gate_in_date?: string | null;
  empty_return_date?: string | null;
  ata?: string | null;
  atd?: string | null;
  actual_delivery_date?: string | null;
  customs_clearance_date?: string | null;
}

interface LanePairPoints {
  origin?: string | null;
  pol?: string | null;
  pod?: string | null;
  destination?: string | null;
}

export function createTieredChargeValidationService(
  client: SupabaseClient<Database>,
) {
  return new TieredChargeValidationService(client);
}

/**
 * RC-20: Tiered Charge Validation Service
 *
 * Implements the 8-step validation sequence from brief Section 4d-v:
 *   1. Identify Carrier
 *   2. Look Up Carrier Tariff
 *   3. Determine Trigger Date
 *   4. Calculate Free Days End Date
 *   5. Calculate Elapsed Chargeable Units
 *   6. Resolve Tier Bands
 *   7. Sum Expected Charge
 *   8. Compare Against Billed Amount
 */
class TieredChargeValidationService {
  private readonly namespace = 'tiered-charge-validation';

  constructor(private readonly client: SupabaseClient<Database>) {}

  /**
   * Validate a single tiered charge line item from an invoice.
   *
   * @param chargeCodeId  - The Trizel charge_code.id for this line item
   * @param billedAmount  - The amount the LSP invoiced
   * @param carrierId     - Carrier from the shipment's MBL record (STEP 01)
   * @param lanePairPoints - The 4 UNLOCODE points from the shipment's lane pair
   * @param shipmentMilestones - Milestone dates from the shipment
   * @param shipmentDate  - The shipment reference date (for tariff effective period)
   * @param toleranceConfig - Tolerance config for comparison
   * @param externalTriggerDate - LSP-reported trigger date (for externally reported events)
   */
  async validateTieredCharge(params: {
    chargeCodeId: string;
    billedAmount: number;
    carrierId: string;
    lanePairPoints: LanePairPoints;
    shipmentMilestones: ShipmentMilestones;
    shipmentDate: string;
    toleranceConfig?: ToleranceConfig;
    externalTriggerDate?: string | null;
  }): Promise<TieredValidationResult> {
    const logger = await getLogger();
    const ctx = { name: this.namespace, chargeCodeId: params.chargeCodeId, carrierId: params.carrierId };

    logger.info(ctx, 'Starting tiered charge validation (Section 4d-v)');

    // ─── STEP 01: Identify Carrier ───
    // Carrier is passed in from the invoice/shipment's MBL record.
    // Nothing to resolve here — caller provides it.

    // ─── STEP 02: Look Up Carrier Tariff ───
    const tariff = await this.findCarrierTariff(
      params.carrierId,
      params.chargeCodeId,
      params.lanePairPoints,
      params.shipmentDate,
    );

    if (!tariff) {
      logger.warn(ctx, 'No carrier tariff found for charge');
      return {
        status: 'no_tariff',
        expectedAmount: 0,
        billedAmount: params.billedAmount,
        difference: params.billedAmount,
        chargeableUnits: 0,
        freeDays: 0,
        tariffId: null,
        carrierId: params.carrierId,
        geoScopeType: null,
        geoScopeValue: null,
        triggerDateSource: null,
        triggerStartDate: null,
        triggerEndDate: null,
        isUnverified: false,
        bandBreakdown: [],
        message: 'No carrier tariff on file for this charge code, carrier, and geographic scope.',
      };
    }

    // ─── STEP 03: Determine Trigger Date ───
    const triggerInfo = await this.determineTriggerDate(
      tariff.event_type_id,
      params.shipmentMilestones,
      params.externalTriggerDate,
    );

    if (!triggerInfo.startDate) {
      logger.warn({ ...ctx, tariffId: tariff.id }, 'Cannot determine trigger date');
      return {
        status: 'no_trigger_date',
        expectedAmount: 0,
        billedAmount: params.billedAmount,
        difference: params.billedAmount,
        chargeableUnits: 0,
        freeDays: tariff.free_days,
        tariffId: tariff.id,
        carrierId: params.carrierId,
        geoScopeType: tariff.geo_scope_type,
        geoScopeValue: tariff.geo_scope_value,
        triggerDateSource: triggerInfo.source,
        triggerStartDate: null,
        triggerEndDate: null,
        isUnverified: triggerInfo.isUnverified,
        bandBreakdown: [],
        message: 'Cannot determine trigger date — milestone data missing.',
      };
    }

    // ─── STEP 04: Calculate Free Days End Date ───
    const freeDaysEnd = this.addDays(triggerInfo.startDate, tariff.free_days);

    // ─── STEP 05: Calculate Elapsed Chargeable Units ───
    const endDate = triggerInfo.endDate || new Date().toISOString().split('T')[0]!;
    const elapsed = this.daysBetween(freeDaysEnd, endDate);

    if (elapsed <= 0) {
      // Within free period — no charge expected
      if (params.billedAmount > 0) {
        return {
          status: 'overcharge',
          expectedAmount: 0,
          billedAmount: params.billedAmount,
          difference: params.billedAmount,
          chargeableUnits: 0,
          freeDays: tariff.free_days,
          tariffId: tariff.id,
          carrierId: params.carrierId,
          geoScopeType: tariff.geo_scope_type,
          geoScopeValue: tariff.geo_scope_value,
          triggerDateSource: triggerInfo.source,
          triggerStartDate: triggerInfo.startDate,
          triggerEndDate: endDate,
          isUnverified: triggerInfo.isUnverified,
          bandBreakdown: [],
          message: `Container returned within free period (${tariff.free_days} days). Billed amount is unexpected.`,
        };
      }
      return {
        status: 'matched',
        expectedAmount: 0,
        billedAmount: 0,
        difference: 0,
        chargeableUnits: 0,
        freeDays: tariff.free_days,
        tariffId: tariff.id,
        carrierId: params.carrierId,
        geoScopeType: tariff.geo_scope_type,
        geoScopeValue: tariff.geo_scope_value,
        triggerDateSource: triggerInfo.source,
        triggerStartDate: triggerInfo.startDate,
        triggerEndDate: endDate,
        isUnverified: triggerInfo.isUnverified,
        bandBreakdown: [],
        message: 'Within free period — no charge expected.',
      };
    }

    // ─── STEP 06: Resolve Tier Bands ───
    const { data: bands } = await this.client
      .from('carrier_tariff_bands')
      .select('*')
      .eq('tariff_id', tariff.id)
      .order('band_from', { ascending: true });

    if (!bands || bands.length === 0) {
      logger.warn({ ...ctx, tariffId: tariff.id }, 'No tier bands found for tariff');
      return {
        status: 'no_tariff',
        expectedAmount: 0,
        billedAmount: params.billedAmount,
        difference: params.billedAmount,
        chargeableUnits: elapsed,
        freeDays: tariff.free_days,
        tariffId: tariff.id,
        carrierId: params.carrierId,
        geoScopeType: tariff.geo_scope_type,
        geoScopeValue: tariff.geo_scope_value,
        triggerDateSource: triggerInfo.source,
        triggerStartDate: triggerInfo.startDate,
        triggerEndDate: endDate,
        isUnverified: triggerInfo.isUnverified,
        bandBreakdown: [],
        message: 'Carrier tariff exists but has no tier bands configured.',
      };
    }

    // ─── STEP 07: Sum Expected Charge ───
    const { expectedCharge, breakdown } = this.calculateTieredCharge(
      elapsed,
      tariff.free_days,
      bands,
    );

    // ─── STEP 08: Compare Against Billed Amount ───
    const tolerance = params.toleranceConfig || DEFAULT_TOLERANCE;
    const toleranceResult = evaluateTolerance(
      params.billedAmount,
      expectedCharge,
      tolerance.tolerancePercent,
      tolerance.toleranceFixed,
      tolerance.strategy,
    );

    const difference = params.billedAmount - expectedCharge;
    let status: TieredValidationResult['status'];
    let message: string;

    if (toleranceResult.withinTolerance) {
      status = 'matched';
      message = `Billed amount matches expected charge within tolerance. Expected: ${expectedCharge.toFixed(2)}, Billed: ${params.billedAmount.toFixed(2)}.`;
    } else if (difference > 0) {
      status = 'overcharge';
      message = `Overcharge detected. Expected: ${expectedCharge.toFixed(2)}, Billed: ${params.billedAmount.toFixed(2)}, Difference: ${difference.toFixed(2)}.`;
    } else {
      status = 'undercharge';
      message = `Undercharge detected. Expected: ${expectedCharge.toFixed(2)}, Billed: ${params.billedAmount.toFixed(2)}, Difference: ${Math.abs(difference).toFixed(2)}.`;
    }

    if (triggerInfo.isUnverified) {
      message += ' NOTE: Trigger date is LSP-reported and unverified.';
    }

    logger.info(
      { ...ctx, tariffId: tariff.id, status, expectedCharge, billedAmount: params.billedAmount, elapsed },
      'Tiered charge validation complete',
    );

    return {
      status,
      expectedAmount: expectedCharge,
      billedAmount: params.billedAmount,
      difference,
      chargeableUnits: elapsed,
      freeDays: tariff.free_days,
      tariffId: tariff.id,
      carrierId: params.carrierId,
      geoScopeType: tariff.geo_scope_type,
      geoScopeValue: tariff.geo_scope_value,
      triggerDateSource: triggerInfo.source,
      triggerStartDate: triggerInfo.startDate,
      triggerEndDate: endDate,
      isUnverified: triggerInfo.isUnverified,
      bandBreakdown: breakdown,
      message,
    };
  }

  /**
   * STEP 02: Find the best matching carrier tariff.
   *
   * Matches carrier_id + charge_code_id + geo_scope against the lane pair's
   * UNLOCODE points. Tries most specific match first (UNLOCODE), then falls
   * back to country-level match.
   */
  private async findCarrierTariff(
    carrierId: string,
    chargeCodeId: string,
    lanePairPoints: LanePairPoints,
    shipmentDate: string,
  ) {
    // Build geo scope candidates from most specific to least specific
    const candidates: Array<{ type: string; value: string }> = [];

    // UNLOCODE-level matches (most specific)
    if (lanePairPoints.pod) {
      candidates.push({ type: 'POD_UNLOCODE', value: lanePairPoints.pod });
    }
    if (lanePairPoints.pol) {
      candidates.push({ type: 'POL_UNLOCODE', value: lanePairPoints.pol });
    }
    if (lanePairPoints.destination) {
      candidates.push({ type: 'DEST_UNLOCODE', value: lanePairPoints.destination });
    }
    if (lanePairPoints.origin) {
      candidates.push({ type: 'ORIGIN_UNLOCODE', value: lanePairPoints.origin });
    }

    // Country-level matches (less specific) — derive from first 2 chars of UNLOCODE
    if (lanePairPoints.pod && lanePairPoints.pod.length >= 2) {
      candidates.push({ type: 'DEST_COUNTRY', value: lanePairPoints.pod.substring(0, 2) });
    }
    if (lanePairPoints.pol && lanePairPoints.pol.length >= 2) {
      candidates.push({ type: 'ORIGIN_COUNTRY', value: lanePairPoints.pol.substring(0, 2) });
    }
    if (lanePairPoints.destination && lanePairPoints.destination.length >= 2) {
      candidates.push({ type: 'DEST_COUNTRY', value: lanePairPoints.destination.substring(0, 2) });
    }
    if (lanePairPoints.origin && lanePairPoints.origin.length >= 2) {
      candidates.push({ type: 'ORIGIN_COUNTRY', value: lanePairPoints.origin.substring(0, 2) });
    }

    // Deduplicate
    const seen = new Set<string>();
    const uniqueCandidates = candidates.filter((c) => {
      const key = `${c.type}:${c.value}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    if (uniqueCandidates.length === 0) return null;

    // Query all matching tariffs in one call, ordered by specificity
    type GeoScopeType = Database['public']['Enums']['geo_scope_type'];
    const geoTypes = uniqueCandidates.map((c) => c.type) as GeoScopeType[];
    const geoValues = uniqueCandidates.map((c) => c.value);

    const { data: tariffs } = await this.client
      .from('carrier_tariffs')
      .select('*')
      .eq('carrier_id', carrierId)
      .eq('charge_code_id', chargeCodeId)
      .eq('is_active', true)
      .in('geo_scope_type', geoTypes)
      .in('geo_scope_value', geoValues)
      .lte('effective_from', shipmentDate)
      .order('effective_from', { ascending: false });

    if (!tariffs || tariffs.length === 0) return null;

    // Filter for effective period (effective_to is nullable = open-ended)
    const validTariffs = tariffs.filter(
      (t) => !t.effective_to || t.effective_to >= shipmentDate,
    );

    if (validTariffs.length === 0) return null;

    // Return most specific match (UNLOCODE before country)
    // Use candidate order as priority (earlier = more specific)
    for (const candidate of uniqueCandidates) {
      const match = validTariffs.find(
        (t) => t.geo_scope_type === candidate.type && t.geo_scope_value === candidate.value,
      );
      if (match) return match;
    }

    return validTariffs[0]!;
  }

  /**
   * STEP 03: Determine the trigger start and end dates.
   *
   * If the event type has a milestone_ref, use the corresponding shipment
   * milestone date. If is_externally_reported, use the LSP-provided date
   * but flag as unverified.
   */
  private async determineTriggerDate(
    eventTypeId: string | null,
    milestones: ShipmentMilestones,
    externalTriggerDate?: string | null,
  ): Promise<{
    startDate: string | null;
    endDate: string | null;
    source: 'milestone' | 'externally_reported' | null;
    isUnverified: boolean;
  }> {
    if (!eventTypeId) {
      // No event type — fall back to external date if provided
      if (externalTriggerDate) {
        return {
          startDate: externalTriggerDate,
          endDate: null,
          source: 'externally_reported',
          isUnverified: true,
        };
      }
      return { startDate: null, endDate: null, source: null, isUnverified: false };
    }

    // Look up the event trigger type
    const { data: eventType } = await this.client
      .from('event_trigger_types')
      .select('*')
      .eq('id', eventTypeId)
      .single();

    if (!eventType) {
      return { startDate: null, endDate: null, source: null, isUnverified: false };
    }

    if (eventType.is_externally_reported) {
      return {
        startDate: externalTriggerDate || null,
        endDate: null,
        source: 'externally_reported',
        isUnverified: true,
      };
    }

    // Resolve from shipment milestones
    if (eventType.milestone_ref) {
      const milestoneValue = (milestones as Record<string, string | null | undefined>)[eventType.milestone_ref];

      // Determine start and end dates based on event type
      let startDate: string | null = null;
      let endDate: string | null = null;

      switch (eventType.event_type_code) {
        case 'DETENTION':
          // Detention: starts at gate_in_date (or ata), ends at empty_return_date
          startDate = milestones.gate_in_date || milestones.ata || null;
          endDate = milestones.empty_return_date || null;
          break;
        case 'DEMURRAGE':
          // Demurrage: starts at vessel arrival (ata), ends at gate_in_date
          startDate = milestones.ata || null;
          endDate = milestones.gate_in_date || null;
          break;
        case 'REEFER_POWER':
          // Reefer: starts at gate_in_date, ends at empty_return_date
          startDate = milestones.gate_in_date || null;
          endDate = milestones.empty_return_date || null;
          break;
        default:
          // Generic: use the milestone_ref as start date
          startDate = milestoneValue || null;
          endDate = null;
          break;
      }

      return {
        startDate,
        endDate,
        source: 'milestone',
        isUnverified: false,
      };
    }

    return { startDate: null, endDate: null, source: null, isUnverified: false };
  }

  /**
   * STEPS 06-07: Calculate the expected charge from tier bands.
   *
   * Walks through bands in order, calculating charge for units in each band.
   * The band boundaries are absolute (e.g., 0-7, 7-14, 14-20, 20+).
   * Elapsed units are offset from the free days start.
   */
  private calculateTieredCharge(
    elapsedChargeableUnits: number,
    freeDays: number,
    bands: Array<{
      band_from: number;
      band_to: number | null;
      rate_per_unit: number;
    }>,
  ): { expectedCharge: number; breakdown: BandBreakdownItem[] } {
    let total = 0;
    const breakdown: BandBreakdownItem[] = [];

    // The elapsed units represent chargeable time after the free period.
    // Band boundaries are relative to the tariff start (day 0 = trigger date).
    // We need to map elapsed units into band ranges.
    //
    // Example: free_days=7, elapsed=11 (returned on day 18)
    //   Band 0-7:   free period (rate may be 0 or skipped)
    //   Band 7-14:  7 units × rate
    //   Band 14-20: 4 units × rate
    const totalDays = freeDays + elapsedChargeableUnits;

    for (const band of bands) {
      const bandEnd = band.band_to ?? Infinity;

      // How many units of totalDays fall within this band?
      const effectiveStart = Math.max(band.band_from, freeDays);
      const effectiveEnd = Math.min(bandEnd, totalDays);
      const unitsInBand = Math.max(0, effectiveEnd - effectiveStart);

      if (unitsInBand <= 0) continue;

      const bandCharge = unitsInBand * Number(band.rate_per_unit);
      total += bandCharge;

      breakdown.push({
        bandFrom: band.band_from,
        bandTo: band.band_to,
        unitsInBand,
        ratePerUnit: Number(band.rate_per_unit),
        bandCharge,
      });
    }

    return { expectedCharge: total, breakdown };
  }

  // ─── Date helpers ───

  private addDays(dateStr: string, days: number): string {
    const date = new Date(dateStr);
    date.setDate(date.getDate() + days);
    return date.toISOString().split('T')[0]!;
  }

  private daysBetween(startDateStr: string, endDateStr: string): number {
    const start = new Date(startDateStr);
    const end = new Date(endDateStr);
    const diffMs = end.getTime() - start.getTime();
    return Math.floor(diffMs / (1000 * 60 * 60 * 24));
  }
}
