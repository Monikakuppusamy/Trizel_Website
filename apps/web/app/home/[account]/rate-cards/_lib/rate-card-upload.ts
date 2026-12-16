import { Database } from '~/lib/database.types';
import { SupabaseClient } from '@supabase/supabase-js';
import { createTemplateMatchingService, TemplateWithCharges, TemplateMatchResult } from '../../charge-templates/_lib/server/template-matching.service';
import { getLogger } from '@kit/shared/logger';
import { parseTemplateDate } from '~/lib/utils/date-parse';

// Debug flag - set to true only in development
const DEBUG = false; // Set to true for debugging template matching issues
const log = (...args: any[]) => DEBUG && console.log(...args);

interface RateCardRow {
  'Rate Card Name': string;
  'Supplier Code': string;
  'Forwarder Name': string;
  'Agreement Type': string;
  'Yearly Volume': string;
  'Direct or Transhipment': string;
  'Origin Country': string;
  'Origin Location': string;
  'Origin Port': string;
  'Destination Country': string;
  'Destination Location': string;
  'Destination Port': string;
  'Service Type': string;
  'Container Type': string;
  'Incoterm': string;
  'Currency': string;
  'Transit Time (Days)': string;
  'Valid From': string;
  'Valid To': string;
  'Base Rate': string;
  'BAF (Bunker Adjustment Factor)': string;
  'CAF (Currency Adjustment Factor)': string;
  'PSS (Peak Season Surcharge)': string;
  'THC Origin (Terminal Handling)': string;
  'THC Destination (Terminal Handling)': string;
  'Documentation Fee': string;
  'Customs Clearance': string;
  'Security Fee': string;
  'Other Charges': string;
  'Notes': string;
}

interface ParsedRateCard {
  /**
   * TRZ-356 · the business id (rate_cards.rate_card_id) to give the card, when the caller needs a fixed one. A durable
   * upload passes one per upload item, so a retry can remove a half-built card by that id before building it again,
   * and the (account_id, rate_card_id) unique key stops a second card for the same item. Absent: a random id, as before.
   */
  rateCardBusinessId?: string;
  rateCardName: string;
  supplierCode: string;
  forwarderName: string;
  agreementType: string;
  yearlyVolume: string;
  directOrTransshipment: string;
  effectiveFrom: string;
  effectiveTo: string;
  lanes: ParsedLanePair[];
  // Genuine duplicates (same chargeCode + uom + currency on the same lane)
  // that the parser summed into a single ParsedCharge. Surfaced to the user
  // as an informational notice so they can confirm the sum is correct and
  // spot any accidental double-entries in their CSV. Different-currency
  // occurrences of the same (chargeCode, uom) are NOT duplicates — they are
  // preserved as distinct ParsedCharge rows and never appear here.
  summedDuplicates?: SummedDuplicateCharge[];
}

// Structured record for a charge that was summed during parsing because the
// CSV had multiple lines with the same (chargeCode, uom, currency) on the
// same lane. Persisted to approval_metadata.summed_charges and rendered on
// the upload summary dialog + the rate card detail page.
//
// Matches RC-24 rule 1: genuine duplicates are summed, never silent-dropped.
interface SummedDuplicateCharge {
  laneOrigin: string;       // e.g. "CNSHA"
  laneDestination: string;  // e.g. "AUSYD"
  chargeCode: string;
  chargeName?: string;
  uom: string;
  currency: string;         // shared currency of all summed occurrences
  occurrences: number[];    // individual amounts in order of appearance, e.g. [615, 200]
  total: number;            // sum of all occurrences
}

interface ParsedLanePair {
  originCountry: string;
  originLocation: string;
  originPort: string;
  destinationCountry: string;
  destinationLocation: string;
  destinationPort: string;
  serviceType: string;
  containerType: string;
  incoterm: string;
  currency: string;
  transitTime: number;
  charges: ParsedCharge[];
  notes: string;
  laneValidFrom?: string;
  laneValidTo?: string;
  serviceScope?: 'DOOR_TO_DOOR' | 'DOOR_TO_PORT' | 'PORT_TO_PORT' | 'PORT_TO_DOOR';
  directOrTransshipment?: string;
  shippingLine?: string; // Carrier/Shipping Line (may contain multiple separated by /)
  dndOrigin?: number; // D&D Origin days
  dndDestination?: number; // D&D Destination days
  transportMode?: string; // Sea, Air, Road, Rail
}

interface ParsedCharge {
  name: string;
  amount: number;
  type: 'origin' | 'ptp' | 'destination' | 'management';
  chargeCode?: string; // Vendor's charge code (e.g., "3038")
  vendorChargeName?: string; // Vendor's name for the charge
  currency?: string; // Charge-specific currency (for multi-currency support)
  uom?: string; // Unit of measurement (e.g., "per container", "per kg")
  // For percentage charges (uom === 'percentage'): the internal Trizel charge
  // code UUIDs that this % applies to. Populated by the upload preview UI
  // (vendor picks base charges via the applies-to selector), not by the
  // parser itself — the CSV has no way to carry this. Persisted to
  // rate_card_charges.base_charge_code_ids on INSERT.
  baseChargeCodeIds?: string[];
}

// Currency section type for determining which currency column to use
type CurrencySection = 'origin' | 'ptp' | 'destination' | 'management';

// Interface for charge column metadata - supports duplicate charge codes with different UOMs
interface ChargeColumnInfo {
  chargeCode: string;
  columnIndex: number;
  chargeName: string;
  uom: string;
  amount: string;
  currencySection?: CurrencySection; // Legacy: kept for backward compat but no longer used for segment
  resolvedCurrency?: string; // Actual currency value resolved from nearest currency column
}

// Valid UOM short codes from the units_of_measurement table.
// All write paths (CSV upload, edit form, charge templates) now store
// these canonical codes so there is one format in the DB.
const VALID_UOM_VALUES = [
  'CNTR', 'FEU', 'TEU',       // Container
  'SHPT', 'BL', 'CNSGN',      // Shipment
  'CBM', 'CFT', 'LTR',        // Volume
  'KG', 'LBS', 'LT', 'MT', 'TON', // Weight
  'DOC', 'EA', 'LS', 'PCS', 'SET', 'UNIT', // Piece
  'DAY', 'HOUR', 'WEEK',      // Time
  'PCT',                        // Percentage
];

// UOM normalization mapping — maps any CSV variation to the canonical
// short code from units_of_measurement. Consistent with charge templates
// and the edit form, which also store short codes.
const UOM_NORMALIZATION_MAP: { [key: string]: string } = {
  // Container variations → CNTR
  'per container': 'CNTR', 'per cont': 'CNTR', 'per cntr': 'CNTR',
  'container': 'CNTR', 'cnt': 'CNTR', 'per cnt': 'CNTR', 'cntr': 'CNTR',
  // TEU
  'per teu': 'TEU', 'teu': 'TEU',
  // FEU
  'per feu': 'FEU', 'feu': 'FEU',

  // Shipment variations → SHPT
  'per shipment': 'SHPT', 'shipment': 'SHPT', 'per shpmt': 'SHPT', 'shpmt': 'SHPT',
  // Bill of Lading → BL
  'per bl': 'BL', 'per b/l': 'BL', 'bl': 'BL', 'b/l': 'BL',

  // Volume → CBM
  'per cbm': 'CBM', 'cbm': 'CBM', 'per m3': 'CBM', 'm3': 'CBM',

  // Weight → KG / MT
  'per kg': 'KG', 'kg': 'KG', 'per kilogram': 'KG', 'kilogram': 'KG',
  'per ton': 'MT', 'ton': 'MT', 'per mt': 'MT', 'mt': 'MT', 'per metric ton': 'MT',

  // Piece → DOC / UNIT / EA / LS
  'per document': 'DOC', 'per doc': 'DOC', 'document': 'DOC', 'doc': 'DOC',
  'per unit': 'UNIT', 'unit': 'UNIT', 'each': 'EA', 'per each': 'EA', 'ea': 'EA',

  // Time → HOUR / DAY
  'per hour': 'HOUR', 'per hr': 'HOUR', 'hour': 'HOUR', 'hr': 'HOUR', 'hrs': 'HOUR',
  'per day': 'DAY', 'day': 'DAY', 'daily': 'DAY',

  // Percentage → PCT
  'percentage': 'PCT', 'percent': 'PCT', '%': 'PCT',
  'pct': 'PCT', 'pct.': 'PCT', '%-age': 'PCT',

  // Fixed → LS (Lump Sum)
  'fixed': 'LS', 'flat': 'LS', 'lump sum': 'LS', 'lumpsum': 'LS',
};

/**
 * Normalizes a UOM value from CSV to a canonical short code.
 * @param uomValue - The raw UOM value from CSV
 * @returns Short code from units_of_measurement or 'CNTR' as default
 */
function normalizeUOM(uomValue: string | undefined | null): string {
  if (!uomValue || uomValue.trim() === '') {
    return 'CNTR'; // Default UOM
  }

  const normalized = uomValue.trim().toLowerCase();

  // Check direct mapping
  if (UOM_NORMALIZATION_MAP[normalized]) {
    return UOM_NORMALIZATION_MAP[normalized];
  }

  // Check if it's already a valid short code (case-insensitive)
  const upper = uomValue.trim().toUpperCase();
  if (VALID_UOM_VALUES.includes(upper)) {
    return upper;
  }

  // Log warning for unmapped UOM
  log(`Warning: UOM value "${uomValue}" not recognized, defaulting to "CNTR"`);
  return 'CNTR';
}

/**
 * Checks if a row appears to be a UOM row based on its values
 * UOM rows typically contain values like "Per Container", "Per BL", "Per CBM", etc.
 * @param rowValues - Array of string values from a CSV row
 * @returns true if the row appears to be a UOM row
 */
export function isUOMRow(rowValues: string[]): boolean {
  // UOM patterns to look for
  const uomPatterns = [
    /^per\s+/i,           // "Per Container", "Per BL", etc.
    /^per$/i,             // Just "Per"
    /container$/i,        // "Per Container"
    /^cntr$/i,            // "CNTR" (Container abbreviation)
    /shipment$/i,         // "Per Shipment"
    /^shpt$/i,            // "SHPT" (Shipment abbreviation)
    /^bl$/i,              // "BL"
    /^b\/l$/i,            // "B/L"
    /^cbm$/i,             // "CBM"
    /^m3$/i,              // "M3"
    /^kg$/i,              // "KG"
    /^ton$/i,             // "Ton"
    /^mt$/i,              // "MT" (Metric Ton)
    /^teu$/i,             // "TEU"
    /^each$/i,            // "Each"
    /^ea$/i,              // "EA" (Each abbreviation)
    /^unit$/i,            // "Unit"
    /^document$/i,        // "Document"
    /^doc$/i,             // "Doc"
    /^percentage$/i,      // "Percentage"
    /^%$/,                // "%"
    /^fixed$/i,           // "Fixed"
    /^flat$/i,            // "Flat"
    /^lump\s*sum$/i,      // "Lump Sum"
    /^entry$/i,           // "ENTRY" (Customs entry)
    /^pcs$/i,             // "PCS" (Pieces)
    /^pc$/i,              // "PC" (Piece)
    /^set$/i,             // "SET"
    /^lot$/i              // "LOT"
  ];

  // Count how many values match UOM patterns (excluding empty values)
  let matchCount = 0;
  let nonEmptyCount = 0;

  // Only check values in charge code column positions (typically columns 20+)
  const chargeCodeStartIndex = 20;
  const relevantValues = rowValues.slice(chargeCodeStartIndex);

  for (const value of relevantValues) {
    const trimmed = value?.trim();
    if (!trimmed) continue;

    nonEmptyCount++;

    for (const pattern of uomPatterns) {
      if (pattern.test(trimmed)) {
        matchCount++;
        break;
      }
    }
  }

  // If we found at least 3 UOM-like values and they make up > 50% of non-empty values
  // it's likely a UOM row
  return matchCount >= 3 && (nonEmptyCount === 0 || matchCount / nonEmptyCount > 0.5);
}

