/**
 * Rate Card Validation Service
 *
 * Validates rate card data before upload, checking:
 * - Port codes (UN/LOCODE format and database existence)
 * - Carrier codes (against carriers table)
 * - Currency codes (against currencies table)
 * - Incoterms (against inco_terms table)
 */

import { MAX_FILTER_VALUE_LENGTH, filterValue } from '~/lib/postgrest-filter';
import { SupabaseClient } from '@supabase/supabase-js';
import { Database } from '~/lib/database.types';

// Types for validation results
export interface ValidationError {
  rowIndex: number;
  field: string;
  value: string;
  message: string;
  severity: 'error' | 'warning';
}

export interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
  warnings: ValidationError[];
  hasBlockingErrors: boolean;
  summary: {
    totalRows: number;
    rowsWithErrors: number;
    rowsWithWarnings: number;
    errorsByType: Record<string, number>;
  };
}

// Interface for parsed rate card data (matches existing types)
export interface ParsedLanePairForValidation {
  originPort: string;
  destinationPort: string;
  originLocation?: string;
  destinationLocation?: string;
  incoterm?: string;
  currency?: string;
  shippingLine?: string;
  laneValidFrom?: string;
  laneValidTo?: string;
  rawLaneValidFrom?: string;
  rawLaneValidTo?: string;
  charges?: Array<{
    currency?: string;
    chargeCode?: string;
    uom?: string;
    // For percentage UoM charges: the UUIDs of Trizel charge codes the
    // percentage applies to. Populated by the upload preview UI via the
    // PCT applies-to selector (not by the CSV parser).
    baseChargeCodeIds?: string[];
  }>;
}

export interface ParsedRateCardForValidation {
  rateCardName: string;
  supplierCode?: string;
  forwarderName?: string;
  currency?: string;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
  rawEffectiveFrom?: string;
  rawEffectiveTo?: string;
  lanes: ParsedLanePairForValidation[];
}

// UN/LOCODE format validation
// Format: 2 letter country code + 3 alphanumeric location code (e.g., CNSHA, USNYC)
export function isValidUNLOCODEFormat(code: string): boolean {
  if (!code || code.trim() === '') {
    return true; // Empty is valid for optional fields
  }
  // UNLOCODE format: 2 letters (country) + 3 alphanumeric (location)
  return /^[A-Z]{2}[A-Z0-9]{3}$/.test(code.toUpperCase().trim());
}

// Currency code format validation (ISO 4217)
export function isValidCurrencyFormat(code: string): boolean {
  if (!code || code.trim() === '') {
    return true; // Empty is valid (will use default)
  }
  // Currency format: 3 uppercase letters
  return /^[A-Z]{3}$/.test(code.toUpperCase().trim());
}

// Incoterm format validation
export function isValidIncotermFormat(code: string): boolean {
  if (!code || code.trim() === '') {
    return true; // Empty is valid
  }
  // Incoterms are 3 uppercase letters
  return /^[A-Z]{3}$/.test(code.toUpperCase().trim());
}

// Date format validation
// A valid parsed date is in YYYY-MM-DD format; null means parsing failed
export function isValidParsedDate(parsedDate: string | null | undefined, rawValue?: string): boolean {
  // If no raw value was provided, date is optional
  if (!rawValue || rawValue.trim() === '') return true;
  // If raw value exists but parsed is null, parsing failed
  if (parsedDate === null || parsedDate === undefined) return false;
  // Verify it's in YYYY-MM-DD format
  return /^\d{4}-\d{2}-\d{2}$/.test(parsedDate);
}

// Cache for database lookups to avoid repeated queries
interface ValidationCache {
  ports: Map<string, boolean>;
  carriers: Map<string, boolean>;
  currencies: Map<string, boolean>;
  incoterms: Map<string, boolean>;
}

/**
 * Create a new validation cache
 */
function createValidationCache(): ValidationCache {
  return {
    ports: new Map(),
    carriers: new Map(),
    currencies: new Map(),
    incoterms: new Map()
  };
}

/**
 * Check if a port exists in the database
 * Checks both the locations table and unlocode_locations table
 */
