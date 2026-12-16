'use server';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

/**
 * Phase 3: Percentage Charge Validation
 *
 * When a charge has UoM = %, validates:
 * 1. base_charge_code_ids is not empty ("Apply % to" specified)
 * 2. All base charge codes exist in the charge_codes library (valid IDs)
 * 3. No circular dependencies within the same charge set
 *
 * For TEMPLATES: base charges reference the charge code library (they may not
 * be in the same template — they'll be on rate cards). Only rules 1 & 2 apply.
 *
 * For RATE CARDS: uses the validate_percentage_charge_bases() RPC which checks
 * all three rules including that bases exist in the same rate card.
 */

export interface PercentageValidationError {
  chargeIndex: number;
  errorType: string;
  message: string;
}

export interface PercentageValidationResult {
  valid: boolean;
  errors: PercentageValidationError[];
}

interface TemplateCharge {
  charge_code_id: string | null;
  uom: string;
  currency: string;
  base_charge_code_ids?: string[];
}

/**
 * Validate percentage charges in a template before save.
 *
 * Template-level validation: checks that base_charge_code_ids are not empty
 * and that all referenced IDs exist in the charge_codes library.
 * Does NOT require bases to be in the same template (they'll be on rate cards).
 */
export async function validatePercentageCharges(
  charges: TemplateCharge[],
): Promise<PercentageValidationResult> {
  const errors: PercentageValidationError[] = [];

  // Quick check — any % charges at all?
  const hasPercentCharges = charges.some((c) => (c.uom === '%' || c.uom === 'PCT') && c.charge_code_id);
  if (!hasPercentCharges) {
    return { valid: true, errors: [] };
  }

  const client = getSupabaseServerClient();

  // Collect all referenced base charge code IDs
  const allBaseIds = new Set<string>();
  const pctCharges: Array<{ index: number; baseIds: string[] }> = [];

  for (let i = 0; i < charges.length; i++) {
    const c = charges[i]!;
    if ((c.uom === '%' || c.uom === 'PCT') && c.charge_code_id) {
      const baseIds = c.base_charge_code_ids ?? [];

      // Rule 1: Must have at least one base
      if (baseIds.length === 0) {
        errors.push({
          chargeIndex: i,
          errorType: 'missing_base',
          message: 'Percentage charge must specify at least one base charge in "Apply % to"',
        });
        continue;
      }

      pctCharges.push({ index: i, baseIds });
      for (const id of baseIds) allBaseIds.add(id);
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  // Rule 2: All base charge code IDs must exist in the library
  if (allBaseIds.size > 0) {
    const { data: existingCodes, error } = await client
      .from('charge_codes')
      .select('id')
      .in('id', [...allBaseIds]);

    if (error) {
      console.error('Error validating base charge codes:', error);
      return {
        valid: false,
        errors: [{
          chargeIndex: 0,
          errorType: 'validation_error',
          message: 'Unable to validate percentage charges. Please try again.',
        }],
      };
    }

    const existingIds = new Set((existingCodes || []).map((c) => c.id));

    for (const pct of pctCharges) {
      for (const baseId of pct.baseIds) {
        if (!existingIds.has(baseId)) {
          errors.push({
            chargeIndex: pct.index,
            errorType: 'invalid_base',
            message: `Base charge code ${baseId} does not exist in the charge code library.`,
          });
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Validate percentage charges on a RATE CARD (stricter).
 * Uses the DB function which checks bases exist in the same charge set
 * and detects circular dependencies.
 */
export async function validatePercentageChargesForRateCard(
  charges: TemplateCharge[],
): Promise<PercentageValidationResult> {
  const hasPercentCharges = charges.some((c) => (c.uom === '%' || c.uom === 'PCT') && c.charge_code_id);
  if (!hasPercentCharges) {
    return { valid: true, errors: [] };
  }

  const client = getSupabaseServerClient();

  const chargesJson = charges.map((c) => ({
    charge_code_id: c.charge_code_id,
    uom: c.uom,
    base_charge_code_ids: c.base_charge_code_ids ?? [],
  }));

  const { data, error } = await (client as any).rpc('validate_percentage_charge_bases', {
    p_charges: chargesJson,
  });

  if (error) {
    console.error('Error validating percentage charges:', error);
    return {
      valid: false,
      errors: [{
        chargeIndex: 0,
        errorType: 'validation_error',
        message: 'Unable to validate percentage charges. Please try again.',
      }],
    };
  }

  const rows = Array.isArray(data) ? data : [];
  const errors: PercentageValidationError[] = rows.map((row: any) => ({
    chargeIndex: row.charge_index,
    errorType: row.error_type,
    message: row.error_message,
  }));

  return {
    valid: errors.length === 0,
    errors,
  };
}