// Helper function to parse CSV respecting quoted fields with newlines
function parseCSVRows(content: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;
  let i = 0;

  // Remove BOM if present
  if (content.charCodeAt(0) === 0xFEFF) {
    content = content.substring(1);
  }

  while (i < content.length) {
    const char = content[i];
    const nextChar = content[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        // Escaped quote
        currentField += '"';
        i += 2;
      } else {
        // Toggle quote state
        inQuotes = !inQuotes;
        i++;
      }
    } else if (char === ',' && !inQuotes) {
      // End of field
      currentRow.push(currentField.trim());
      currentField = '';
      i++;
    } else if ((char === '\n' || char === '\r') && !inQuotes) {
      // End of row
      currentRow.push(currentField.trim());
      if (currentRow.some(f => f)) { // Skip completely empty rows
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
      // Skip \r\n combination
      if (char === '\r' && nextChar === '\n') {
        i += 2;
      } else {
        i++;
      }
    } else if (char === '\r' && inQuotes) {
      // Strip \r inside quoted fields so headers like "Transit time\r\n(Days)"
      // become "Transit time\n(Days)" — consistent with JS string literals.
      i++;
    } else {
      // Regular character
      currentField += char;
      i++;
    }
  }

  // Add last field and row if exists
  if (currentField || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some(f => f)) {
      rows.push(currentRow);
    }
  }

  return rows;
}

// Store charge code names from row 2 (if DPWorld format)
let chargeCodeNames: { [key: string]: string } = {};

// Store charge code UOMs from row 2 (if UOM row present in DPWorld format)
let chargeCodeUOMs: { [key: string]: string } = {};

// Store charge columns info - supports duplicate charge codes by tracking column index
// Key format: `${columnIndex}_${chargeCode}` to ensure uniqueness
const chargeColumnsInfo: ChargeColumnInfo[] = [];

/**
 * Determines the currency section for a charge column based on its position
 * relative to currency column headers.
 * @param columnIndex - The index of the charge column
 * @param currencyColumnPositions - Object containing indices of currency columns
 * @returns The currency section this charge belongs to
 */
/**
 * Finds the nearest currency column to the left of a charge column.
 * Returns the column index of that currency column, or -1 if none found.
 */
function findNearestCurrencyColumnIndex(
  chargeColumnIndex: number,
  sortedCurrencyPositions: number[]
): number {
  let nearest = -1;
  for (const pos of sortedCurrencyPositions) {
    if (pos < chargeColumnIndex) {
      nearest = pos;
    } else {
      break;
    }
  }
  return nearest;
}

export function parseCSVContent(content: string): RateCardRow[] {
  // Parse CSV properly handling quoted fields with newlines
  const rows = parseCSVRows(content);

  if (rows.length < 3) {
    console.error('CSV file has too few rows:', rows.length);
    return [];
  }

  // Check if first row contains charge codes (DPWorld format)
  const firstRowValues = rows[0]!;
  const hasChargeCodesInFirstRow = firstRowValues.slice(20).some(val => isChargeCodeColumn(val));

  log('First row sample (checking for charge codes):', firstRowValues.slice(20, 30));

  let headers: string[];
  let dataStartRow: number;
  const chargeNameMappings: { [key: string]: string } = {};
  const chargeUOMMappings: { [key: string]: string } = {};
  // Track charge columns by index to handle duplicate charge codes with different UOMs
  const chargeColumnsByIndex: Map<number, { chargeCode: string; chargeName: string; uom: string; currencyColumnIndex: number }> = new Map();

  // Currency column positions - hoisted to function scope so row parsing can access them
  const currencyColumnPositions = {
    origin: -1,
    ptp: -1,
    destination: -1
  };

  // All currency column positions (sorted), used to find the nearest currency column to the left of a charge
  let allCurrencyColumnPositions: number[] = [];

  if (hasChargeCodesInFirstRow) {
    // DPWorld format detected - now check for UOM row
    log('Detected DPWorld format with charge codes in row 1');

    // Check if Row 1 (index 1) is a UOM row
    const secondRowValues = rows[1]!;
    const hasUOMRow = isUOMRow(secondRowValues);

    // Determine header row index based on format
    const headerRowIndex = hasUOMRow ? 2 : 1;
    headers = rows[headerRowIndex]!;

    headers.forEach((header, index) => {
      const headerLower = header.toLowerCase().trim();
      if (headerLower === 'org currency' || headerLower === 'origin currency') {
        currencyColumnPositions.origin = index;
        log(`Found Origin Currency column at index ${index}`);
      } else if (headerLower === 'ptp  currency' || headerLower === 'ptp currency') {
        currencyColumnPositions.ptp = index;
        log(`Found PTP Currency column at index ${index}`);
      } else if (headerLower === 'destination charge currency' || headerLower === 'dest currency') {
        currencyColumnPositions.destination = index;
        log(`Found Destination Charge Currency column at index ${index}`);
      }
    });

    // If no named currency columns found, detect plain "Currency" columns by position
    // This handles CSVs like CIMC where all currency headers are just "Currency"
    if (currencyColumnPositions.origin === -1 && currencyColumnPositions.ptp === -1 && currencyColumnPositions.destination === -1) {
      const plainCurrencyPositions: number[] = [];
      headers.forEach((header, index) => {
        if (header.toLowerCase().trim() === 'currency') {
          plainCurrencyPositions.push(index);
        }
      });

      if (plainCurrencyPositions.length >= 3) {
        currencyColumnPositions.origin = plainCurrencyPositions[0]!;
        currencyColumnPositions.ptp = plainCurrencyPositions[1]!;
        currencyColumnPositions.destination = plainCurrencyPositions[2]!;
        log(`Detected ${plainCurrencyPositions.length} plain "Currency" columns at positions ${plainCurrencyPositions.join(', ')}, mapping to origin/ptp/destination`);
      } else if (plainCurrencyPositions.length === 2) {
        currencyColumnPositions.origin = plainCurrencyPositions[0]!;
        currencyColumnPositions.destination = plainCurrencyPositions[1]!;
        log(`Detected 2 plain "Currency" columns at positions ${plainCurrencyPositions.join(', ')}, mapping to origin/destination`);
      }
    }

    log('Currency column positions:', currencyColumnPositions);

    // Build sorted list of all currency column positions for nearest-left lookup
    allCurrencyColumnPositions = [
      currencyColumnPositions.origin,
      currencyColumnPositions.ptp,
      currencyColumnPositions.destination
    ].filter(pos => pos >= 0);

    // Also include any additional "Currency" columns not in the named set
    headers.forEach((header, index) => {
      const headerLower = header.toLowerCase().trim();
      if ((headerLower === 'currency' || headerLower.endsWith('currency')) && !allCurrencyColumnPositions.includes(index)) {
        allCurrencyColumnPositions.push(index);
      }
    });
    allCurrencyColumnPositions.sort((a, b) => a - b);
    log('All currency column positions (sorted):', allCurrencyColumnPositions);

    if (hasUOMRow) {
      // New format with UOM row:
      // Row 0: Charge codes (1024, 1027, etc.)
      // Row 1: UOM values (Per Container, Per BL, Per CBM, etc.)
      // Row 2: Headers - contains the actual charge names
      // Row 3+: Data rows
      log('Detected UOM row in row 2');

      // Build mappings for each charge column by index
      // This allows the same charge code to appear multiple times with different UOMs
      firstRowValues.forEach((chargeCode, index) => {
        if (isChargeCodeColumn(chargeCode)) {
          const uomValue = secondRowValues[index]?.trim() || '';
          const normalizedUom = normalizeUOM(uomValue);
          const chargeName = headers[index] || '';

          // Find the nearest currency column to the left of this charge
          const currencyColumnIndex = findNearestCurrencyColumnIndex(index, allCurrencyColumnPositions);

          // Store by index to handle duplicates
          chargeColumnsByIndex.set(index, {
            chargeCode,
            chargeName,
            uom: normalizedUom,
            currencyColumnIndex
          });

          // Also maintain legacy mappings (last one wins for duplicate codes)
          chargeUOMMappings[chargeCode] = normalizedUom;
          chargeNameMappings[chargeCode] = chargeName;

          log(`Column ${index}: Charge code ${chargeCode} -> Name: ${chargeName}, UOM: ${normalizedUom}, CurrencyCol: ${currencyColumnIndex}`);
        }
      });

      // Start parsing data from row 3 (index 3)
      dataStartRow = 3;
    } else {
      // Original DPWorld format without UOM row:
      // Row 0: Charge codes (1024, 1027, etc.)
      // Row 1: Headers - contains the actual charge names
      // Row 2+: Data rows
      log('No UOM row detected, using original DPWorld format');

      // Build mappings for each charge column by index
      firstRowValues.forEach((chargeCode, index) => {
        if (isChargeCodeColumn(chargeCode)) {
          const chargeName = headers[index] || '';

          // Find the nearest currency column to the left of this charge
          const currencyColumnIndex = findNearestCurrencyColumnIndex(index, allCurrencyColumnPositions);

          // Store by index with default UOM
          chargeColumnsByIndex.set(index, {
            chargeCode,
            chargeName,
            uom: 'CNTR', // Default UOM
            currencyColumnIndex
          });

          // Also maintain legacy mappings
          chargeNameMappings[chargeCode] = chargeName;
          chargeUOMMappings[chargeCode] = 'CNTR';

          log(`Column ${index}: Charge code ${chargeCode} -> Name: ${chargeName}, UOM: per container (default), CurrencyCol: ${currencyColumnIndex}`);
        }
      });

      // Start parsing data from row 2 (index 2)
      dataStartRow = 2;
    }

    log('Charge code to name mappings:', chargeNameMappings);
    log('Charge code to UOM mappings:', chargeUOMMappings);
    log('Charge columns by index:', Array.from(chargeColumnsByIndex.entries()));

    // Store mappings globally for later use in groupRateCardData
    chargeCodeNames = chargeNameMappings;
    chargeCodeUOMs = chargeUOMMappings;
  } else {
    // Standard format: headers in row 1, data from row 2
    headers = firstRowValues!;
    dataStartRow = 1;

    // Reset global mappings for standard format
    chargeCodeNames = {};
    chargeCodeUOMs = {};
  }

  log('CSV Headers:', headers);
  log('Data starts at row:', dataStartRow + 1);

  const parsedRows: RateCardRow[] = [];

  for (let i = dataStartRow; i < rows.length; i++) {
    const values = rows[i]!;

    // Skip empty rows or rows with minimal data
    // A valid row should have at least Port of Loading, Port of Discharge, and Container Type
    const hasMinimalData = values.filter(v => v && v !== '').length >= 5;
    if (!hasMinimalData) continue;

    const row: any = {};

    headers.forEach((header, index) => {
      row[header] = values[index] || '';
    });

    // Store positional currency values for CSVs with duplicate "Currency" headers
    // When multiple columns share the same "Currency" header, only the last value survives
    // in `row['Currency']`. Store each position's value under a canonical key.
    if (currencyColumnPositions.origin >= 0) {
      row['_origin_currency_value'] = values[currencyColumnPositions.origin] || '';
    }
    if (currencyColumnPositions.ptp >= 0) {
      row['_ptp_currency_value'] = values[currencyColumnPositions.ptp] || '';
    }
    if (currencyColumnPositions.destination >= 0) {
      row['_dest_currency_value'] = values[currencyColumnPositions.destination] || '';
    }

    // Add charge code columns if they exist
    // Use the index-based mapping to support duplicate charge codes with different UOMs
    if (hasChargeCodesInFirstRow) {
      // Create an array to store all charges for this row
      // This handles duplicate charge codes with different UOMs
      const chargesArray: ChargeColumnInfo[] = [];

      chargeColumnsByIndex.forEach((columnInfo, columnIndex) => {
        const amount = values[columnIndex] || '';
        // Resolve the actual currency value from the nearest currency column to the left
        const resolvedCurrency = columnInfo.currencyColumnIndex >= 0
          ? (values[columnInfo.currencyColumnIndex]?.trim() || 'AUD')
          : 'AUD';

        if (amount) {
          chargesArray.push({
            chargeCode: columnInfo.chargeCode,
            columnIndex,
            chargeName: columnInfo.chargeName,
            uom: columnInfo.uom,
            amount,
            resolvedCurrency
          });
        }

        // Also store legacy format for backward compatibility
        // Use composite key for duplicate charge codes: chargeCode_columnIndex
        const compositeKey = `${columnInfo.chargeCode}_col${columnIndex}`;
        row[compositeKey] = amount;
        row[`_chargeName_${compositeKey}`] = columnInfo.chargeName;
        row[`_chargeUOM_${compositeKey}`] = columnInfo.uom;
        row[`_resolvedCurrency_${compositeKey}`] = resolvedCurrency;

        // Also store by just charge code (last one wins for duplicates - legacy behavior)
        row[columnInfo.chargeCode] = amount;
        row[`_chargeName_${columnInfo.chargeCode}`] = columnInfo.chargeName;
        row[`_chargeUOM_${columnInfo.chargeCode}`] = columnInfo.uom;
        row[`_resolvedCurrency_${columnInfo.chargeCode}`] = resolvedCurrency;
      });

      // Store the charges array as metadata for proper handling of duplicates
      row['_chargesArray'] = chargesArray;
    }

    // Skip rows that don't have essential fields
    if (!row['Port of Loading'] || !row['Port of Discharge'] || !row['Container Type']) {
      log('Skipping row with missing essential fields:', {
        'Port of Loading': row['Port of Loading'],
        'Port of Discharge': row['Port of Discharge'],
        'Container Type': row['Container Type']
      });
      continue;
    }

    log('Parsed CSV row:', {
      'Port of Loading': row['Port of Loading'],
      'Port of Discharge': row['Port of Discharge'],
      'Forwarder': row['Forwarder'],
      'Container Type': row['Container Type'],
      'Transit time (Days)': row['Transit time (Days)'] || row['Transit time\n(Days)']
    });

    parsedRows.push(row as RateCardRow);
  }

  log('Total parsed rows:', parsedRows.length);

  return parsedRows;
}