async function validatePortExists(
  code: string,
  supabase: SupabaseClient<Database>,
  cache: ValidationCache
): Promise<boolean> {
  if (!code || code.trim() === '') return true;

  const normalizedCode = code.toUpperCase().trim();

  // Check cache first
  if (cache.ports.has(normalizedCode)) {
    return cache.ports.get(normalizedCode)!;
  }

  // First check the locations table (primary source)
  const { data: locationData, error: locationError } = await supabase
    .from('locations')
    .select('id')
    .eq('location_code', normalizedCode)
    .maybeSingle();

  if (!locationError && locationData !== null) {
    cache.ports.set(normalizedCode, true);
    return true;
  }

  // Fallback: check unlocode_locations table
  const { data: unlocodeData, error: unlocodeError } = await supabase
    .from('unlocode_locations')
    .select('id')
    .eq('unlocode', normalizedCode)
    .maybeSingle();

  const exists = !unlocodeError && unlocodeData !== null;
  cache.ports.set(normalizedCode, exists);

  return exists;
}

/**
 * Check if a carrier exists in the database
 */
async function validateCarrierExists(
  code: string,
  supabase: SupabaseClient<Database>,
  cache: ValidationCache
): Promise<boolean> {
  if (!code || code.trim() === '') return true;

  const normalizedCode = code.toUpperCase().trim();

  // Check cache first
  if (cache.carriers.has(normalizedCode)) {
    return cache.carriers.get(normalizedCode)!;
  }

  // A cell longer than any carrier code or name cannot match one (and is not sent to the database).
  if (normalizedCode.length > MAX_FILTER_VALUE_LENGTH) {
    cache.carriers.set(normalizedCode, false);
    return false;
  }

  // Query database - check carriers table by code or name
  const { data, error } = await supabase
    .from('carriers')
    .select('id')
    .or(`carrier_code.eq.${filterValue(normalizedCode)},carrier_name.ilike.${filterValue(normalizedCode)}`)
    .maybeSingle();

  const exists = !error && data !== null;
  cache.carriers.set(normalizedCode, exists);

  return exists;
}

/**
 * Check if a currency exists in the database
 */
async function validateCurrencyExists(
  code: string,
  supabase: SupabaseClient<Database>,
  cache: ValidationCache
): Promise<boolean> {
  if (!code || code.trim() === '') return true;

  const normalizedCode = code.toUpperCase().trim();

  // Check cache first
  if (cache.currencies.has(normalizedCode)) {
    return cache.currencies.get(normalizedCode)!;
  }

  // Query database
  const { data, error } = await supabase
    .from('currencies')
    .select('id')
    .eq('currency_code', normalizedCode)
    .maybeSingle();

  const exists = !error && data !== null;
  cache.currencies.set(normalizedCode, exists);

  return exists;
}

/**
 * Check if an incoterm exists in the database
 */
async function validateIncotermExists(
  code: string,
  supabase: SupabaseClient<Database>,
  cache: ValidationCache
): Promise<boolean> {
  if (!code || code.trim() === '') return true;

  const normalizedCode = code.toUpperCase().trim();

  // Check cache first
  if (cache.incoterms.has(normalizedCode)) {
    return cache.incoterms.get(normalizedCode)!;
  }

  // Query database
  const { data, error } = await supabase
    .from('inco_terms')
    .select('id')
    .eq('incoterm_code', normalizedCode)
    .maybeSingle();

  const exists = !error && data !== null;
  cache.incoterms.set(normalizedCode, exists);

  return exists;
}

/**
 * Main validation function for rate card data
 *
 * @param parsedData - Array of parsed rate cards
 * @param supabase - Supabase client for database validation
 * @returns ValidationResult with all errors and warnings
 */
