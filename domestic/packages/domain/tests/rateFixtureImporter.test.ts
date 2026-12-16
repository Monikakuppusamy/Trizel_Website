/**
 * AT-COM-018 · the rate-fixture importer, on the 4-row sample fixture. Pure: no database, no
 * TRIZEL_TEST_DB skip-guard, matching rateResolver.test.ts's pattern for the resolver it feeds.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseRateFixtureCsv } from '../src/rateFixtureImporter';

const FIXTURE_PATH = join(
  dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'fixtures', 'rate-import', 'rate_import_sample.csv',
);
const KNOWN_CHARGE_CODES = new Set(['FREIGHT', 'HANDLING']);

describe('AT-COM-018 · parseRateFixtureCsv on the 4-row sample', () => {
  const csvText = readFileSync(FIXTURE_PATH, 'utf8');
  const result = parseRateFixtureCsv(csvText, KNOWN_CHARGE_CODES);

  it('imports exactly the one valid row', () => {
    expect(result.valid).toHaveLength(1);
    expect(result.rejected).toHaveLength(3);
  });

  it('row 1 is the valid FREIGHT per_kg row', () => {
    const row = result.valid[0];
    expect(row?.row).toBe(1);
    expect(row).toMatchObject({
      side: 'sell', cardOrVendorCode: 'RC-SI-2026-AIR', chargeOrCostCode: 'FREIGHT',
      rateBasis: 'per_kg', ratePaise: 4200, minimumChargePaise: 50000,
    });
  });

  it('row 2 is rejected for a bad unit (rate_basis out of the RATE_BASES enum)', () => {
    const rejection = result.rejected.find((r) => r.row === 2);
    expect(rejection).toBeDefined();
    expect(rejection?.errors.some((e) => e.startsWith('bad unit'))).toBe(true);
  });

  it('row 3 is rejected for an inverted slab (weight_to_kg <= weight_from_kg)', () => {
    const rejection = result.rejected.find((r) => r.row === 3);
    expect(rejection).toBeDefined();
    expect(rejection?.errors.some((e) => e.startsWith('inverted slab'))).toBe(true);
  });

  it('row 4 is rejected for an unknown charge code (not in the caller-supplied set)', () => {
    const rejection = result.rejected.find((r) => r.row === 4);
    expect(rejection).toBeDefined();
    expect(rejection?.errors.some((e) => e.startsWith('unknown charge code'))).toBe(true);
  });

  it('each rejection names only the one failure specific to its row', () => {
    // row 2's basis is bad, so its shape can't be judged - it must not also carry a shape error.
    const row2 = result.rejected.find((r) => r.row === 2);
    expect(row2?.errors).toHaveLength(1);
    // row 3's slab shape (no rate_paise/percent) is otherwise valid - only the range check fires.
    const row3 = result.rejected.find((r) => r.row === 3);
    expect(row3?.errors).toHaveLength(1);
    // row 4's basis and shape are fine - only the charge-code lookup fires.
    const row4 = result.rejected.find((r) => r.row === 4);
    expect(row4?.errors).toHaveLength(1);
  });
});

describe('AT-COM-018 · parseRateFixtureCsv, additional shapes', () => {
  const header = 'side,card_or_vendor_code,charge_or_cost_code,rate_basis,rate_paise,percent_bp,percent_of_code,minimum_charge_paise,weight_from_kg,weight_to_kg,effective_from,effective_to,notes';

  it('accepts a buy-side row whose cost code is one of COST_CODES rather than a per-account charge code', () => {
    const csv = `${header}\nbuy,AIRVENDOR,AIR_FREIGHT,per_kg,3900,,,,,,2026-01-01,,\n`;
    const result = parseRateFixtureCsv(csv, new Set());
    expect(result.rejected).toEqual([]);
    expect(result.valid).toHaveLength(1);
  });

  it('rejects a buy-side row whose cost code is not one of COST_CODES', () => {
    const csv = `${header}\nbuy,AIRVENDOR,NOT_A_COST_CODE,per_kg,3900,,,,,,2026-01-01,,\n`;
    const result = parseRateFixtureCsv(csv, new Set());
    expect(result.valid).toEqual([]);
    expect(result.rejected[0]?.errors.some((e) => e.startsWith('unknown charge code'))).toBe(true);
  });

  it('rejects a percentage row missing percent_of_code (basis-shape CHECK)', () => {
    const csv = `${header}\nsell,RC-1,FUEL,percentage,,500,,,,,2026-01-01,,\n`;
    const result = parseRateFixtureCsv(csv, new Set(['FUEL']));
    expect(result.valid).toEqual([]);
    expect(result.rejected[0]?.errors.some((e) => e.includes('basis shape'))).toBe(true);
  });

  it('rejects a per_kg row that also carries a percent_bp (basis-shape CHECK)', () => {
    const csv = `${header}\nsell,RC-1,FREIGHT,per_kg,4200,500,,,,,2026-01-01,,\n`;
    const result = parseRateFixtureCsv(csv, new Set(['FREIGHT']));
    expect(result.valid).toEqual([]);
    expect(result.rejected[0]?.errors.some((e) => e.includes('basis shape'))).toBe(true);
  });
});