// Thin adapter preserving the old (string) -> (string | null) signature.
// The shared parseTemplateDate returns { value, error?, imputedYear? }; rate-card
// callers only care about the parsed value (their upstream validation already
// surfaces invalid-date errors via rate-card-validation.ts). See Phase 38 D-01
// for the extraction rationale.
function parseDate(dateString: string): string | null {
  return parseTemplateDate(dateString).value;
}

// Helper function to map DB segment values (ORG, PTP, DEST, MGMT) to parsed charge types
function mapDbSegmentToType(dbSegment?: string): 'origin' | 'ptp' | 'destination' | 'management' | undefined {
  if (!dbSegment) return undefined;
  switch (dbSegment.toUpperCase()) {
    case 'ORG': return 'origin';
    case 'PTP': return 'ptp';
    case 'DEST': return 'destination';
    case 'MGMT': return 'management';
    default: return undefined;
  }
}

// Helper function to check if a column header is a charge code
function isChargeCodeColumn(header: string): boolean {
  // Check if header is numeric (like "1024", "2003", "102777", etc.)
  // Support charge codes up to 10 digits
  const trimmed = header.trim();
  return trimmed.length > 0 && !isNaN(parseInt(trimmed)) && /^\d+$/.test(trimmed);
}


/**
 * Pre-fetches all active charge codes with their DB segments.
 * Pass the result to groupRateCardData for accurate segment classification.
 */
export async function fetchChargeCodeSegmentMap(
  supabase: SupabaseClient<Database>
): Promise<Map<string, string>> {
  const { data } = await supabase
    .from('charge_codes')
    .select('charge_code, segment')
    .eq('is_active', true);
  return new Map(
    data?.map(cc => [String(cc.charge_code), cc.segment ?? '']) || []
  );
}

export function groupRateCardData(rows: RateCardRow[], chargeCodeSegmentMap?: Map<string, string>): any[] {
  const rateCardsMap = new Map<string, any>();

  log('groupRateCardData - Input rows:', rows.length);

  // Check if this is DPWorld format (has charge code columns)
  const headers = Object.keys(rows[0] || {});
  const hasChargeCodeColumns = headers.some(h => isChargeCodeColumn(h));

  // If chargeCodeNames is empty but we have charge code columns, try to reconstruct mappings
  // This happens when called from server action after client-side parsing
  if (hasChargeCodeColumns && Object.keys(chargeCodeNames).length === 0) {
    log('Warning: chargeCodeNames is empty, charge names will be missing');
    // We can't reconstruct the names here as we don't have access to the original header row
    // The names are in row 2 of the original CSV which we don't have here
  } else if (hasChargeCodeColumns && Object.keys(chargeCodeNames).length > 0) {
    log('Using charge code names from parser:', chargeCodeNames);
  }

  rows.forEach((row: any) => {
    // DPWorld format uses different column names
    const forwarder = row['Forwarder'] || row['Forwarder Name'] || '';
    const supplierCode = row['Supplier Code'] || '';
    const supplierName = row['Supplier Name'] || '';
    const validFrom = row['Valid From'] || '';
    const validTo = row['Valid To'] || '';

    // Create a unique key for grouping - using supplier code and dates
    const key = `${supplierCode}_${validFrom}_${validTo}`;

    // Parse dates - parseDate returns null for unparseable formats
    const parsedValidFrom = parseDate(validFrom);
    const parsedValidTo = parseDate(validTo);

    // Generate a better rate card name
    let rateCardName = '';
    if (supplierCode) {
      rateCardName = supplierCode;
      if (parsedValidFrom) {
        rateCardName += `_${parsedValidFrom}`;
      }
    } else {
      rateCardName = 'Rate Card';
    }

    if (!rateCardsMap.has(key)) {
      rateCardsMap.set(key, {
        rateCardName: rateCardName,
        supplierCode: supplierCode,
        forwarderName: forwarder || supplierName || supplierCode,
        agreementType: row['Agreement'] || row['Agreement Type'] || 'Standard',
        yearlyVolume: row['2025 Volume'] || row['Yearly Volume'] || '',
        directOrTransshipment: row['Direct or TX (via...)'] || row['Direct or Transhipment'] || 'Direct',
        currency: row['Currency'] || 'AUD',
        effectiveFrom: parsedValidFrom,
        effectiveTo: parsedValidTo,
        rawEffectiveFrom: validFrom,
        rawEffectiveTo: validTo,
        lanes: [],
        summedDuplicates: [] as SummedDuplicateCharge[]
      });
    }

    const rateCard = rateCardsMap.get(key)!;

    // Get incoterm from the row
    const incoterm = row['Incoterm'] || row['INCOTerm'] || row['INCOTERM'] || '';

    // Parse charges
    const charges: ParsedCharge[] = [];

    // Lane port codes used for sum-merge notices (also re-extracted further
    // down when building the lane pair object).
    const laneOriginPort = row['Port of Loading'] || row['Origin Port'] || '';
    const laneDestinationPort = row['Port of Discharge'] || row['Destination Port'] || '';

    // Per RC-24: dedupe key is (chargeCode, uom, currency). Same-key collisions
    // are SUMMED (not dropped — that's the PR #167 bug). Different-currency
    // entries with the same (chargeCode, uom) are preserved as distinct rows.
    // The map points at the ParsedCharge reference so we can mutate its amount
    // in place across 2nd/3rd/Nth occurrences, plus the live SummedDuplicate
    // record (if any) so we can append to its occurrences array.
    type SumTracker = {
      chargeRef: ParsedCharge;
      summedRecord: SummedDuplicateCharge | null;
    };
    const addedCharges = new Map<string, SumTracker>();

    // Helper: called when we see a 2nd, 3rd, ... occurrence of the same
    // (chargeCode, uom, currency) on this lane. Sums into the existing charge
    // and records the merge for the UI so the user can confirm the total.
    const applySumMerge = (tracker: SumTracker, info: { chargeCode: string; chargeName?: string; uom: string; amount: number; currency: string }) => {
      const previousTotal = tracker.chargeRef.amount;
      tracker.chargeRef.amount = previousTotal + info.amount;

      if (!tracker.summedRecord) {
        // Lazily create the summed record on the 2nd occurrence; carries both
        // the original and the incoming amount.
        tracker.summedRecord = {
          laneOrigin: laneOriginPort,
          laneDestination: laneDestinationPort,
          chargeCode: info.chargeCode,
          chargeName: info.chargeName ?? tracker.chargeRef.vendorChargeName,
          uom: info.uom,
          currency: info.currency,
          occurrences: [previousTotal, info.amount],
          total: tracker.chargeRef.amount,
        };
        rateCard.summedDuplicates.push(tracker.summedRecord);
      } else {
        // 3rd+ occurrence: append to the existing record.
        tracker.summedRecord.occurrences.push(info.amount);
        tracker.summedRecord.total = tracker.chargeRef.amount;
      }
    };

    // First, check if we have _chargesArray (new format with proper duplicate handling)
    const chargesArray = row['_chargesArray'] as ChargeColumnInfo[] | undefined;

    if (chargesArray && chargesArray.length > 0) {
      // Use the charges array which properly handles duplicate charge codes
      chargesArray.forEach((chargeInfo) => {
        const amount = parseFloat(chargeInfo.amount);
        if (amount > 0) {
          // DB segment is source of truth for charge type classification.
          const segment = mapDbSegmentToType(chargeCodeSegmentMap?.get(chargeInfo.chargeCode))
            || 'management';

          // Use currency resolved at parse time from nearest currency column to the left
          const currency = chargeInfo.resolvedCurrency || 'AUD';

          // RC-24: composite key includes currency. Same-currency duplicates
          // sum; different-currency entries stay as distinct rows.
          const compositeKey = `${chargeInfo.chargeCode}_${chargeInfo.uom}_${currency}`;

          const existingTracker = addedCharges.get(compositeKey);
          if (!existingTracker) {
            const newCharge: ParsedCharge = {
              name: chargeInfo.chargeName || `Charge ${chargeInfo.chargeCode}`,
              amount: amount,
              type: segment,
              chargeCode: chargeInfo.chargeCode,
              vendorChargeName: chargeInfo.chargeName,
              currency: currency,
              uom: chargeInfo.uom
            };
            charges.push(newCharge);
            addedCharges.set(compositeKey, { chargeRef: newCharge, summedRecord: null });

            log(`Added charge from array: Code=${chargeInfo.chargeCode}, Name=${chargeInfo.chargeName}, Amount=${amount}, Currency=${currency}, UOM=${chargeInfo.uom}, Segment=${segment}, Section=${chargeInfo.currencySection}`);
          } else {
            // Genuine duplicate — same code + uom + currency on same lane.
            // Per RC-24 rule 1 / store-summing analogy: sum, never drop.
            applySumMerge(existingTracker, {
              chargeCode: chargeInfo.chargeCode,
              chargeName: chargeInfo.chargeName,
              uom: chargeInfo.uom,
              amount,
              currency,
            });
            log(`Summed duplicate charge: Code=${chargeInfo.chargeCode}, UOM=${chargeInfo.uom}, Currency=${currency}, new_total=${existingTracker.chargeRef.amount}`);
          }
        }
      });
    } else if (hasChargeCodeColumns) {
      // Fallback: Use legacy charge code columns (last value wins for duplicates)
      headers.forEach(header => {
        if (isChargeCodeColumn(header)) {
          const amountStr = row[header] || row[header as keyof RateCardRow] || '';
          const amount = parseFloat(amountStr as string);
          if (amount > 0) {
            // Try to get charge name from row metadata first (preserved from parsing)
            // This ensures names are available even when processed on server
            const chargeNameFromRow = row[`_chargeName_${header}`];
            const chargeName = chargeNameFromRow || chargeCodeNames[header] || `Charge ${header}`;

            // Get UOM from row metadata or global mapping
            const uomFromRow = row[`_chargeUOM_${header}`];
            const uom = uomFromRow || chargeCodeUOMs[header] || 'CNTR';

            // DB segment is source of truth for charge type classification.
            const segment = mapDbSegmentToType(chargeCodeSegmentMap?.get(header))
              || 'management';

            // Use currency resolved at parse time from nearest currency column
            const resolvedCurrencyFromRow = row[`_resolvedCurrency_${header}`] as string | undefined;
            const currency = resolvedCurrencyFromRow || 'AUD';

            // RC-24: composite key includes currency. Mirrors the chargesArray
            // path: same-currency duplicates are summed; different-currency
            // entries with the same (code, uom) are preserved as distinct rows.
            const compositeKey = `${header}_${uom}_${currency}`;

            const existingTracker = addedCharges.get(compositeKey);
            if (!existingTracker) {
              const newCharge: ParsedCharge = {
                name: chargeName, // Use the actual charge name from the CSV
                amount: amount,
                type: segment,
                chargeCode: header, // Store the vendor charge code
                vendorChargeName: chargeName, // Store the vendor's name for the charge
                currency: currency, // Store charge-specific currency
                uom: uom // Store UOM from CSV or default
              };
              charges.push(newCharge);
              addedCharges.set(compositeKey, { chargeRef: newCharge, summedRecord: null });

              log(`Added charge: Code=${header}, Name=${chargeName}, Amount=${amount}, Currency=${currency}, UOM=${uom}, Segment=${segment}`);
            } else {
              // Genuine duplicate via the legacy column path. Sum, don't drop.
              applySumMerge(existingTracker, {
                chargeCode: header,
                chargeName: typeof chargeName === 'string' ? chargeName : undefined,
                uom,
                amount,
                currency,
              });
              log(`Summed duplicate charge (legacy path): Code=${header}, UOM=${uom}, Currency=${currency}, new_total=${existingTracker.chargeRef.amount}`);
            }
          }
        }
      });
    }

    // Only use standard column name fallback when NO charge codes were extracted above.
    // When charge codes are present, all charges come from the charge code mapping;
    // running this fallback too would create duplicates (e.g., "Documentation Fee" $75, "Customs Clearance" $145).
    if (charges.length === 0) {
    // Origin charges
    if (parseFloat(row['THC Origin (Terminal Handling)']) > 0) {
      charges.push({
        name: 'THC Origin',
        amount: parseFloat(row['THC Origin (Terminal Handling)']),
        type: 'origin',
        uom: 'CNTR' // Default UOM for standard format
      });
    }

    // Port-to-Port charges
    if (parseFloat(row['Base Rate']) > 0) {
      charges.push({
        name: 'Base Rate',
        amount: parseFloat(row['Base Rate']),
        type: 'ptp',
        uom: 'CNTR'
      });
    }

    if (parseFloat(row['BAF (Bunker Adjustment Factor)']) > 0) {
      charges.push({
        name: 'BAF',
        amount: parseFloat(row['BAF (Bunker Adjustment Factor)']),
        type: 'ptp',
        uom: 'CNTR'
      });
    }

    if (parseFloat(row['CAF (Currency Adjustment Factor)']) > 0) {
      charges.push({
        name: 'CAF',
        amount: parseFloat(row['CAF (Currency Adjustment Factor)']),
        type: 'ptp',
        uom: 'CNTR'
      });
    }

    if (parseFloat(row['PSS (Peak Season Surcharge)']) > 0) {
      charges.push({
        name: 'PSS',
        amount: parseFloat(row['PSS (Peak Season Surcharge)']),
        type: 'ptp',
        uom: 'CNTR'
      });
    }

    // Destination charges
    if (parseFloat(row['THC Destination (Terminal Handling)']) > 0) {
      charges.push({
        name: 'THC Destination',
        amount: parseFloat(row['THC Destination (Terminal Handling)']),
        type: 'destination',
        uom: 'CNTR'
      });
    }

    if (parseFloat(row['Customs Clearance']) > 0) {
      charges.push({
        name: 'Customs Clearance',
        amount: parseFloat(row['Customs Clearance']),
        type: 'destination',
        uom: 'SHPT'
      });
    }

    // Management charges
    if (parseFloat(row['Documentation Fee']) > 0) {
      charges.push({
        name: 'Documentation Fee',
        amount: parseFloat(row['Documentation Fee']),
        type: 'management',
        uom: 'SHPT'
      });
    }

    if (parseFloat(row['Security Fee']) > 0) {
      charges.push({
        name: 'Security Fee',
        amount: parseFloat(row['Security Fee']),
        type: 'management',
        uom: 'CNTR'
      });
    }

    if (parseFloat(row['Other Charges']) > 0) {
      charges.push({
        name: 'Other Charges',
        amount: parseFloat(row['Other Charges']),
        type: 'management',
        uom: 'UNIT'
      });
    }
    } // end: if (charges.length === 0) — standard column name fallback

    // Determine service scope based on locations
    let serviceScope: 'DOOR_TO_DOOR' | 'DOOR_TO_PORT' | 'PORT_TO_PORT' | 'PORT_TO_DOOR' = 'PORT_TO_PORT';

    // DPWorld format columns
    const originLocation = row['Origin Location'] || '';
    const portOfLoading = row['Port of Loading'] || row['Origin Port'] || '';
    const portOfDischarge = row['Port of Discharge'] || row['Destination Port'] || '';
    const deliveryLocation = row['Delivery Location'] || row['Destination Location'] || '';

    // Process locations - if UNECE, treat as empty (port-based)
    // but we'll show "UNECE" in UI when location is null
    const processedOriginLocation = (originLocation === 'UNECE') ? '' : (originLocation || '');
    const processedDeliveryLocation = (deliveryLocation === 'UNECE') ? '' : (deliveryLocation || '');

    if (processedOriginLocation && processedDeliveryLocation) {
      serviceScope = 'DOOR_TO_DOOR';
    } else if (processedOriginLocation && !processedDeliveryLocation) {
      serviceScope = 'DOOR_TO_PORT';
    } else if (!processedOriginLocation && processedDeliveryLocation) {
      serviceScope = 'PORT_TO_DOOR';
    }

    // Get transit time from correct column (handle newline/CRLF in header)
    const transitTimeStr = row['Transit time\n(Days)'] || row['Transit time (Days)'] || row['Transit Time (Days)'] || '0';
    const transitTime = parseInt(transitTimeStr.toString().replace(/\D/g, '')) || 0;

    // Get D&D (Demurrage & Detention) days
    const dndOrigin = parseInt(row['D&D Origin'] || '0') || 0;
    const dndDestination = parseInt(row['D&D Destination'] || '0') || 0;

    // Get Shipping Line/Carrier - handle multiple carriers separated by /
    const shippingLineRaw = row['Shipping Line'] || row['Shipping Line '] || row['Carrier'] || '';
    // For now, store as-is. In future, we can split and create multiple carrier associations
    const shippingLine = shippingLineRaw;

    // Determine transport mode based on shipment mode
    const shipmentMode = row['SHIPMENT MODE'] || row['Service Type'] || 'FCL';
    let transportMode = 'sea'; // default
    if (shipmentMode) {
      const mode = shipmentMode.toUpperCase();
      if (mode === 'FCL' || mode === 'LCL' || mode === 'RO_RO' || mode === 'BREAK_BULK' || mode.includes('REEF')) {
        transportMode = 'sea';
      } else if (mode === 'AIR' || mode === 'AIR_FREIGHT') {
        transportMode = 'air';
      } else if (mode === 'ROAD' || mode === 'TRUCK' || mode === 'LTL' || mode === 'FTL') {
        transportMode = 'road';
      } else if (mode === 'RAIL') {
        transportMode = 'rail';
      }
    }

    rateCard.lanes.push({
      originCountry: row['Origin Country'] || '',
      originLocation: processedOriginLocation,
      originPort: portOfLoading,
      destinationCountry: row['Import Country Region'] || row['Destination Country'] || '',
      destinationLocation: processedDeliveryLocation,
      destinationPort: portOfDischarge,
      serviceType: shipmentMode,
      containerType: row['Container Type'] || '',
      incoterm: incoterm,
      currency: row['Currency'] || 'AUD',
      transitTime: transitTime,
      charges,
      notes: row['Notes'] || '',
      laneValidFrom: (row['Lane Valid From'] || row['Valid From']) ? (parseDate(row['Lane Valid From'] || row['Valid From']) ?? undefined) : undefined,
      laneValidTo: (row['Lane Valid To'] || row['Valid To']) ? (parseDate(row['Lane Valid To'] || row['Valid To']) ?? undefined) : undefined,
      rawLaneValidFrom: row['Lane Valid From'] || row['Valid From'] || undefined,
      rawLaneValidTo: row['Lane Valid To'] || row['Valid To'] || undefined,
      serviceScope: serviceScope,
      directOrTransshipment: row['Direct or TX (via...)'] || row['Direct or Transhipment'] || null,
      shippingLine: shippingLine,
      dndOrigin: dndOrigin,
      dndDestination: dndDestination,
      transportMode: transportMode
    });
  });

  const result = Array.from(rateCardsMap.values());
  log('groupRateCardData - Output:', JSON.stringify(result, null, 2));
  return result;
}