export async function validateRateCardData(
  parsedData: ParsedRateCardForValidation[],
  supabase: SupabaseClient<Database>
): Promise<ValidationResult> {
  const errors: ValidationError[] = [];
  const warnings: ValidationError[] = [];
  const cache = createValidationCache();
  const errorsByType: Record<string, number> = {};

  let rowIndex = 0;
  const rowsWithErrors = new Set<number>();
  const rowsWithWarnings = new Set<number>();

  for (const rateCard of parsedData) {
    // Validate rate card effective dates
    if (!isValidParsedDate(rateCard.effectiveFrom, rateCard.rawEffectiveFrom)) {
      errors.push({
        rowIndex,
        field: 'effectiveFrom',
        value: rateCard.rawEffectiveFrom || '',
        message: `'${rateCard.rawEffectiveFrom}' is not a valid date format. Supported formats: DD/MM/YYYY, DD.MM.YY, DD-Mon-YY, YYYY-MM-DD`,
        severity: 'error'
      });
      rowsWithErrors.add(rowIndex);
      errorsByType['date_format'] = (errorsByType['date_format'] || 0) + 1;
    }

    if (!isValidParsedDate(rateCard.effectiveTo, rateCard.rawEffectiveTo)) {
      errors.push({
        rowIndex,
        field: 'effectiveTo',
        value: rateCard.rawEffectiveTo || '',
        message: `'${rateCard.rawEffectiveTo}' is not a valid date format. Supported formats: DD/MM/YYYY, DD.MM.YY, DD-Mon-YY, YYYY-MM-DD`,
        severity: 'error'
      });
      rowsWithErrors.add(rowIndex);
      errorsByType['date_format'] = (errorsByType['date_format'] || 0) + 1;
    }

    // Validate rate card level currency
    if (rateCard.currency) {
      if (!isValidCurrencyFormat(rateCard.currency)) {
        errors.push({
          rowIndex,
          field: 'currency',
          value: rateCard.currency,
          message: `'${rateCard.currency}' is not a valid currency code format (expected 3 letters like USD, EUR)`,
          severity: 'error'
        });
        rowsWithErrors.add(rowIndex);
        errorsByType['currency_format'] = (errorsByType['currency_format'] || 0) + 1;
      } else if (!(await validateCurrencyExists(rateCard.currency, supabase, cache))) {
        errors.push({
          rowIndex,
          field: 'currency',
          value: rateCard.currency,
          message: `Currency '${rateCard.currency}' not found in system`,
          severity: 'error'
        });
        rowsWithErrors.add(rowIndex);
        errorsByType['currency_not_found'] = (errorsByType['currency_not_found'] || 0) + 1;
      }
    }

    // Validate each lane pair
    for (const lane of rateCard.lanes) {
      rowIndex++;

      // Validate origin port (Port of Loading)
      if (lane.originPort) {
        if (!isValidUNLOCODEFormat(lane.originPort)) {
          errors.push({
            rowIndex,
            field: 'originPort',
            value: lane.originPort,
            message: `'${lane.originPort}' is not a valid UN/LOCODE format (expected 2-letter country + 3-alphanumeric location, e.g., CNSHA)`,
            severity: 'error'
          });
          rowsWithErrors.add(rowIndex);
          errorsByType['port_format'] = (errorsByType['port_format'] || 0) + 1;
        } else if (!(await validatePortExists(lane.originPort, supabase, cache))) {
          warnings.push({
            rowIndex,
            field: 'originPort',
            value: lane.originPort,
            message: `Port of Loading '${lane.originPort}' not found in locations database`,
            severity: 'warning'
          });
          rowsWithWarnings.add(rowIndex);
          errorsByType['port_not_found'] = (errorsByType['port_not_found'] || 0) + 1;
        }
      }

      // Validate destination port (Port of Discharge)
      if (lane.destinationPort) {
        if (!isValidUNLOCODEFormat(lane.destinationPort)) {
          errors.push({
            rowIndex,
            field: 'destinationPort',
            value: lane.destinationPort,
            message: `'${lane.destinationPort}' is not a valid UN/LOCODE format (expected 2-letter country + 3-alphanumeric location, e.g., USNYC)`,
            severity: 'error'
          });
          rowsWithErrors.add(rowIndex);
          errorsByType['port_format'] = (errorsByType['port_format'] || 0) + 1;
        } else if (!(await validatePortExists(lane.destinationPort, supabase, cache))) {
          warnings.push({
            rowIndex,
            field: 'destinationPort',
            value: lane.destinationPort,
            message: `Port of Discharge '${lane.destinationPort}' not found in locations database`,
            severity: 'warning'
          });
          rowsWithWarnings.add(rowIndex);
          errorsByType['port_not_found'] = (errorsByType['port_not_found'] || 0) + 1;
        }
      }

      // Validate origin location (if provided)
      if (lane.originLocation && lane.originLocation.trim() !== '' && lane.originLocation !== 'UNECE') {
        if (!isValidUNLOCODEFormat(lane.originLocation)) {
          warnings.push({
            rowIndex,
            field: 'originLocation',
            value: lane.originLocation,
            message: `Origin location '${lane.originLocation}' is not a valid UN/LOCODE format`,
            severity: 'warning'
          });
          rowsWithWarnings.add(rowIndex);
        }
      }

      // Validate delivery location (if provided)
      if (lane.destinationLocation && lane.destinationLocation.trim() !== '' && lane.destinationLocation !== 'UNECE') {
        if (!isValidUNLOCODEFormat(lane.destinationLocation)) {
          warnings.push({
            rowIndex,
            field: 'destinationLocation',
            value: lane.destinationLocation,
            message: `Delivery location '${lane.destinationLocation}' is not a valid UN/LOCODE format`,
            severity: 'warning'
          });
          rowsWithWarnings.add(rowIndex);
        }
      }

      // Validate incoterm
      if (lane.incoterm) {
        if (!isValidIncotermFormat(lane.incoterm)) {
          errors.push({
            rowIndex,
            field: 'incoterm',
            value: lane.incoterm,
            message: `'${lane.incoterm}' is not a valid Incoterm format (expected 3 letters like FOB, CIF)`,
            severity: 'error'
          });
          rowsWithErrors.add(rowIndex);
          errorsByType['incoterm_format'] = (errorsByType['incoterm_format'] || 0) + 1;
        } else if (!(await validateIncotermExists(lane.incoterm, supabase, cache))) {
          warnings.push({
            rowIndex,
            field: 'incoterm',
            value: lane.incoterm,
            message: `Incoterm '${lane.incoterm}' not found in system (will be created)`,
            severity: 'warning'
          });
          rowsWithWarnings.add(rowIndex);
          errorsByType['incoterm_not_found'] = (errorsByType['incoterm_not_found'] || 0) + 1;
        }
      }

      // Validate lane currency
      if (lane.currency) {
        if (!isValidCurrencyFormat(lane.currency)) {
          errors.push({
            rowIndex,
            field: 'currency',
            value: lane.currency,
            message: `'${lane.currency}' is not a valid currency code format`,
            severity: 'error'
          });
          rowsWithErrors.add(rowIndex);
          errorsByType['currency_format'] = (errorsByType['currency_format'] || 0) + 1;
        } else if (!(await validateCurrencyExists(lane.currency, supabase, cache))) {
          errors.push({
            rowIndex,
            field: 'currency',
            value: lane.currency,
            message: `Currency '${lane.currency}' not found in system`,
            severity: 'error'
          });
          rowsWithErrors.add(rowIndex);
          errorsByType['currency_not_found'] = (errorsByType['currency_not_found'] || 0) + 1;
        }
      }

      // Validate carrier (shipping line)
      if (lane.shippingLine) {
        // Handle multiple carriers separated by /
        const carriers = lane.shippingLine.split('/').map(c => c.trim()).filter(c => c);
        for (const carrier of carriers) {
          if (!(await validateCarrierExists(carrier, supabase, cache))) {
            warnings.push({
              rowIndex,
              field: 'shippingLine',
              value: carrier,
              message: `Carrier '${carrier}' not found — will be created as pending and requires admin approval`,
              severity: 'warning'
            });
            rowsWithWarnings.add(rowIndex);
            errorsByType['carrier_not_found'] = (errorsByType['carrier_not_found'] || 0) + 1;
          }
        }
      }

      // Validate charge currencies
      if (lane.charges) {
        for (const charge of lane.charges) {
          if (charge.currency) {
            if (!isValidCurrencyFormat(charge.currency)) {
              errors.push({
                rowIndex,
                field: 'chargeCurrency',
                value: charge.currency,
                message: `Charge currency '${charge.currency}' is not a valid format`,
                severity: 'error'
              });
              rowsWithErrors.add(rowIndex);
              errorsByType['currency_format'] = (errorsByType['currency_format'] || 0) + 1;
            } else if (!(await validateCurrencyExists(charge.currency, supabase, cache))) {
              errors.push({
                rowIndex,
                field: 'chargeCurrency',
                value: charge.currency,
                message: `Charge currency '${charge.currency}' not found in system`,
                severity: 'error'
              });
              rowsWithErrors.add(rowIndex);
              errorsByType['currency_not_found'] = (errorsByType['currency_not_found'] || 0) + 1;
            }
          }
        }
      }

      // Validate lane-specific dates
      if (!isValidParsedDate(lane.laneValidFrom, lane.rawLaneValidFrom)) {
        errors.push({
          rowIndex,
          field: 'laneValidFrom',
          value: lane.rawLaneValidFrom || '',
          message: `'${lane.rawLaneValidFrom}' is not a valid date format. Supported formats: DD/MM/YYYY, DD.MM.YY, DD-Mon-YY, YYYY-MM-DD`,
          severity: 'error'
        });
        rowsWithErrors.add(rowIndex);
        errorsByType['date_format'] = (errorsByType['date_format'] || 0) + 1;
      }

      if (!isValidParsedDate(lane.laneValidTo, lane.rawLaneValidTo)) {
        errors.push({
          rowIndex,
          field: 'laneValidTo',
          value: lane.rawLaneValidTo || '',
          message: `'${lane.rawLaneValidTo}' is not a valid date format. Supported formats: DD/MM/YYYY, DD.MM.YY, DD-Mon-YY, YYYY-MM-DD`,
          severity: 'error'
        });
        rowsWithErrors.add(rowIndex);
        errorsByType['date_format'] = (errorsByType['date_format'] || 0) + 1;
      }
    }
  }

  // Determine if there are blocking errors
  // Blocking errors: format errors (invalid UN/LOCODE format, invalid currency format)
  // Non-blocking warnings: items not found in database (will be created or flagged)
  const hasBlockingErrors = errors.some(e =>
    e.message.includes('is not a valid') && e.severity === 'error'
  );

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    hasBlockingErrors,
    summary: {
      totalRows: rowIndex,
      rowsWithErrors: rowsWithErrors.size,
      rowsWithWarnings: rowsWithWarnings.size,
      errorsByType
    }
  };
}

