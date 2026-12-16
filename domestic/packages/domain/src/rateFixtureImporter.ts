/**
 * AT-COM-018 · the rate-fixture pack Broekman loads: a pure CSV importer/validator for the
 * COM-03 rate catalogue (customer sell rates and vendor buy rates).
 *
 * "Rate entry is a client obligation per the catalog" (docs/01 §9-10) — SVaaN ships the template
 * and the validator, not the data. This file is PURE: it takes CSV text and the caller's own
 * known-charge-code set and returns which rows are valid and which are rejected, by row number.
 * Nothing here touches a database, so a bad row is caught here rather than surfacing as a 500 or
 * an opaque constraint violation once it reaches rateCardService.addRateLine / addVendorRate.
 *
 * RATE_BASES and COST_CODES are imported from rateCardService.ts rather than re-listed here: this
 * repo's own postmortem (HANDOFF.md, "check a permission's grant list, never its name") is about a
 * gate drifting from its own definition, and a duplicated enum literal is the same failure mode
 * one column over — so there is exactly one place these two lists are spelled out.
 *
 * Row-level checks replicate migration 20260823140016_dom015_rate_catalogue.sql exactly:
 *   - rate_basis must be one of RATE_BASES                              ("bad unit")
 *   - a slab row's weight_from_kg >= 0 and weight_to_kg (if any) > weight_from_kg,
 *     `domestic_rate_weight_brackets_range`                             ("inverted slab")
 *   - a sell row's charge code must be in the caller's known set; a buy row's cost code must be
 *     one of COST_CODES                                                 ("unknown charge code")
 *   - the basis-shape CHECK (customer_rate_lines_basis_shape / vendor_rates_basis_shape): a money
 *     basis (per_kg/per_shipment/per_house_bill) carries rate_paise and forbids percent_bp/
 *     percent_of_code; slab carries none of the three (the brackets carry the rate); percentage
 *     carries percent_bp + percent_of_code and forbids rate_paise
 */
import { RATE_BASES, COST_CODES } from './rateCardService';

export type RateFixtureSide = 'sell' | 'buy';
export type RateFixtureBasis = (typeof RATE_BASES)[number];

const RATE_BASIS_SET: ReadonlySet<string> = new Set(RATE_BASES);
const COST_CODE_SET: ReadonlySet<string> = new Set(COST_CODES);

const COLUMNS = [
  'side', 'card_or_vendor_code', 'charge_or_cost_code', 'rate_basis', 'rate_paise',
  'percent_bp', 'percent_of_code', 'minimum_charge_paise', 'weight_from_kg', 'weight_to_kg',
  'effective_from', 'effective_to', 'notes',
] as const;

export interface ParsedRateRow {
  readonly row: number;
  readonly side: RateFixtureSide;
  readonly cardOrVendorCode: string;
  readonly chargeOrCostCode: string;
  readonly rateBasis: RateFixtureBasis;
  readonly ratePaise: number | null;
  readonly percentBp: number | null;
  readonly percentOfCode: string | null;
  readonly minimumChargePaise: number | null;
  readonly weightFromKg: number | null;
  readonly weightToKg: number | null;
  readonly effectiveFrom: string | null;
  readonly effectiveTo: string | null;
  readonly notes: string | null;
}

export interface RejectedRateRow {
  readonly row: number;
  readonly errors: string[];
}

export interface ParseRateFixtureResult {
  readonly valid: ParsedRateRow[];
  readonly rejected: RejectedRateRow[];
}

/** Splits one CSV line on commas, honouring double-quoted fields (with "" as an escaped quote). */
function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i += 1; } else { inQuotes = false; }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += ch ?? '';
    }
  }
  out.push(cur);
  return out.map((v) => v.trim());
}

interface FieldParse<T> { readonly value: T; readonly invalid: boolean; }

function parseOptionalInt(raw: string): FieldParse<number | null> {
  if (raw === '') return { value: null, invalid: false };
  if (!/^-?\d+$/.test(raw)) return { value: null, invalid: true };
  return { value: Number.parseInt(raw, 10), invalid: false };
}

function parseOptionalNumber(raw: string): FieldParse<number | null> {
  if (raw === '') return { value: null, invalid: false };
  const n = Number(raw);
  return Number.isFinite(n) ? { value: n, invalid: false } : { value: null, invalid: true };
}

function fieldOf(fields: string[], header: string[], name: string): string {
  const i = header.indexOf(name);
  if (i === -1) return '';
  return fields[i] ?? '';
}

/** migration dom015's *_basis_shape CHECK, replicated so a bad shape is a row error, not a 500. */
function basisShapeErrors(
  basis: RateFixtureBasis, ratePaise: number | null, percentBp: number | null, percentOfCode: string | null,
): string[] {
  const errors: string[] = [];
  if (basis === 'per_kg' || basis === 'per_shipment' || basis === 'per_house_bill') {
    if (ratePaise === null) errors.push(`basis shape: "${basis}" requires rate_paise`);
    if (percentBp !== null || percentOfCode !== null) {
      errors.push(`basis shape: "${basis}" forbids percent_bp and percent_of_code`);
    }
  } else if (basis === 'slab') {
    if (ratePaise !== null || percentBp !== null || percentOfCode !== null) {
      errors.push('basis shape: "slab" forbids rate_paise, percent_bp and percent_of_code (the weight brackets carry the rate)');
    }
  } else if (basis === 'percentage') {
    if (ratePaise !== null) errors.push('basis shape: "percentage" forbids rate_paise');
    if (percentBp === null || percentOfCode === null) {
      errors.push('basis shape: "percentage" requires both percent_bp and percent_of_code');
    }
  }
  return errors;
}