// Helper function to validate UNLOCODE format (2 letter country + 3 letter location)
function isValidUNLOCODE(code: string): boolean {
  if (!code) return true; // Empty is valid (for optional fields)
  // UNLOCODE format: 2 letter country code + 3 letter location code (e.g., SGSIN, USNYC)
  return /^[A-Z]{2}[A-Z0-9]{3}$/.test(code.toUpperCase());
}

// Helper function to get or create carrier
async function getOrCreateCarrier(
  supabase: SupabaseClient<Database>,
  carrierName: string,
  accountId: string
): Promise<string | null> {
  if (!carrierName || carrierName.trim() === '') return null;

  const trimmedName = carrierName.trim().toUpperCase();

  // Query: select id as carrier_id from public.carriers where carrier_code = 'CMDU'
  // Check for carriers with active or pending_review status
  log(`Looking for carrier: ${trimmedName}`);
  const { data: existingCarrier, error: searchError } = await supabase
    .from('carriers')
    .select('id')
    .eq('carrier_code', trimmedName)
    .in('status', ['active', 'pending_review'])
    .maybeSingle();

  if (searchError) {
    console.error('Error searching for carrier:', searchError);
  }

  if (existingCarrier) {
    log(`Found existing carrier ${trimmedName}: ${existingCarrier.id}`);
    return existingCarrier.id;
  }

  // If not found by code, try by name (active or pending_review)
  const { data: carrierByName } = await supabase
    .from('carriers')
    .select('id')
    .eq('carrier_name', trimmedName)
    .in('status', ['active', 'pending_review'])
    .maybeSingle();

  if (carrierByName) {
    log(`Found existing carrier by name ${trimmedName}: ${carrierByName.id}`);
    return carrierByName.id;
  }

  // Create new carrier with pending_review status
  log(`Creating new pending carrier: ${trimmedName}`);
  const { data: newCarrier, error } = await supabase
    .from('carriers')
    .insert({
      carrier_code: trimmedName,
      carrier_name: trimmedName,
      status: 'pending_review',
      submitted_by_account_id: accountId,
      description: 'Pending review - auto-created from rate card upload'
    })
    .select('id')
    .single();

  if (error) {
    // Handle unique constraint violation (concurrent uploads)
    if (error.code === '23505') {
      log(`Concurrent insert detected for carrier ${trimmedName}, re-fetching...`);
      const { data: refetched } = await supabase
        .from('carriers')
        .select('id')
        .eq('carrier_code', trimmedName)
        .in('status', ['active', 'pending_review'])
        .maybeSingle();

      if (refetched) {
        log(`Re-fetched carrier ${trimmedName}: ${refetched.id}`);
        return refetched.id;
      }
    }

    console.error('Error creating carrier:', error);
    return null;
  }

  log(`Created new pending carrier ${trimmedName}: ${newCarrier.id}`);
  return newCarrier.id;
}

// Helper function to get container type and size IDs
// Container value like "40HC DRY" needs to be parsed properly
async function getContainerTypeAndSizeIds(
  supabase: SupabaseClient<Database>,
  containerValue: string
): Promise<{ typeId: string | null; sizeId: string | null }> {
  if (!containerValue) return { typeId: null, sizeId: null };

  const trimmedValue = containerValue.trim().toUpperCase();
  log(`Parsing container value: ${trimmedValue}`);

  // Parse container value: "40HC DRY" -> size="40HC", type="fcl" (since DRY means FCL)
  // "20GP REEFER" -> size="20RF", type="fcl"
  // "40HC" -> size="40HC", type="fcl"
  let containerSizeCode = '';
  let containerTypeEnum = 'fcl'; // Default to FCL

  // Split by space to get size and type info
  const parts = trimmedValue.split(' ');

  if (parts.length > 0) {
    // First part is usually the size code (20GP, 40HC, etc.)
    const sizePattern = parts[0]!;

    // Map common patterns to size codes
    if (sizePattern.match(/^20/)) {
      if (parts.some(p => p.includes('REEFER') || p.includes('RF'))) {
        containerSizeCode = '20RF';
      } else if (parts.some(p => p.includes('FLAT') || p.includes('FL'))) {
        containerSizeCode = '20FL';
      } else if (parts.some(p => p.includes('OPEN') || p.includes('OT'))) {
        containerSizeCode = '20OT';
      } else {
        containerSizeCode = '20GP';
      }
    } else if (sizePattern.match(/^40/)) {
      if (sizePattern.includes('HC') || sizePattern.includes('HQ')) {
        if (parts.some(p => p.includes('REEFER') || p.includes('RF'))) {
          containerSizeCode = '40RH';
        } else {
          containerSizeCode = '40HC';
        }
      } else if (parts.some(p => p.includes('REEFER') || p.includes('RF'))) {
        containerSizeCode = '40RF';
      } else if (parts.some(p => p.includes('FLAT') || p.includes('FL'))) {
        containerSizeCode = '40FL';
      } else if (parts.some(p => p.includes('OPEN') || p.includes('OT'))) {
        containerSizeCode = '40OT';
      } else {
        containerSizeCode = '40GP';
      }
    } else if (sizePattern.match(/^45/)) {
      containerSizeCode = '45HC';
    } else {
      // If no size pattern matches, use the value as-is
      containerSizeCode = sizePattern!;
    }

    // Determine container type enum based on the shipment type
    if (parts.some(p => p.includes('LCL'))) {
      containerTypeEnum = 'lcl';
    } else if (parts.some(p => p.includes('AIR'))) {
      containerTypeEnum = 'air_cargo';
    } else if (parts.some(p => p.includes('BREAK') || p.includes('BULK'))) {
      containerTypeEnum = 'break_bulk';
    } else if (parts.some(p => p.includes('RORO') || p.includes('RO-RO'))) {
      containerTypeEnum = 'ro_ro';
    } else {
      // Default to FCL for DRY, REEFER, and other container types
      containerTypeEnum = 'fcl';
    }
  }

  let typeId = null;
  let sizeId = null;

  // Get container type ID
  if (containerTypeEnum) {
    log(`Looking for container type: ${containerTypeEnum}`);
    const { data: existingType, error: typeError } = await supabase
      .from('container_types')
      .select('id')
      .eq('container_type', containerTypeEnum as any)
      .maybeSingle();

    if (typeError) {
      console.error(`Error looking up container type: ${typeError.message}`);
    }

    if (existingType) {
      log(`Found existing container type ${containerTypeEnum}: ${existingType.id}`);
      typeId = existingType.id;
    } else {
      log(`Container type ${containerTypeEnum} not found in database`);
    }
  }

  // Get container size ID
  if (containerSizeCode) {
    log(`Looking for container size: ${containerSizeCode}`);

    // Query using size_code column (the actual column name from 20250624120000_uom_management_schema.sql migration)
    const { data: existingSize, error: sizeError } = await supabase
      .from('container_sizes')
      .select('id')
      .eq('size_code', containerSizeCode)
      .maybeSingle();

    if (sizeError) {
      console.error(`Error looking up container size: ${sizeError.message}`);
    }

    if (existingSize) {
      log(`Found existing container size ${containerSizeCode}: ${existingSize.id}`);
      sizeId = existingSize.id;
    } else {
      log(`Container size ${containerSizeCode} not found in database`);
      // Don't create new sizes - they should be pre-defined
      // If we need a new size, it should be added to the database migration
    }
  }

  return { typeId, sizeId };
}

