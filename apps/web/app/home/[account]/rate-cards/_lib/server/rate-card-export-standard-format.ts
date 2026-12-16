'use server';

import { getRateCardById } from './rate-card-actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import type { RateCardLanePair, RateCardCharge } from '../types';

interface ChargeWithDetails extends Omit<RateCardCharge, 'charge_code'> {
  charge_code?: {
    charge_code: string;
    charge_name: string;
    description?: string;
  };
  unit_of_measurement?: {
    unit_of_measurement: string;
    description?: string;
  };
  uom?: string; // Direct UOM field from form
}

/**
 * The upload template (public/templates/rate_card_template.csv) has exactly
 * 20 leading columns before the first charge/currency column. The upload
 * parser (rate-card-upload.ts `isUOMRow` / `parseCSVContent`) hardcodes this
 * boundary (`chargeCodeStartIndex = 20`) when detecting the charge-code and
 * UOM header rows, so the export MUST keep exactly 20 base columns in this
 * order for a re-uploaded export to parse correctly.
 */
const BASE_COLUMN_COUNT = 20;

/**
 * Builds the rate card export as row data matching the upload template
 * layout, so the same structure can be serialized to CSV or written to an
 * XLSX sheet without duplicating the column logic.
 */
export async function buildStandardExportRows(
  rateCardId: string,
  accountSlug: string,
): Promise<string[][]> {
  const rateCardData = await getRateCardById(rateCardId, accountSlug);
  if (!rateCardData) {
    throw new Error('Rate card not found');
  }

  const { rate_card } = rateCardData;
  const lane_pairs = rate_card.lane_pairs || [];
  const baseCurrency = rate_card.base_currency || 'AUD';

  // Get vendor information
  const vendorInfo = await getVendorInfo(rate_card);

  // Determine transport mode
  const transportMode = (lane_pairs[0]?.transport_mode as any)?.mode_name || lane_pairs[0]?.transport_mode?.transport_mode ||
                       (rate_card.transport_mode as any)?.mode_name || rate_card.transport_mode?.transport_mode ||
                       'SEA'; // default to sea

  // Collect all unique charges across all lane pairs
  const allCharges = new Map<string, ChargeWithDetails>();
  const chargeOrder: string[] = [];

  for (const lanePair of lane_pairs) {
    for (const charge of lanePair.charges || []) {
      const chargeKey = getChargeKey(charge as any);
      if (!allCharges.has(chargeKey)) {
        allCharges.set(chargeKey, charge as any);
        chargeOrder.push(chargeKey);
      }
    }
  }

  // Sort charges by segment (ORG, PTP, DEST)
  const sortedCharges = Array.from(allCharges.values()).sort((a, b) => {
    const segmentOrder = { 'ORG': 1, 'PTP': 2, 'DEST': 3, 'MGMT': 4 };
    return (segmentOrder[a.charge_segment] || 5) - (segmentOrder[b.charge_segment] || 5);
  });

  // Detect if multi-currency
  const allChargeCurrencies = new Set<string>();
  for (const lanePair of lane_pairs) {
    for (const charge of lanePair.charges || []) {
      allChargeCurrencies.add(charge.charge_currency || 'USD');
    }
  }
  const isMultiCurrency = allChargeCurrencies.size > 1;

  const rows: string[][] = [];

  // Row 1: Charge codes (currency columns and base columns stay blank)
  const chargeCodesRow = Array(BASE_COLUMN_COUNT).fill('');
  let lastSegment = '';

  sortedCharges.forEach((charge, index) => {
    if (charge.charge_segment !== lastSegment) {
      chargeCodesRow.push(''); // Currency column precedes its segment's charges
      lastSegment = charge.charge_segment;
    }

    // Use actual charge code from data or generate one
    const chargeCode = charge.charge_code?.charge_code ||
                      `${charge.charge_segment}${index + 1}`;
    chargeCodesRow.push(chargeCode);
  });

  chargeCodesRow.push('', ''); // Valid From/To columns
  if (isMultiCurrency) {
    chargeCodesRow.push('', ''); // Base Currency Amount, Exchange Rate to Base
  }
  rows.push(chargeCodesRow);

  // Row 2: Units of measurement
  const uomRow = Array(BASE_COLUMN_COUNT).fill('');
  lastSegment = '';

  sortedCharges.forEach((charge) => {
    if (charge.charge_segment !== lastSegment) {
      uomRow.push(''); // Currency column precedes its segment's charges
      lastSegment = charge.charge_segment;
    }

    // Check if UOM is the actual value or if we need to look it up
    let uom = charge.uom || '';

    // If uom looks like it might be a descriptive value (e.g., "per container"), convert it
    if (uom && !uom.match(/^[A-Z]{2,6}$/)) {
      uom = getDefaultUOM(uom);
    }

    // If still no UOM, try unit_of_measurement or derive from charge name
    if (!uom) {
      uom = charge.unit_of_measurement?.unit_of_measurement ||
            getDefaultUOM(charge.charge_name);
    }

    uomRow.push(uom);
  });

  uomRow.push('', ''); // Valid From/To columns
  if (isMultiCurrency) {
    uomRow.push('', ''); // Base Currency Amount, Exchange Rate to Base
  }
  rows.push(uomRow);

  // Row 3: Headers
  const headers = buildHeaders(sortedCharges, isMultiCurrency, baseCurrency);
  rows.push(headers);

  // Data rows - one per lane pair
  for (const lanePair of lane_pairs) {
    const row = buildDataRow(
      lanePair,
      rate_card,
      vendorInfo,
      sortedCharges,
      transportMode,
      isMultiCurrency,
      baseCurrency,
      await getCountryFromLocation(lanePair.origin_location_code || lanePair.port_of_loading_code),
      await getCountryFromLocation(lanePair.delivery_location_code || lanePair.port_of_discharge_code),
    );
    rows.push(row);
  }

  // Add exchange rates summary row for multi-currency exports
  if (isMultiCurrency) {
    const summary = buildExchangeRatesSummaryRow(lane_pairs, baseCurrency);
    if (summary) {
      rows.push([]); // Empty separator row
      rows.push([summary]);
    }
  }

  return rows;
}