/**
 * Parses and validates a rate-fixture CSV. Row numbers are 1-based over the DATA rows (the
 * header is excluded). Every row lands in exactly one of `valid` or `rejected` — never both,
 * never neither.
 *
 * `knownChargeCodes` is the account's configured charge codes (the set `rateCardService.
 * addRateLine` checks `side==='sell'` rows against, via `charge_tax_attributes`); it is a
 * parameter rather than a query so this function stays pure and unit-testable without a database.
 * `side==='buy'` rows are checked against COST_CODES instead, since a vendor rate's cost code is
 * a fixed enum rather than a per-account catalogue.
 */
export function parseRateFixtureCsv(csvText: string, knownChargeCodes: ReadonlySet<string>): ParseRateFixtureResult {
  const rawLines = csvText.split(/\r\n|\n|\r/);
  // A trailing newline in the file produces one spurious empty final line; drop it so it does not
  // become a phantom rejected row that shifts every row number after it.
  const lines = rawLines[rawLines.length - 1] === '' ? rawLines.slice(0, -1) : rawLines;

  const valid: ParsedRateRow[] = [];
  const rejected: RejectedRateRow[] = [];
  if (lines.length === 0) return { valid, rejected };

  const header = splitCsvLine(lines[0] ?? '').map((h) => h.toLowerCase());
  const dataLines = lines.slice(1);

  dataLines.forEach((line, idx) => {
    const rowNum = idx + 1;
    const fields = splitCsvLine(line);
    const get = (name: (typeof COLUMNS)[number]) => fieldOf(fields, header, name);

    const sideRaw = get('side').toLowerCase();
    const cardOrVendorCode = get('card_or_vendor_code').trim();
    const chargeOrCostCode = get('charge_or_cost_code').trim().toUpperCase();
    const rateBasisRaw = get('rate_basis').toLowerCase();
    const ratePaiseParse = parseOptionalInt(get('rate_paise'));
    const percentBpParse = parseOptionalInt(get('percent_bp'));
    const percentOfCode = get('percent_of_code').trim().toUpperCase() || null;
    const minimumChargeParse = parseOptionalInt(get('minimum_charge_paise'));
    const weightFromParse = parseOptionalNumber(get('weight_from_kg'));
    const weightToParse = parseOptionalNumber(get('weight_to_kg'));
    const effectiveFrom = get('effective_from').trim() || null;
    const effectiveTo = get('effective_to').trim() || null;
    const notes = get('notes').trim() || null;

    const errors: string[] = [];

    if (sideRaw !== 'sell' && sideRaw !== 'buy') {
      errors.push(`invalid side "${sideRaw}": expected "sell" or "buy"`);
    }
    if (!cardOrVendorCode) errors.push('card_or_vendor_code is required');
    if (!chargeOrCostCode) errors.push('charge_or_cost_code is required');

    const rateBasisValid = RATE_BASIS_SET.has(rateBasisRaw);
    if (!rateBasisValid) {
      errors.push(`bad unit: rate_basis "${rateBasisRaw}" is not one of ${RATE_BASES.join(', ')}`);
    }

    if (ratePaiseParse.invalid) errors.push('invalid number in rate_paise');
    if (percentBpParse.invalid) errors.push('invalid number in percent_bp');
    if (minimumChargeParse.invalid) errors.push('invalid number in minimum_charge_paise');
    if (weightFromParse.invalid) errors.push('invalid number in weight_from_kg');
    if (weightToParse.invalid) errors.push('invalid number in weight_to_kg');

    if (rateBasisValid && rateBasisRaw === 'slab' && !weightFromParse.invalid && !weightToParse.invalid) {
      const from = weightFromParse.value;
      const to = weightToParse.value;
      if (from === null) {
        errors.push('inverted slab: weight_from_kg is required for a slab row');
      } else if (from < 0) {
        errors.push(`inverted slab: weight_from_kg (${from}) must be >= 0`);
      } else if (to !== null && to <= from) {
        errors.push(`inverted slab: weight_to_kg (${to}) must be greater than weight_from_kg (${from})`);
      }
    }

    if (chargeOrCostCode) {
      if (sideRaw === 'sell' && !knownChargeCodes.has(chargeOrCostCode)) {
        errors.push(`unknown charge code: "${chargeOrCostCode}" is not a configured charge code for this account`);
      } else if (sideRaw === 'buy' && !COST_CODE_SET.has(chargeOrCostCode)) {
        errors.push(`unknown charge code: "${chargeOrCostCode}" is not one of ${COST_CODES.join(', ')}`);
      }
    }

    if (rateBasisValid && !ratePaiseParse.invalid && !percentBpParse.invalid) {
      errors.push(...basisShapeErrors(rateBasisRaw as RateFixtureBasis, ratePaiseParse.value, percentBpParse.value, percentOfCode));
    }

    if (errors.length > 0) {
      rejected.push({ row: rowNum, errors });
      return;
    }

    valid.push({
      row: rowNum,
      side: sideRaw as RateFixtureSide,
      cardOrVendorCode,
      chargeOrCostCode,
      rateBasis: rateBasisRaw as RateFixtureBasis,
      ratePaise: ratePaiseParse.value,
      percentBp: percentBpParse.value,
      percentOfCode,
      minimumChargePaise: minimumChargeParse.value,
      weightFromKg: weightFromParse.value,
      weightToKg: weightToParse.value,
      effectiveFrom,
      effectiveTo,
      notes,
    });
  });

  return { valid, rejected };
}