// Helper function to get or create incoterm
async function getOrCreateIncoterm(
  supabase: SupabaseClient<Database>,
  incotermCode: string
): Promise<string | null> {
  if (!incotermCode || incotermCode.trim() === '') return null;

  const trimmedCode = incotermCode.trim().toUpperCase();

  // Query: select id as incoterms_id from public.inco_terms where incoterm_code = 'CIF'
  log(`Looking for incoterm: ${trimmedCode}`);
  const { data: existingIncoterm, error: searchError } = await supabase
    .from('inco_terms')
    .select('id')
    .eq('incoterm_code', trimmedCode)
    .maybeSingle();

  if (searchError) {
    console.error('Error searching for incoterm:', searchError);
  }

  if (existingIncoterm) {
    log(`Found existing incoterm ${trimmedCode}: ${existingIncoterm.id}`);
    return existingIncoterm.id;
  }

  // Create new incoterm if not exists
  log(`Creating new incoterm: ${trimmedCode}`);
  const { data: newIncoterm, error } = await supabase
    .from('inco_terms')
    .insert({
      incoterm_code: trimmedCode,
      description: `Auto-created: ${trimmedCode} incoterm`
    } as any)
    .select('id')
    .single();

  if (error) {
    console.error('Error creating incoterm:', error);
    return null;
  }

  log(`Created new incoterm ${trimmedCode}: ${newIncoterm.id}`);
  return newIncoterm.id;
}

// Helper function to get transport mode ID based on shipment mode
async function getTransportModeId(
  supabase: SupabaseClient<Database>,
  shipmentMode: string
): Promise<string | null> {
  if (!shipmentMode) return null;

  const mode = shipmentMode.toUpperCase();
  let transportModeName = 'sea'; // default

  // Map shipment mode to transport mode - expanded patterns
  if (mode === 'FCL' || mode === 'LCL' || mode === 'RO_RO' || mode === 'BREAK_BULK' ||
      mode.includes('REEF') || mode.includes('OCEAN') || mode.includes('SEA') ||
      mode.includes('CONTAINER') || mode.includes('VESSEL')) {
    transportModeName = 'sea';
  } else if (mode === 'AIR' || mode === 'AIR_FREIGHT' || mode.includes('FLIGHT') ||
             mode.includes('CARGO') || mode.includes('AVIATION')) {
    transportModeName = 'air';
  } else if (mode === 'ROAD' || mode === 'TRUCK' || mode === 'LTL' || mode === 'FTL' ||
             mode.includes('LAND') || mode.includes('HIGHWAY')) {
    transportModeName = 'road';
  } else if (mode === 'RAIL' || mode.includes('TRAIN') || mode.includes('RAILWAY')) {
    transportModeName = 'rail';
  } else if (mode.includes('COURIER') || mode.includes('EXPRESS') || mode.includes('PARCEL')) {
    transportModeName = 'courier';
  } else if (mode.includes('MULTIMODAL') || mode.includes('INTERMODAL')) {
    transportModeName = 'multimodal';
  }

  // Query: select id as transport_mode_id from public.transport_modes where transport_mode = 'sea'
  log(`Looking for transport mode: ${transportModeName} (from shipment mode: ${shipmentMode})`);
  const { data: transportMode, error } = await supabase
    .from('transport_modes')
    .select('id')
    .eq('transport_mode', transportModeName as any)
    .maybeSingle();

  if (error) {
    console.error('Error finding transport mode:', error);
    return null;
  }

  if (transportMode) {
    log(`Found transport mode ${transportModeName}: ${transportMode.id}`);
    return transportMode.id;
  }

  log(`Transport mode ${transportModeName} not found`);
  return null;
}

/**
 * Applies charges from a matching template to a lane pair.
 * Template charges are added in addition to any charges from the CSV.
 * @returns The number of template charges applied
 */
async function applyTemplateChargesToLanePair(
  supabase: SupabaseClient<Database>,
  lanePairId: string,
  accountId: string,
  template: TemplateWithCharges,
  matchDetails: TemplateMatchResult
): Promise<number> {
  if (!template.charges || template.charges.length === 0) {
    log('No charges in matching template');
    return 0;
  }

  log(`Applying ${template.charges.length} charges from template "${template.name}" to lane pair ${lanePairId}`);
  log(`Match details: score=${matchDetails.matchScore}, origin=${matchDetails.originMatch}, pol=${matchDetails.polMatch}, pod=${matchDetails.podMatch}, dest=${matchDetails.destinationMatch}`);

  // First, fetch existing charges for this lane pair to avoid duplicates
  const { data: existingCharges, error: fetchError } = await supabase
    .from('rate_card_charges')
    .select('charge_code_id, uom')
    .eq('lane_pair_id', lanePairId);

  if (fetchError) {
    console.error('Failed to fetch existing charges:', fetchError.message);
    return 0;
  }

  // Create a set of existing charge signatures (charge_code_id + normalized uom)
  const existingChargeSignatures = new Set<string>();
  for (const charge of existingCharges || []) {
    if (charge.charge_code_id) {
      const normalizedExistingUom = normalizeUOM(charge.uom);
      existingChargeSignatures.add(`${charge.charge_code_id}_${normalizedExistingUom}`);
    }
  }

  log(`Found ${existingChargeSignatures.size} existing charge signatures for lane pair`);

  let appliedCount = 0;
  let skippedCount = 0;

  for (const templateCharge of template.charges) {
    try {
      // Normalize the UOM from template to match database constraint
      const normalizedUom = normalizeUOM(templateCharge.uom);

      // Check if this charge already exists (same charge_code_id and normalized uom)
      if (templateCharge.charge_code_id) {
        const chargeSignature = `${templateCharge.charge_code_id}_${normalizedUom}`;
        if (existingChargeSignatures.has(chargeSignature)) {
          log(`Skipping duplicate template charge: charge_code_id=${templateCharge.charge_code_id}, uom=${normalizedUom}`);
          skippedCount++;
          continue;
        }
      }

      // Determine charge segment based on charge code if available
      let chargeSegment = 'MGMT'; // Default
      if (templateCharge.charge_code?.segment) {
        const segment = templateCharge.charge_code.segment.toUpperCase();
        if (segment === 'ORIGIN' || segment === 'ORG') chargeSegment = 'ORG';
        else if (segment === 'PTP' || segment === 'FREIGHT') chargeSegment = 'PTP';
        else if (segment === 'DESTINATION' || segment === 'DEST') chargeSegment = 'DEST';
        else chargeSegment = 'MGMT';
      }

      // Determine charge name
      // Use charge code number as string, or description if no charge code
      const chargeCodeValue = templateCharge.charge_code?.charge_code?.toString() ||
        templateCharge.charge_code?.charge_name ||
        templateCharge.description ||
        'Template Charge';

      const chargeData = {
        account_id: accountId,
        lane_pair_id: lanePairId,
        charge_code_id: templateCharge.charge_code_id,
        charge_code: chargeCodeValue,
        charge_description: `From template: ${template.name}${templateCharge.description ? ` - ${templateCharge.description}` : ''}`,
        charge_amount: templateCharge.amount,
        charge_currency: templateCharge.currency,
        charge_segment: chargeSegment,
        is_active: true,
        is_mandatory: false, // Template charges are optional/suggested
        uom: normalizedUom, // Use normalized UOM to match database constraint
        // Template linking fields for tracking usage
        charge_template_id: template.id,
        original_template_id: template.id,
        is_template_linked: true,
        template_snapshot: {
          template_name: template.name,
          template_id: template.id,
          charge_code_id: templateCharge.charge_code_id,
          charge_code: templateCharge.charge_code?.charge_code,
          charge_name: templateCharge.charge_code?.charge_name,
          amount: templateCharge.amount,
          currency: templateCharge.currency,
          uom: templateCharge.uom,
          applied_at: new Date().toISOString(),
          match_score: matchDetails.matchScore,
          match_details: {
            origin: matchDetails.originMatch,
            pol: matchDetails.polMatch,
            pod: matchDetails.podMatch,
            destination: matchDetails.destinationMatch,
            container: matchDetails.containerMatch,
          }
        },
      };

      log(`Inserting template charge: ${JSON.stringify(chargeData)}`);

      const { error: chargeError } = await supabase
        .from('rate_card_charges')
        .insert(chargeData);

      if (chargeError) {
        console.error(`Failed to insert template charge: ${chargeError.message}`);
        // Continue with other charges even if one fails
      } else {
        appliedCount++;
      }
    } catch (error) {
      console.error('Error applying template charge:', error);
    }
  }

  log(`Applied ${appliedCount} of ${template.charges.length} template charges (${skippedCount} skipped as duplicates)`);
  return appliedCount;
}

/**
 * Resolves "1 unit of fromCurrency = N units of toCurrency" for the given
 * account, applying the 3-tier priority. Injected by server-side callers
 * (bound to ExchangeRateService) so this client-importable module never has to
 * import the server-only service directly. Returns null when no rate is found.
 */
export type ExchangeRateResolver = (
  fromCurrency: string,
  toCurrency: string,
  accountId?: string | null,
) => Promise<number | null>;