/**
 * CSV export — reuses the exact same row layout as the upload template so a
 * re-uploaded export parses correctly (see rate-card-upload.ts).
 */
export async function exportRateCardToStandardCSV(
  rateCardId: string,
  accountSlug: string,
): Promise<string> {
  const rows = await buildStandardExportRows(rateCardId, accountSlug);
  return rows.map((row) => row.map(escapeCSVField).join(',')).join('\n');
}

function escapeCSVField(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function getChargeKey(charge: ChargeWithDetails): string {
  return `${charge.charge_segment}_${charge.charge_code?.charge_code || charge.charge_name}`;
}

function getDefaultUOM(chargeName: string): string {
  const name = chargeName?.toLowerCase() || '';

  // Convert common UOM formats
  if (name === 'per container') return 'CNTR';
  if (name === 'per unit') return 'EA';
  if (name === 'per shipment') return 'SHPT';
  if (name === 'per b/l' || name === 'per bl') return 'BL';

  // Pattern matching
  if (name.includes('minimum') || name.includes('min')) return 'MIN';
  if (name.includes('per kg') || name.includes('weight') || name.includes('/kg')) return 'KG';
  if (name.includes('document') || name.includes('doc')) return 'DOC';
  if (name.includes('container') || name.includes('cntr')) return 'CNTR';
  if (name.includes('bill of lading') || name.includes('b/l') || name.includes('bl')) return 'BL';
  if (name.includes('teu')) return 'TEU';
  if (name.includes('cbm') || name.includes('cubic')) return 'CBM';
  if (name.includes('pallet') || name.includes('plt')) return 'PLT';
  if (name.includes('percentage') || name.includes('%')) return 'PER';
  if (name.includes('each') || name.includes('unit') || name.includes('ea')) return 'EA';
  if (name.includes('entry')) return 'ENTRY';
  if (name.includes('shipment')) return 'SHPT';

  return 'EA'; // default
}

/**
 * The 20 base columns that precede the charge/currency section, in the exact
 * order the upload template (and its parser) expects. Header text mirrors
 * the field names `rate-card-upload.ts` looks up via `row['<Header>']` —
 * changing these breaks re-upload of an exported file.
 */
function buildBaseHeaders(): string[] {
  return [
    'Forwarder',
    'Supplier Code',
    'Import Country Region',
    'Origin Country',
    'Supplier Name',
    'Incoterm',
    'Origin Location',
    'Port of Loading',
    'Port of Discharge',
    'Delivery Location',
    'SHIPMENT MODE',
    'Container Type',
    'Yearly Volume',
    'Weekly Allocation',
    'Direct or TX (via...)',
    'Shipping Line',
    'Agreement',
    'Transit time\n(Days)',
    'D&D Origin',
    'D&D Destination',
  ];
}

function buildHeaders(
  charges: ChargeWithDetails[],
  isMultiCurrency: boolean,
  baseCurrency: string,
): string[] {
  const baseHeaders = buildBaseHeaders();

  // Add charge headers grouped by segment, currency header first (matches
  // the upload template, where e.g. "ORG Currency" precedes the ORG charges)
  let lastSegment = '';
  const chargeHeaders: string[] = [];

  charges.forEach((charge) => {
    if (charge.charge_segment !== lastSegment) {
      chargeHeaders.push(getCurrencyHeaderForSegment(charge.charge_segment));
      lastSegment = charge.charge_segment;
    }

    chargeHeaders.push(charge.charge_name || charge.charge_code?.charge_name || 'Charge');
  });

  const dateHeaders = ['Valid From', 'Valid To'];

  // Add exchange rate columns for multi-currency rate cards. These are not
  // part of the upload template but are additive informational columns at
  // the end of the row, so they don't affect re-upload of the base columns.
  const exchangeRateHeaders = isMultiCurrency
    ? [`Base Currency Amount (${baseCurrency})`, 'Exchange Rate to Base']
    : [];

  return [...baseHeaders, ...chargeHeaders, ...dateHeaders, ...exchangeRateHeaders];
}

function getCurrencyHeaderForSegment(segment: string): string {
  switch (segment) {
    case 'ORG': return 'ORG Currency';
    case 'PTP': return 'PTP Currency';
    case 'DEST': return 'Destination Charge Currency';
    default: return 'Currency';
  }
}

async function getVendorInfo(rateCard: any) {
  const client = getSupabaseServerClient();

  if (rateCard.vendor_relationship_id) {
    const { data } = await client
      .from('vendor_relationships')
      .select(`
        vendor_name,
        vendor_code,
        primary_contact_email,
        vendor_account:vendor_account_id(name)
      `)
      .eq('id', rateCard.vendor_relationship_id)
      .single();

    return data;
  }

  if (rateCard.vendor_account_id) {
    const { data } = await client
      .from('accounts')
      .select('name')
      .eq('id', rateCard.vendor_account_id)
      .single();

    return {
      vendor_name: data?.name || 'NA',
      vendor_code: 'TBA',
      primary_contact_email: '',
      vendor_account: data
    };
  }

  return {
    vendor_name: 'NA',
    vendor_code: 'TBA',
    primary_contact_email: '',
    vendor_account: null
  };
}

/**
 * Maps the rate card's transport mode to the "SHIPMENT MODE" value the
 * upload parser recognizes (rate-card-upload.ts ~line 1081).
 */
function getShipmentModeValue(transportMode: string): string {
  const mode = (transportMode || '').toUpperCase();
  if (mode === 'AIR') return 'AIR';
  if (mode === 'ROAD') return 'ROAD';
  if (mode === 'RAIL') return 'RAIL';
  return 'FCL'; // default / sea
}

function buildDataRow(
  lanePair: RateCardLanePair,
  rateCard: any,
  vendorInfo: any,
  sortedCharges: ChargeWithDetails[],
  transportMode: string,
  isMultiCurrency: boolean,
  baseCurrency: string,
  originCountry: string,
  destCountry: string,
): string[] {
  // Get agreement type and format it
  let agreementType = 'Spot Rate';
  if (rateCard.agreement_type) {
    agreementType = rateCard.agreement_type.split('_')
      .map((word: string) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }

  // Build charge lookup map for this lane pair
  const lanePairCharges = new Map<string, ChargeWithDetails>();
  for (const charge of lanePair.charges || []) {
    lanePairCharges.set(getChargeKey(charge as any), charge as any);
  }

  const row: (string | number)[] = [
    vendorInfo?.vendor_account?.name || vendorInfo?.vendor_name || 'NA', // Forwarder
    vendorInfo?.vendor_code || 'TBA', // Supplier Code
    destCountry, // Import Country Region
    originCountry, // Origin Country
    vendorInfo?.vendor_name || 'NA', // Supplier Name
    lanePair.incoterm?.incoterm_code || 'EXW', // Incoterm
    lanePair.origin_location_code || 'NA', // Origin Location
    lanePair.port_of_loading_code || 'NA', // Port of Loading
    lanePair.port_of_discharge_code || 'NA', // Port of Discharge
    lanePair.delivery_location_code || 'NA', // Delivery Location
    getShipmentModeValue(transportMode), // SHIPMENT MODE
    getContainerTypeDisplay(lanePair, transportMode), // Container Type
    'NA', // Yearly Volume
    'NA', // Weekly Allocation
    'NA', // Direct or TX
    lanePair.carrier?.carrier_code || rateCard.carrier?.carrier_code || 'NA', // Shipping Line
    agreementType, // Agreement
    lanePair.transit_time_days?.toString() || '0', // Transit time (Days)
    getDemurrageDetention(lanePair, 'origin'), // D&D Origin
    getDemurrageDetention(lanePair, 'destination'), // D&D Destination
  ];

  // Pre-compute each segment's currency (from this lane pair's charges) so
  // the currency column can be written BEFORE that segment's charge columns,
  // matching the upload template's column order.
  const segmentCurrency: Record<string, string> = {};
  for (const charge of sortedCharges) {
    if (segmentCurrency[charge.charge_segment]) continue;
    const lanePairCharge = lanePairCharges.get(getChargeKey(charge));
    if (lanePairCharge?.charge_currency) {
      segmentCurrency[charge.charge_segment] = lanePairCharge.charge_currency;
    }
  }

  let lastSegment = '';

  // Track base currency totals for this lane pair
  let lanePairBaseCurrencyTotal = 0;
  let hasAnyBaseCurrencyAmount = false;
  // Collect exchange rates for the row
  const exchangeRatesForRow: string[] = [];

  sortedCharges.forEach((charge) => {
    if (charge.charge_segment !== lastSegment) {
      row.push(segmentCurrency[charge.charge_segment] || 'USD');
      lastSegment = charge.charge_segment;
    }

    const lanePairCharge = lanePairCharges.get(getChargeKey(charge));
    if (lanePairCharge) {
      row.push(lanePairCharge.charge_amount.toFixed(2));

      // Track base currency amount for the exchange rate columns
      const baseAmount = lanePairCharge.base_currency_amount;
      if (baseAmount !== null && baseAmount !== undefined) {
        lanePairBaseCurrencyTotal += baseAmount;
        hasAnyBaseCurrencyAmount = true;
      } else {
        // Fallback: use charge_amount when base_currency_amount is NULL
        lanePairBaseCurrencyTotal += lanePairCharge.charge_amount;
      }

      // Track exchange rate
      if (
        lanePairCharge.exchange_rate_to_base &&
        lanePairCharge.exchange_rate_to_base !== 1.0 &&
        lanePairCharge.charge_currency !== baseCurrency
      ) {
        const rateStr = `${lanePairCharge.charge_currency}->${baseCurrency}: ${lanePairCharge.exchange_rate_to_base}`;
        if (!exchangeRatesForRow.includes(rateStr)) {
          exchangeRatesForRow.push(rateStr);
        }
      }
    } else {
      row.push('0.00');
    }
  });

  // Add validity dates
  const validFrom = lanePair.effective_from || rateCard.effective_from;
  const validTo = lanePair.effective_to || rateCard.effective_to;

  row.push(formatDate(validFrom as any));
  row.push(formatDate(validTo as any));

  // Add exchange rate columns for multi-currency exports
  if (isMultiCurrency) {
    // Base Currency Amount -- leave empty if all base_currency_amount values are NULL
    row.push(hasAnyBaseCurrencyAmount ? lanePairBaseCurrencyTotal.toFixed(2) : '');

    // Exchange Rate to Base -- show unique exchange rates used in this row
    row.push(exchangeRatesForRow.length > 0 ? exchangeRatesForRow.join('; ') : '');
  }

  return row.map(String);
}

/**
 * Build a summary row showing exchange rates used across the rate card.
 */
function buildExchangeRatesSummaryRow(
  lanePairs: RateCardLanePair[],
  baseCurrency: string,
): string {
  const rateMap = new Map<string, number>();

  for (const lanePair of lanePairs) {
    for (const charge of lanePair.charges || []) {
      const chargeCurrency = charge.charge_currency || 'USD';
      if (
        chargeCurrency !== baseCurrency &&
        charge.exchange_rate_to_base &&
        charge.exchange_rate_to_base !== 1.0
      ) {
        const key = `${chargeCurrency}->${baseCurrency}`;
        if (!rateMap.has(key)) {
          rateMap.set(key, charge.exchange_rate_to_base);
        }
      }
    }
  }

  if (rateMap.size === 0) {
    return '';
  }

  const captureDate = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const rateEntries = Array.from(rateMap.entries())
    .map(([pair, rate]) => `${pair} = ${rate.toFixed(8)}`)
    .join('; ');

  return `Exchange Rates Used (captured ${captureDate}): ${rateEntries}`;
}

function getContainerTypeDisplay(lanePair: RateCardLanePair, transportMode: string): string {
  if (transportMode === 'AIR' || transportMode === 'Air') {
    return 'Air - Loose';
  }

  const containerType = lanePair.container_type?.container_type || '';
  const containerSize = lanePair.container_size?.container_size || '';

  if (containerType && containerSize) {
    return `${containerSize} ${containerType}`;
  } else if (containerType) {
    return containerType;
  } else if (containerSize) {
    return containerSize;
  }

  // Default based on transport mode
  if (transportMode === 'SEA' || transportMode === 'Sea') {
    return 'FCL';
  } else if (transportMode === 'ROAD' || transportMode === 'Road') {
    return 'FTL';
  }

  return 'General Cargo';
}

function getDemurrageDetention(lanePair: RateCardLanePair, location: 'origin' | 'destination'): string {
  const demurrage = location === 'origin'
    ? lanePair.demurrage_origin_days
    : lanePair.demurrage_destination_days;

  const detention = location === 'origin'
    ? lanePair.detention_origin_days
    : lanePair.detention_destination_days;

  if (demurrage && detention) {
    return `${demurrage}/${detention}`;
  } else if (demurrage) {
    return demurrage.toString();
  } else if (detention) {
    return detention.toString();
  }

  return '0';
}

async function getCountryFromLocation(locationCode: string | null): Promise<string> {
  if (!locationCode) return 'NA';

  const client = getSupabaseServerClient();

  const { data } = await client
    .from('locations')
    .select('country:country_id(country_code)')
    .eq('location_code', locationCode)
    .single();

  if (data?.country?.country_code) {
    return data.country.country_code.substring(0, 2).toUpperCase();
  }

  // Fallback: Extract from location code
  const countryCode = locationCode.substring(0, 2).toUpperCase();
  return countryCode;
}

function formatDate(dateString: string | null): string {
  if (!dateString) return '';

  try {
    const date = new Date(dateString);
    const day = date.getDate();
    const month = date.toLocaleDateString('en-US', { month: 'short' });
    const year = date.getFullYear().toString().slice(-2);
    return `${day}-${month}-${year}`;
  } catch {
    return '';
  }
}
