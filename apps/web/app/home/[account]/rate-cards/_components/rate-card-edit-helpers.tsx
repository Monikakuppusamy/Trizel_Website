// Helper functions for handling rate card editing with "Other" charges

import { ChargeCode, RateCardCharge } from '../_lib/types';

/**
 * Determines if a charge is an "Other" charge based on charge code
 */
export function isOtherCharge(chargeCodeId: string | undefined, chargeCodes: ChargeCode[]): boolean {
  if (!chargeCodeId) return false;
  const chargeCode = chargeCodes.find(cc => cc.id === chargeCodeId);
  return chargeCode?.charge_code === 9999;
}

/**
 * Gets the display name for a charge when editing
 * For "Other" charges, returns the stored charge_name
 * For standard charges, returns the charge_name from charge_codes
 */
export function getChargeDisplayName(charge: RateCardCharge, chargeCodes: ChargeCode[]): string {
  // Always use the stored charge_name since it's now always populated
  return charge.charge_name || '';
}

/**
 * Determines if the charge name field should be editable
 * Only editable for "Other" charges
 */
export function isChargeNameEditable(chargeCodeId: string | undefined, chargeCodes: ChargeCode[]): boolean {
  return isOtherCharge(chargeCodeId, chargeCodes);
}

/**
 * Prepares charge data for form editing
 * Ensures charge_name is properly set from existing data
 */
export function prepareChargeForEdit(charge: RateCardCharge, chargeCodes: ChargeCode[]): RateCardCharge {
  return {
    ...charge,
    // charge_name is now always stored in DB, so just use it directly
    charge_name: charge.charge_name || ''
  };
}