/**
 * Quick format-only validation (no database queries)
 * Use this for immediate feedback during parsing
 */
export function validateRateCardFormats(
  parsedData: ParsedRateCardForValidation[]
): ValidationResult {
  const errors: ValidationError[] = [];
  const warnings: ValidationError[] = [];
  const errorsByType: Record<string, number> = {};

  let rowIndex = 0;
  const rowsWithErrors = new Set<number>();
  const rowsWithWarnings = new Set<number>();

  for (const rateCard of parsedData) {
    // Validate rate card effective dates
    if (!isValidParsedDate(rateCard.effectiveFrom, rateCard.rawEffectiveFrom)) {
      errors.push({
        rowIndex,
        field: 'effectiveFrom',
        value: rateCard.rawEffectiveFrom || '',
        message: `'${rateCard.rawEffectiveFrom}' is not a valid date format. Supported: DD/MM/YYYY, DD.MM.YY, DD-Mon-YY, YYYY-MM-DD`,
        severity: 'error'
      });
      rowsWithErrors.add(rowIndex);
      errorsByType['date_format'] = (errorsByType['date_format'] || 0) + 1;
    }

    if (!isValidParsedDate(rateCard.effectiveTo, rateCard.rawEffectiveTo)) {
      errors.push({
        rowIndex,
        field: 'effectiveTo',
        value: rateCard.rawEffectiveTo || '',
        message: `'${rateCard.rawEffectiveTo}' is not a valid date format. Supported: DD/MM/YYYY, DD.MM.YY, DD-Mon-YY, YYYY-MM-DD`,
        severity: 'error'
      });
      rowsWithErrors.add(rowIndex);
      errorsByType['date_format'] = (errorsByType['date_format'] || 0) + 1;
    }

    if (rateCard.currency && !isValidCurrencyFormat(rateCard.currency)) {
      errors.push({
        rowIndex,
        field: 'currency',
        value: rateCard.currency,
        message: `'${rateCard.currency}' is not a valid currency code format`,
        severity: 'error'
      });
      rowsWithErrors.add(rowIndex);
      errorsByType['currency_format'] = (errorsByType['currency_format'] || 0) + 1;
    }

    for (const lane of rateCard.lanes) {
      rowIndex++;

      if (lane.originPort && !isValidUNLOCODEFormat(lane.originPort)) {
        errors.push({
          rowIndex,
          field: 'originPort',
          value: lane.originPort,
          message: `'${lane.originPort}' is not a valid UN/LOCODE format`,
          severity: 'error'
        });
        rowsWithErrors.add(rowIndex);
        errorsByType['port_format'] = (errorsByType['port_format'] || 0) + 1;
      }

      if (lane.destinationPort && !isValidUNLOCODEFormat(lane.destinationPort)) {
        errors.push({
          rowIndex,
          field: 'destinationPort',
          value: lane.destinationPort,
          message: `'${lane.destinationPort}' is not a valid UN/LOCODE format`,
          severity: 'error'
        });
        rowsWithErrors.add(rowIndex);
        errorsByType['port_format'] = (errorsByType['port_format'] || 0) + 1;
      }

      if (lane.incoterm && !isValidIncotermFormat(lane.incoterm)) {
        errors.push({
          rowIndex,
          field: 'incoterm',
          value: lane.incoterm,
          message: `'${lane.incoterm}' is not a valid Incoterm format`,
          severity: 'error'
        });
        rowsWithErrors.add(rowIndex);
        errorsByType['incoterm_format'] = (errorsByType['incoterm_format'] || 0) + 1;
      }

      if (lane.currency && !isValidCurrencyFormat(lane.currency)) {
        errors.push({
          rowIndex,
          field: 'currency',
          value: lane.currency,
          message: `'${lane.currency}' is not a valid currency code format`,
          severity: 'error'
        });
        rowsWithErrors.add(rowIndex);
        errorsByType['currency_format'] = (errorsByType['currency_format'] || 0) + 1;
      }

      if (lane.charges) {
        for (const charge of lane.charges) {
          if (charge.currency && !isValidCurrencyFormat(charge.currency)) {
            errors.push({
              rowIndex,
              field: 'chargeCurrency',
              value: charge.currency,
              message: `Charge currency '${charge.currency}' is not a valid format`,
              severity: 'error'
            });
            rowsWithErrors.add(rowIndex);
            errorsByType['currency_format'] = (errorsByType['currency_format'] || 0) + 1;
          }
        }
      }

      // Validate lane-specific dates
      if (!isValidParsedDate(lane.laneValidFrom, lane.rawLaneValidFrom)) {
        errors.push({
          rowIndex,
          field: 'laneValidFrom',
          value: lane.rawLaneValidFrom || '',
          message: `'${lane.rawLaneValidFrom}' is not a valid date format. Supported: DD/MM/YYYY, DD.MM.YY, DD-Mon-YY, YYYY-MM-DD`,
          severity: 'error'
        });
        rowsWithErrors.add(rowIndex);
        errorsByType['date_format'] = (errorsByType['date_format'] || 0) + 1;
      }

      if (!isValidParsedDate(lane.laneValidTo, lane.rawLaneValidTo)) {
        errors.push({
          rowIndex,
          field: 'laneValidTo',
          value: lane.rawLaneValidTo || '',
          message: `'${lane.rawLaneValidTo}' is not a valid date format. Supported: DD/MM/YYYY, DD.MM.YY, DD-Mon-YY, YYYY-MM-DD`,
          severity: 'error'
        });
        rowsWithErrors.add(rowIndex);
        errorsByType['date_format'] = (errorsByType['date_format'] || 0) + 1;
      }
    }
  }

  // PCT applies-to validation: percentage charges must have at least one base
  // charge code selected. Populated via the upload preview's PCT applies-to
  // selector (vendors have no access to LSP charge templates). This is a
  // hard-blocking error — a percentage with no base is undefined behaviour
  // at invoice validation time.
  rowIndex = 0;
  for (const rateCard of parsedData) {
    for (const lane of rateCard.lanes) {
      for (const charge of lane.charges ?? []) {
        if (charge.uom === 'PCT') {
          const hasBase = Array.isArray(charge.baseChargeCodeIds) && charge.baseChargeCodeIds.length > 0;
          if (!hasBase) {
            errors.push({
              rowIndex,
              field: 'baseChargeCodeIds',
              value: charge.chargeCode || '',
              message: `Percentage charge ${charge.chargeCode ? `"${charge.chargeCode}" ` : ''}on lane ${lane.originPort}->${lane.destinationPort} requires "applies to" selection — pick the base charge code(s) this percentage applies to.`,
              severity: 'error'
            });
            rowsWithErrors.add(rowIndex);
            errorsByType['percentage_applies_to_missing'] = (errorsByType['percentage_applies_to_missing'] || 0) + 1;
          }
        }
      }
      rowIndex++;
    }
  }

  const hasBlockingErrors = errors.length > 0;

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    hasBlockingErrors,
    summary: {
      totalRows: rowIndex,
      rowsWithErrors: rowsWithErrors.size,
      rowsWithWarnings: rowsWithWarnings.size,
      errorsByType
    }
  };
}

// Export helper functions for testing
export { createValidationCache };