export async function createRateCardsInDatabase(
  supabase: SupabaseClient<Database>,
  parsedRateCards: ParsedRateCard[],
  vendorRelationshipId: string,
  shipperAccountId: string,
  vendorAccountId: string | null,
  partnerRelationshipId?: string | null,
  resolveExchangeRate?: ExchangeRateResolver,
) {
  log('>>> ENTERED createRateCardsInDatabase <<<');
  log('Function parameters:', {
    supabaseExists: !!supabase,
    parsedRateCardsCount: parsedRateCards?.length,
    vendorRelationshipId,
    shipperAccountId,
    vendorAccountId
  });

  // Pre-fetch all active charge codes with their DB segments
  // This is the source of truth for segment determination (not numeric ranges)
  const { data: allChargeCodes } = await supabase
    .from('charge_codes')
    .select('charge_code, segment')
    .eq('is_active', true);
  const chargeCodeSegmentMap = new Map(
    allChargeCodes?.map(cc => [String(cc.charge_code), cc.segment ?? '']) || []
  );
  log(`Pre-fetched ${chargeCodeSegmentMap.size} charge codes with segments`);

  // Caches to avoid repeated DB queries for the same values (N+1 fix)
  const transportModeCache = new Map<string, string | null>();
  const incotermCache = new Map<string, string | null>();
  const containerCache = new Map<string, { typeId: string | null; sizeId: string | null }>();
  const carrierCache = new Map<string, string | null>();
  const chargeCodeByIdCache = new Map<string, { charge_name: string; charge_display_name: string | null; segment: string | null } | null>();
  const chargeCodeByNumCache = new Map<number, { id: string; charge_name: string; charge_display_name: string | null; segment: string | null } | null>();

  // Pre-fetch all vendor charge code mappings for this vendor in one query
  const vendorMappingCache = new Map<string, string | null>();
  if (vendorAccountId) {
    const { data: allMappings } = await supabase
      .from('vendor_charge_code_mappings')
      .select('vendor_charge_code, trizel_charge_code_id')
      .eq('vendor_account_id', vendorAccountId);
    if (allMappings) {
      for (const m of allMappings) {
        vendorMappingCache.set(m.vendor_charge_code, m.trizel_charge_code_id);
      }
    }
    log(`Pre-fetched ${vendorMappingCache.size} vendor charge code mappings`);
  }

  // Pre-fetch the "Other" charge code (9999) once
  const { data: otherChargeCodeRow } = await supabase
    .from('charge_codes')
    .select('id')
    .eq('charge_code', 9999)
    .maybeSingle();
  const otherChargeCodeId = otherChargeCodeRow?.id ?? null;

  const results = [];

  log('createRateCardsInDatabase - Input:', {
    parsedRateCardsCount: parsedRateCards.length,
    firstRateCard: parsedRateCards[0],
    vendorRelationshipId,
    shipperAccountId,
    vendorAccountId
  });

  for (const rateCard of parsedRateCards) {
    // Per-rate-card warnings/notices that should be surfaced to the UI even
    // when the overall row "succeeds" (e.g. exchange rate fetch failure, or
    // sum-merges of duplicate charges).
    const rateCardWarnings: string[] = [];

    // Translate parser-collected sum-merges into human-readable notices.
    // Per RC-24: when a CSV has multiple lines for the same
    // (chargeCode, uom, currency) on one lane, the parser sums them rather
    // than dropping (PR #167 bug). We surface this to the user as a
    // confirmation so they can spot accidental double-entries.
    const summedDuplicates = rateCard.summedDuplicates ?? [];
    if (summedDuplicates.length > 0) {
      log(`Rate card "${rateCard.rateCardName}" had ${summedDuplicates.length} duplicate charge line(s) summed during parsing`);
      for (const entry of summedDuplicates) {
        const lane = `${entry.laneOrigin || '?'}→${entry.laneDestination || '?'}`;
        const name = entry.chargeName ? ` (${entry.chargeName})` : '';
        const occurrencesStr = entry.occurrences.join(' + ');
        rateCardWarnings.push(
          `Lane ${lane}: charge ${entry.chargeCode}${name} appeared ${entry.occurrences.length} times with UoM "${entry.uom}" in ${entry.currency}. Amounts summed: ${occurrencesStr} = ${entry.total} ${entry.currency}. Please confirm this total reflects the intended rate, or fix the CSV if the repetition was accidental.`,
        );
      }
    }

    try {
      // Check if this is an LSP upload (no vendor relationship)
      const isLSPUpload = vendorRelationshipId === 'lsp-upload';

      // Detect transport mode from the first lane pair's service type
      // All lane pairs in a CSV file share the same transport mode
      let detectedTransportModeId = null;
      if (rateCard.lanes && rateCard.lanes.length > 0) {
        const firstLane = rateCard.lanes[0];
        // Try to get transport mode from service type, transport mode, or shipment mode field
        const tmKeyRateCard = firstLane!.serviceType || firstLane!.transportMode || (firstLane as any)!.shipmentMode || 'FCL';
        if (!transportModeCache.has(tmKeyRateCard)) {
          transportModeCache.set(tmKeyRateCard, await getTransportModeId(supabase, tmKeyRateCard));
        }
        detectedTransportModeId = transportModeCache.get(tmKeyRateCard)!;
        log(`Detected transport mode for rate card: ${detectedTransportModeId || 'Not detected - will default to sea'}`);
      }

      const rateCardData: any = {
        rate_card_id: rateCard.rateCardBusinessId ?? `RC-${Date.now()}-${Math.random().toString(36).substring(7)}`,
        rate_card_name: rateCard.rateCardName,
        supplier_code: rateCard.supplierCode,
        forwarder_name: rateCard.forwarderName,
        base_currency: (rateCard as any).currency || 'AUD',
        effective_from: rateCard.effectiveFrom,
        effective_to: rateCard.effectiveTo,
        approval_status: 'draft',
        is_active: isLSPUpload ? true : false, // LSP uploads are active by default
        account_id: shipperAccountId,
        vendor_account_id: vendorAccountId, // Add vendor account ID
        transport_mode_id: detectedTransportModeId // Set transport mode at rate card level
      };

      // Handle different upload types
      if (partnerRelationshipId) {
        // Partner uploads: use partner_relationship_id
        rateCardData.partner_relationship_id = partnerRelationshipId;
        rateCardData.vendor_account_id = null; // Partners don't use vendor_account_id
      } else if (!isLSPUpload) {
        // Vendor uploads: use vendor_relationship_id
        rateCardData.vendor_relationship_id = vendorRelationshipId;
      }
      // LSP uploads: neither vendor_relationship_id nor partner_relationship_id

      log('Creating rate card with data:', {
        ...rateCardData,
        vendorAccountId,
        currentUser: (await supabase.auth.getUser()).data.user?.id
      });

      // Create the main rate card
      const { data: createdRateCard, error: rateCardError } = await supabase
        .from('rate_cards')
        .insert(rateCardData)
        .select()
        .single();

      if (rateCardError) throw rateCardError;

      // Batch exchange rate lookup for all charges in this rate card
      // Uses direct DB query to avoid importing server-only modules
      const baseCurrency = (rateCard as any).currency || 'AUD';
      const exchangeRatesMap: Record<string, number> = {};
      try {
        const uniqueChargeCurrencies = new Set<string>();
        for (const lp of rateCard.lanes) {
          for (const ch of lp.charges) {
            const cc = (ch as any).currency || (lp as any).currency || (rateCard as any).currency || 'AUD';
            if (cc !== baseCurrency) {
              uniqueChargeCurrencies.add(cc);
            }
          }
        }

        if (uniqueChargeCurrencies.size > 0 && resolveExchangeRate) {
          // Preferred path (GAP 2): resolve each charge-currency -> base rate
          // through the injected ExchangeRateService binding, giving the full
          // 3-tier priority (account custom rate -> OXR cache/API -> fallback).
          // Injected rather than imported because this module is also pulled
          // into upload client components, so it must stay free of server-only
          // imports.
          for (const currency of uniqueChargeCurrencies) {
            try {
              const rate = await resolveExchangeRate(
                currency,
                baseCurrency,
                shipperAccountId,
              );
              // Skip the service's "no rates" 1.0 sentinel: a genuine cross-rate
              // between distinct currencies is never exactly 1, so a 1 here means
              // "unknown" — leave the charge unconverted rather than fabricate 1:1.
              if (rate && rate > 0 && rate !== 1) {
                exchangeRatesMap[currency] = rate;
              }
            } catch {
              // Per-currency lookup failed — leave unconverted (graceful).
            }
          }
          log('Resolved exchange rates via service for upload:', {
            baseCurrency,
            rates: exchangeRatesMap,
          });
        } else if (uniqueChargeCurrencies.size > 0) {
          // Legacy fallback (no resolver injected): direct DB read + hardcoded
          // approximations. Does NOT apply Tier 1 (account custom rate) or live
          // OXR-on-miss — kept only so any caller that has not been migrated
          // still produces conversions rather than none.
          // Query exchange_rates table directly (RLS allows authenticated reads)
          const today = new Date().toISOString().split('T')[0]!;
          const currenciesToFetch = Array.from(uniqueChargeCurrencies);
          // Also fetch base currency rate if it's not USD (needed for cross-rate math)
          if (baseCurrency !== 'USD' && !currenciesToFetch.includes(baseCurrency)) {
            currenciesToFetch.push(baseCurrency);
          }

          let ratesData: Array<{ target_currency: string; rate: number }> | null = null;

          // Try today's rates first
          const { data: todayRates } = await supabase
            .from('exchange_rates')
            .select('target_currency, rate')
            .eq('base_currency', 'USD')
            .eq('rate_date', today)
            .in('target_currency', currenciesToFetch);

          ratesData = todayRates;

          // Fallback: most recent cached rates if today's not available
          if (!ratesData || ratesData.length === 0) {
            const { data: fallbackRates } = await supabase
              .from('exchange_rates')
              .select('target_currency, rate')
              .eq('base_currency', 'USD')
              .in('target_currency', currenciesToFetch)
              .order('rate_date', { ascending: false })
              .limit(currenciesToFetch.length * 3);

            // Deduplicate: keep only the most recent rate per currency
            const seen = new Set<string>();
            ratesData = (fallbackRates ?? []).filter((r) => {
              if (seen.has(r.target_currency)) return false;
              seen.add(r.target_currency);
              return true;
            });
          }

          // Build USD-based rate map from DB or hardcoded fallback
          const usdRates: Record<string, number> = { USD: 1 };

          if (ratesData && ratesData.length > 0) {
            for (const r of ratesData) {
              usdRates[r.target_currency] = r.rate;
            }
            log('Using cached exchange rates from DB');
          } else {
            // Hardcoded approximate rates (Feb 2026) used when exchange_rates
            // table is empty and no OXR API key is configured.
            const fallback: Record<string, number> = {
              AUD: 1.58, CNY: 7.25, EUR: 0.92, GBP: 0.79, NZD: 1.72,
              JPY: 152.5, SGD: 1.34, HKD: 7.82, INR: 83.1, THB: 35.4,
              KRW: 1330, TWD: 31.5, MYR: 4.72, IDR: 15700, PHP: 56.2, VND: 24500,
              PLN: 4.05,
            };
            for (const [cur, rate] of Object.entries(fallback)) {
              usdRates[cur] = rate;
            }
            log('Using hardcoded fallback exchange rates (no cached rates in DB)');
          }

          const baseUsdRate = baseCurrency === 'USD' ? 1 : usdRates[baseCurrency];
          for (const currency of uniqueChargeCurrencies) {
            const fromUsdRate = usdRates[currency];
            // Both legs (USD->charge AND USD->base) are required. If the base
            // leg is missing, SKIP this currency rather than dividing by 1 —
            // dividing by 1 stores charge->USD instead of charge->base (e.g. a
            // CNY charge converted at the USD rate, not AUD). Skipping leaves
            // base_currency_amount null (graceful) instead of a wrong value.
            if (fromUsdRate && baseUsdRate) {
              // Cross-rate: currency -> baseCurrency = baseCurrency_usd_rate / currency_usd_rate
              exchangeRatesMap[currency] = baseUsdRate / fromUsdRate;
            } else if (!baseUsdRate) {
              log('Skipping exchange rate (missing base-currency USD rate):', {
                currency,
                baseCurrency,
              });
            }
          }
          log('Fetched exchange rates for upload:', { baseCurrency, rates: exchangeRatesMap });
        }
      } catch (exchangeRateError) {
        const logger = await getLogger();
        logger.warn(
          { name: 'rate-card-upload', baseCurrency, error: exchangeRateError },
          'Failed to fetch exchange rates during CSV upload; charges will be inserted without conversion',
        );
        const msg = exchangeRateError instanceof Error ? exchangeRateError.message : 'Unknown error';
        rateCardWarnings.push(
          `Failed to fetch exchange rates for base currency ${baseCurrency}: ${msg}. Charges were inserted without conversion.`,
        );
      }

      // Create lane pairs and charges
      for (const lanePair of rateCard.lanes) {
        log('Processing lane pair:', {
          originPort: lanePair.originPort,
          destinationPort: lanePair.destinationPort,
          originLocation: lanePair.originLocation,
          destinationLocation: lanePair.destinationLocation,
          shippingLine: lanePair.shippingLine,
          fullLanePair: lanePair
        });

        // Determine service scope based on locations
        let serviceScope: 'DOOR_TO_DOOR' | 'DOOR_TO_PORT' | 'PORT_TO_PORT' | 'PORT_TO_DOOR' = 'PORT_TO_PORT';

        if (lanePair.originLocation && lanePair.destinationLocation) {
          serviceScope = 'DOOR_TO_DOOR';
        } else if (lanePair.originLocation && !lanePair.destinationLocation) {
          serviceScope = 'DOOR_TO_PORT';
        } else if (!lanePair.originLocation && lanePair.destinationLocation) {
          serviceScope = 'PORT_TO_DOOR';
        }

        // Process carriers - split by / and create separate lane pairs
        const carrierNames = lanePair.shippingLine ?
          lanePair.shippingLine.split('/').map(c => c.trim()).filter(c => c) :
          [''];

        log(`Processing lane pair with:
          - Carriers: ${carrierNames.join(', ') || 'None'}
          - Incoterm: ${lanePair.incoterm || 'None'}
          - Service Type: ${lanePair.serviceType || 'None'}
          - Container Type: ${lanePair.containerType || 'None'}`);

        // Get or create incoterm (cached)
        const incotermKey = lanePair.incoterm || '';
        if (!incotermCache.has(incotermKey)) {
          incotermCache.set(incotermKey, await getOrCreateIncoterm(supabase, lanePair.incoterm));
        }
        const incotermId = incotermCache.get(incotermKey)!;

        // Get transport mode ID for lane pair (cached)
        // Usually same as rate card level, but we still check in case there's specific override
        const tmKeyLanePair = lanePair.serviceType || lanePair.transportMode || (lanePair as any).shipmentMode || '';
        if (!transportModeCache.has(tmKeyLanePair)) {
          transportModeCache.set(tmKeyLanePair, await getTransportModeId(supabase, tmKeyLanePair));
        }
        const lanePairTransportModeId = transportModeCache.get(tmKeyLanePair)!;

        // Get container type and size IDs from the combined value (cached)
        const containerKey = lanePair.containerType || '';
        if (!containerCache.has(containerKey)) {
          containerCache.set(containerKey, await getContainerTypeAndSizeIds(supabase, lanePair.containerType));
        }
        const { typeId: containerTypeId, sizeId: containerSizeId } = containerCache.get(containerKey)!;

        log(`Resolved IDs:
          - Incoterm ID: ${incotermId || 'NULL'}
          - Transport Mode ID: ${lanePairTransportModeId || 'NULL'}
          - Container Type ID: ${containerTypeId || 'NULL'}
          - Container Size ID: ${containerSizeId || 'NULL'}`);

        // Create a lane pair for each carrier
        for (const carrierName of carrierNames) {
          // Get or create carrier (cached)
          if (!carrierCache.has(carrierName)) {
            carrierCache.set(carrierName, await getOrCreateCarrier(supabase, carrierName, shipperAccountId));
          }
          const carrierId = carrierCache.get(carrierName)!;

          log(`Creating lane pair for carrier: ${carrierName || 'No carrier'} (ID: ${carrierId || 'NULL'})`)

          const lanePairData = {
            account_id: shipperAccountId,
            rate_card_id: createdRateCard.id,
            service_scope: serviceScope,
            origin_location_code: lanePair.originLocation || null,
            port_of_loading_code: lanePair.originPort,
            port_of_discharge_code: lanePair.destinationPort,
            delivery_location_code: lanePair.destinationLocation || null,
            supplier_code: rateCard.supplierCode,
            forwarder_name: rateCard.forwarderName,
            agreement_type: rateCard.agreementType,
            yearly_volume: rateCard.yearlyVolume,
            direct_or_transhipment: lanePair.directOrTransshipment || rateCard.directOrTransshipment,
            transit_time_days: lanePair.transitTime,
            effective_from: rateCard.effectiveFrom,
            effective_to: rateCard.effectiveTo,
            is_active: true,
            lane_valid_from: lanePair.laneValidFrom || rateCard.effectiveFrom,
            lane_valid_to: lanePair.laneValidTo || rateCard.effectiveTo,
            // Use actual database columns instead of metadata
            carrier_id: carrierId,
            incoterms_id: incotermId,
            transport_mode_id: lanePairTransportModeId || detectedTransportModeId, // Use lane-specific or fallback to rate card level
            container_type_id: containerTypeId,
            container_size_id: containerSizeId,
            // D&D fields - when CSV has single D&D value, set both demurrage and detention
            demurrage_origin_days: lanePair.dndOrigin || 0,
            detention_origin_days: lanePair.dndOrigin || 0,
            demurrage_destination_days: lanePair.dndDestination || 0,
            detention_destination_days: lanePair.dndDestination || 0
          };

          log('Lane pair data to insert:', lanePairData);

          // Create lane pair
          const { data: createdLanePair, error: lanePairError } = await supabase
            .from('rate_card_lane_pairs')
            .insert(lanePairData)
            .select()
            .single();

          if (lanePairError) {
            console.error('Lane pair error:', lanePairError);
            throw new Error(`Failed to create lane pair: ${lanePairError.message}`);
          }

          // Create charges for this lane pair
          for (const charge of lanePair.charges) {
          let chargeSegment = charge.type === 'origin' ? 'ORG' :
                             charge.type === 'ptp' ? 'PTP' :
                             charge.type === 'destination' ? 'DEST' : 'MGMT';

          let chargeCodeId = null;
          let chargeName = charge.vendorChargeName || charge.name;
          let chargeDescription = null;

          // If this charge has a vendor charge code (DPWorld format)
          if (charge.chargeCode) {
            log(`Processing charge with vendor code: ${charge.chargeCode}`);

            // Check pre-fetched vendor mapping cache for this charge code
            const vendorMappingId = vendorMappingCache.get(charge.chargeCode) ?? null;

            if (vendorMappingId) {
              // Use the mapped charge code
              chargeCodeId = vendorMappingId;
              log(`Found vendor mapping for code ${charge.chargeCode}: charge_code_id = ${chargeCodeId}`);

              // Get the proper charge name and segment from charge_codes table (cached)
              if (!chargeCodeByIdCache.has(vendorMappingId)) {
                const { data: chargeCodeData } = await supabase
                  .from('charge_codes')
                  .select('charge_name, charge_display_name, segment')
                  .eq('id', vendorMappingId)
                  .single();
                chargeCodeByIdCache.set(vendorMappingId, chargeCodeData);
              }
              const chargeCodeData = chargeCodeByIdCache.get(vendorMappingId);
              if (chargeCodeData) {
                chargeName = chargeCodeData.charge_display_name || chargeCodeData.charge_name;
                if (chargeCodeData.segment) {
                  chargeSegment = chargeCodeData.segment.toUpperCase();
                }
                log(`Using vendor mapping for code ${charge.chargeCode}: ${chargeName}, segment=${chargeSegment}`);
              }
            } else {
              // Check if the charge code exists in our system by numeric code (cached)
              const chargeCodeNum = parseInt(charge.chargeCode);
              log(`No vendor mapping found. Looking for charge code ${chargeCodeNum} in database`);

              if (!chargeCodeByNumCache.has(chargeCodeNum)) {
                const { data: chargeCodeLookup, error: chargeCodeError } = await supabase
                  .from('charge_codes')
                  .select('id, charge_name, charge_display_name, segment')
                  .eq('charge_code', chargeCodeNum)
                  .maybeSingle();
                if (chargeCodeError) {
                  log(`Error looking up charge code: ${chargeCodeError.message}`);
                }
                chargeCodeByNumCache.set(chargeCodeNum, chargeCodeLookup);
              }
              const existingChargeCode = chargeCodeByNumCache.get(chargeCodeNum);

              if (existingChargeCode) {
                // Use the existing charge code
                log(`Found charge code ${chargeCodeNum}: ${existingChargeCode.charge_name}`);
                chargeCodeId = existingChargeCode.id;
                chargeName = existingChargeCode.charge_display_name || existingChargeCode.charge_name;
                if (existingChargeCode.segment) {
                  chargeSegment = existingChargeCode.segment.toUpperCase();
                }
              } else {
                // Charge code doesn't exist in our system
                log(`Charge code ${charge.chargeCode} (${chargeCodeNum}) not found in system`);
                log(`Vendor charge name from CSV: ${charge.vendorChargeName}`);

                // Use DB segment from pre-fetched map for generic name, fallback to current chargeSegment
                const dbSegment = chargeCodeSegmentMap.get(charge.chargeCode);
                if (dbSegment) {
                  chargeSegment = dbSegment.toUpperCase();
                }
                switch (chargeSegment) {
                  case 'ORG': chargeName = 'Origin Charge'; break;
                  case 'PTP': chargeName = 'Ocean Freight'; break;
                  case 'DEST': chargeName = 'Destination Charge'; break;
                  default: chargeName = 'Management Charge'; break;
                }

                // Store vendor details in description
                chargeDescription = `Vendor Code: ${charge.chargeCode} - ${charge.vendorChargeName || 'Unknown'}`;

                // Use pre-fetched "Other" charge code (9999) as fallback
                // Note: The unique constraint excludes 9999 to allow multiple "Other" charges per lane pair
                if (otherChargeCodeId) {
                  chargeCodeId = otherChargeCodeId;
                  log(`Using 'Other' charge code (9999) for vendor code ${charge.chargeCode}`);
                } else {
                  log(`Warning: 'Other' charge code (9999) not found in database. Charge will have NULL charge_code_id.`);
                }
              }
            }
          } else {
            // Standard format - we don't have a charge code, only name
            // Don't search by name as it can vary by LSP
            // Just use the charge name as-is
            log(`Standard format charge without code: ${charge.name}`);
            chargeName = charge.name;
            chargeDescription = 'Standard rate card charge';
          }

          // Ensure we have valid currency - use charge-specific currency first
          const chargeCurrency = (charge as any).currency || (lanePair as any).currency || (rateCard as any).currency || 'AUD';

          // Ensure we have valid UOM - use charge-specific UOM or default
          const chargeUOM = charge.uom || 'CNTR';

          log(`Inserting charge:`);
          log(`  - Vendor Code: ${charge.chargeCode}`);
          log(`  - Vendor Name: ${charge.vendorChargeName}`);
          log(`  - DB Charge Name: ${chargeName}`);
          log(`  - Charge Code ID: ${chargeCodeId}`);
          log(`  - Amount: ${charge.amount}`);
          log(`  - Currency: ${chargeCurrency} (from charge: ${charge.currency})`);
          log(`  - UOM: ${chargeUOM} (from charge: ${charge.uom})`);
          log(`  - Segment: ${chargeSegment}`);
          log(`  - Description: ${chargeDescription}`);

          // For percentage UoM charges, persist the user-selected base charge
          // codes the percentage applies to. Populated by the upload preview
          // UI (PCT applies-to selector), not by the parser. Null for all
          // non-percentage charges. See rate_card_charges.base_charge_code_ids
          // (added in migration 20260406073027_charge_code_percentage_base_linkage.sql).
          const isPercentageCharge = chargeUOM === 'PCT';
          const baseChargeCodeIds = isPercentageCharge
            ? (Array.isArray(charge.baseChargeCodeIds) && charge.baseChargeCodeIds.length > 0
                ? charge.baseChargeCodeIds
                : null)
            : null;

          const chargeData = {
            account_id: shipperAccountId,
            lane_pair_id: createdLanePair.id,
            charge_code_id: chargeCodeId, // This will be null if charge code doesn't exist
            charge_description: chargeDescription || chargeName, // Store vendor code and name for reference, or the charge name if no description
            charge_amount: charge.amount,
            charge_currency: chargeCurrency, // Use charge-specific currency with proper fallback
            charge_segment: chargeSegment,
            is_active: true,
            is_mandatory: true,
            uom: chargeUOM, // Store UOM from CSV or default
            base_charge_code_ids: baseChargeCodeIds,
            // Exchange rate fields populated from batch lookup
            ...computeExchangeRateFields({
              chargeCurrency,
              baseCurrency,
              chargeAmount: charge.amount,
              exchangeRatesMap,
            }),
          };

          const { data: insertedCharge, error: chargeError } = await supabase
            .from('rate_card_charges')
            .insert(chargeData)
            .select()
            .single();

          if (insertedCharge) {
            log(`Successfully inserted charge with ID: ${insertedCharge.id}`);
            log(`  - charge_code_id: ${insertedCharge.charge_code_id}`);
            log(`  - uom: ${insertedCharge.uom}`);
          }

          if (chargeError) {
            console.error('Failed to insert charge:', chargeError);
            console.error('Charge data that failed:', chargeData);
            throw chargeError;
          }
          }

          // After CSV charges are created, check for matching charge templates
          // and apply their charges if found
          // Note: Templates belong to the LSP (vendorAccountId), not the shipper
          // Only attempt template matching if we have a vendor account
          try {
            if (!vendorAccountId) {
              log('Skipping template matching: no vendorAccountId available');
            } else {
              const templateMatchingService = createTemplateMatchingService(supabase);

              // Determine transport mode for template matching
              const transportModeForMatching = lanePair.transportMode === 'sea' ? 'sea' :
                lanePair.transportMode === 'air' ? 'air' :
                lanePair.transportMode === 'road' ? 'road' :
                lanePair.transportMode === 'rail' ? 'rail' : 'sea'; // default to sea

              // Log template matching parameters for debugging
              log('>>> TEMPLATE MATCHING DEBUG <<<');
              log('Lane pair raw values:', {
                originLocation: lanePair.originLocation,
                originPort: lanePair.originPort,
                destinationPort: lanePair.destinationPort,
                destinationLocation: lanePair.destinationLocation,
                transportMode: lanePair.transportMode,
                containerType: lanePair.containerType,
              });
              log('Template matching params:', {
                lspAccountId: vendorAccountId, // Use vendor account (LSP) for template matching
                origin: lanePair.originLocation || null,
                pol: lanePair.originPort || null,
                pod: lanePair.destinationPort || null,
                destination: lanePair.destinationLocation || null,
                transportMode: transportModeForMatching,
                containerTypeId: containerTypeId || null,
                containerSizeId: containerSizeId || null,
              });

              const templateMatch = await templateMatchingService.findMatchingTemplate({
                lspAccountId: vendorAccountId, // Templates belong to the LSP (vendor), not the shipper
                origin: lanePair.originLocation || null,
                pol: lanePair.originPort || null,
                pod: lanePair.destinationPort || null,
                destination: lanePair.destinationLocation || null,
                transportMode: transportModeForMatching as Database['public']['Enums']['transport_mode'],
                containerTypeId: containerTypeId || null,
                containerSizeId: containerSizeId || null,
              });

              log('Template match result:', templateMatch ? {
                templateId: templateMatch.template.id,
                templateName: templateMatch.template.name,
                matchScore: templateMatch.matchDetails.matchScore,
                chargeCount: templateMatch.template.charges?.length || 0,
              } : 'No match found');

              if (templateMatch) {
                log(`Found matching template "${templateMatch.template.name}" for lane pair ${createdLanePair.id}`);

                // Apply template charges
                const appliedCount = await applyTemplateChargesToLanePair(
                  supabase,
                  createdLanePair.id,
                  shipperAccountId,
                  templateMatch.template,
                  templateMatch.matchDetails
                );

                if (appliedCount > 0) {
                  log(`Applied ${appliedCount} charges from template to lane pair`);
                }
              } else {
                log(`No matching template found for lane pair: origin=${lanePair.originLocation}, POL=${lanePair.originPort}, POD=${lanePair.destinationPort}, dest=${lanePair.destinationLocation}`);
              }
            } // End of vendorAccountId check
          } catch (templateError) {
            // Template matching errors shouldn't fail the upload
            const msg = templateError instanceof Error ? templateError.message : 'Unknown error';
            log(`Template matching failed for lane pair, continuing without template charges: ${msg}`);
            rateCardWarnings.push(
              `Template matching failed for lane ${lanePair.originPort}->${lanePair.destinationPort}: ${msg}`,
            );
          }

          // ----- PCT back-compute pass -----
          // Percentage charges (uom='percentage') were inserted with
          // base_currency_amount = raw percentage value (e.g. 39) because
          // computeExchangeRateFields has no way to know they're a percent
          // of another charge. Re-compute the monetary amount now that all
          // charges — CSV + template-applied — exist on this lane pair.
          //
          // Math mirrors the on-the-fly display in lane-pairs-accordion.tsx
          // ChargeAmountDisplay: sum(base_currency_amount of sibling charges
          // whose charge_code_id ∈ base_charge_code_ids) * (pct / 100).
          //
          // Only updates rows where at least one matching base charge was
          // found with a finite base_currency_amount. Otherwise leaves the
          // row alone so display fallback ("base not linked") still fires.
          try {
            const { data: laneCharges, error: laneChargesError } = await supabase
              .from('rate_card_charges')
              .select('id, charge_code_id, charge_amount, base_currency_amount, uom, base_charge_code_ids')
              .eq('lane_pair_id', createdLanePair.id);

            if (laneChargesError) {
              log(`PCT back-compute: failed to load lane charges for ${createdLanePair.id}: ${laneChargesError.message}`);
            } else if (laneCharges && laneCharges.length > 0) {
              const pctRows = laneCharges.filter((c) => c.uom === 'PCT');

              for (const pct of pctRows) {
                const baseIds = Array.isArray(pct.base_charge_code_ids)
                  ? pct.base_charge_code_ids
                  : [];

                if (baseIds.length === 0) {
                  log(`PCT back-compute: charge ${pct.id} has no base_charge_code_ids, skipping`);
                  continue;
                }

                const baseCharges = laneCharges.filter(
                  (c) =>
                    c.id !== pct.id &&
                    c.charge_code_id &&
                    baseIds.includes(c.charge_code_id),
                );

                if (baseCharges.length === 0) {
                  log(`PCT back-compute: charge ${pct.id} found no matching base charges on lane`);
                  continue;
                }

                const baseSum = baseCharges.reduce((sum, c) => {
                  const v = Number(c.base_currency_amount ?? 0);
                  return sum + (Number.isFinite(v) ? v : 0);
                }, 0);

                const pctValue = Number(pct.charge_amount) || 0;
                const computed = Math.round(((baseSum * pctValue) / 100) * 100) / 100;

                log(
                  `PCT back-compute: charge ${pct.id} = ${pctValue}% of ${baseCharges.length} base(s) (sum=${baseSum}) → ${computed}`,
                );

                const { error: updateError } = await supabase
                  .from('rate_card_charges')
                  .update({ base_currency_amount: computed })
                  .eq('id', pct.id);

                if (updateError) {
                  log(`PCT back-compute: failed to update charge ${pct.id}: ${updateError.message}`);
                }
              }
            }
          } catch (pctComputeError) {
            // Don't fail the upload — display computes on-the-fly so UI
            // stays correct even if the stored column is wrong.
            const msg = pctComputeError instanceof Error ? pctComputeError.message : 'Unknown error';
            log(`PCT back-compute failed for lane pair ${createdLanePair.id}: ${msg}`);
          }
        } // End of carrier loop
      } // End of lane pair loop

      results.push({
        success: true,
        rateCardId: createdRateCard.id,
        rateCardName: createdRateCard.rate_card_name,
        warnings: rateCardWarnings.length > 0 ? rateCardWarnings : undefined,
        // Structured sum-merge data for callers that want to persist it
        // (e.g. fast-upload-actions writes this to approval_metadata.summed_charges
        // so the rate card detail page can render an informational alert).
        summedCharges: summedDuplicates.length > 0 ? summedDuplicates : undefined,
      });

    } catch (error) {
      console.error('Error creating rate card:', error);
      results.push({
        success: false,
        rateCardName: rateCard.rateCardName,
        error: error instanceof Error ? error.message : 'Unknown error',
        warnings: rateCardWarnings.length > 0 ? rateCardWarnings : undefined,
        summedCharges: summedDuplicates.length > 0 ? summedDuplicates : undefined,
      });
    }
  }

  return results;
}

export async function submitRateCardsForApproval(
  supabase: SupabaseClient<Database>,
  rateCardIds: string[],
  shipperAccountId: string
) {
  // For CSV uploads, we don't automatically submit for approval with approvers
  // The vendor must manually add approvers later through the UI
  // This matches the invoice approval flow behavior

  const results = [];

  for (const rateCardId of rateCardIds) {
    try {
      // Just update the status to 'submitted' without adding approvers
      const { data: submitted, error } = await supabase
        .from('rate_cards')
        .update({
          approval_status: 'submitted',
          last_modified: new Date().toISOString()
        })
        .eq('id', rateCardId)
        .select('id');

      if (error) throw error;
      // Row security refuses a seat outside the card's party by matching no row, not by an error (TRZ-562), so an
      // update that changed nothing is a refusal and must not be reported as submitted.
      if (!submitted || submitted.length === 0) {
        throw new Error('You do not have permission to change this rate card');
      }

      results.push({
        success: true,
        rateCardId,
        message: 'Rate card submitted. Please add approvers through the UI.'
      });
    } catch (error) {
      results.push({
        success: false,
        rateCardId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  return results;
}

// Helper function to create CSV content for a batch of rate cards
export function createBatchContent(
  originalContent: string,
  batchRateCards: ParsedRateCard[],
  startIndex: number
): string {
  // Parse the original CSV to get headers and all rows
  const rows = parseCSVRows(originalContent);
  if (rows.length < 2) {
    throw new Error('Invalid CSV format');
  }

  // Get the header rows (usually first 3 rows for DPWorld format)
  const headerRows = rows.slice(0, 3);

  // For each rate card in the batch, find all corresponding data rows
  const batchRows: string[][] = [];

  // The data rows start from row 4 (index 3) in the original CSV
  const dataRows = rows.slice(3);

  // Map to track which original rows belong to which rate card
  // Rate cards are identified by a combination of fields that should be unique
  for (const rateCard of batchRateCards) {
    // Find all rows that belong to this rate card
    for (const row of dataRows) {
      // Match by supplier code and forwarder name (assuming these uniquely identify a rate card batch)
      // Note: This is a simplified approach - you may need to adjust based on your actual data structure
      const rowSupplierCode = row[1]; // Column B: Supplier Code
      const rowForwarder = row[0]; // Column A: Forwarder

      if (rowSupplierCode === rateCard.supplierCode &&
          (rowForwarder === rateCard.forwarderName || !rateCard.forwarderName)) {
        // Check if this row matches any of the lanes in this rate card
        for (const lane of rateCard.lanes) {
          const rowOriginCountry = row[3]; // Column D: Origin Country
          const rowOriginLocation = row[6]; // Column G: Origin Location
          const rowPOL = row[7]; // Column H: Port of Loading
          const rowPOD = row[8]; // Column I: Port of Discharge
          const rowDestLocation = row[9]; // Column J: Delivery Location
          const rowContainerType = row[11]; // Column L: Container Type

          // Match lane by key fields
          if (rowOriginCountry === lane.originCountry &&
              rowPOL === lane.originPort &&
              rowPOD === lane.destinationPort &&
              rowContainerType === lane.containerType) {
            batchRows.push(row);
            break; // Found matching lane, add row and continue to next row
          }
        }
      }
    }
  }

  // If no matching rows found, return empty CSV with headers
  if (batchRows.length === 0) {
    return headerRows.map(row => row.join(',')).join('\n');
  }

  // Combine headers with batch rows
  const allRows = [...headerRows, ...batchRows];

  // Convert back to CSV string
  return allRows.map(row => {
    return row.map(field => {
      // Quote fields that contain commas, quotes, or newlines
      if (field && (field.includes(',') || field.includes('"') || field.includes('\n'))) {
        return `"${field.replace(/"/g, '""')}"`;
      }
      return field;
    }).join(',');
  }).join('\n');
}

// --- Exchange Rate Helpers for CSV Upload ---

interface ComputeExchangeRateFieldsInput {
  chargeCurrency: string;
  baseCurrency: string;
  chargeAmount: number;
  exchangeRatesMap: Record<string, number>;
}

interface ExchangeRateFields {
  exchange_rate_to_base: number;
  base_currency_amount: number | null;
}

/**
 * Compute exchange rate fields for a single charge.
 * Pure function: no side effects, no API calls.
 * - Same currency: rate=1.0, base_amount=charge_amount
 * - Different currency with rate available: rate from map, base_amount=charge_amount*rate
 * - Different currency with no rate: rate=1.0, base_amount=null (graceful degradation)
 */
function computeExchangeRateFields(input: ComputeExchangeRateFieldsInput): ExchangeRateFields {
  const { chargeCurrency, baseCurrency, chargeAmount, exchangeRatesMap } = input;

  if (chargeCurrency === baseCurrency) {
    return {
      exchange_rate_to_base: 1.0,
      base_currency_amount: chargeAmount,
    };
  }

  const rate = exchangeRatesMap[chargeCurrency];

  if (rate === undefined || rate === null) {
    // No rate available -- graceful degradation
    return {
      exchange_rate_to_base: 1.0,
      base_currency_amount: null,
    };
  }

  return {
    exchange_rate_to_base: rate,
    base_currency_amount: Math.round(chargeAmount * rate * 100) / 100,
  };
}

interface BatchComputeInput {
  charges: Array<{ chargeCurrency: string; chargeAmount: number }>;
  baseCurrency: string;
  exchangeRatesMap: Record<string, number>;
}

/**
 * Compute exchange rate fields for a batch of charges.
 * Delegates to computeExchangeRateFields for each charge.
 */
function batchComputeExchangeRateFields(input: BatchComputeInput): ExchangeRateFields[] {
  return input.charges.map((charge) =>
    computeExchangeRateFields({
      chargeCurrency: charge.chargeCurrency,
      baseCurrency: input.baseCurrency,
      chargeAmount: charge.chargeAmount,
      exchangeRatesMap: input.exchangeRatesMap,
    }),
  );
}

// Export utility functions for testing
export { normalizeUOM, parseCSVRows, parseDate, isChargeCodeColumn, computeExchangeRateFields, batchComputeExchangeRateFields };
