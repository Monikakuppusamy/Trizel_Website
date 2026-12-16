/**
 * AT-COM-009 · the rate resolver, exhaustively. Pure: no database, no clock.
 *
 * The point of these tests is the PRECEDENCE. "Treating null as a wildcard" (docs/01 §9 step 2)
 * is under-specified the moment two lines both match, and every under-specified pricing rule
 * eventually bills a customer a number nobody agreed. Each rule below has a test that proves it
 * decides, and a test that proves it does NOT decide beyond its remit.
 */
import { describe, expect, it } from 'vitest';
import {
  selectRateLine, selectRateLines, matchBracket, priceRate, priceAll,
  laneSpecificity, windowLengthDays, withinWindow, matchesLane, toDayNumber,
  AmbiguousRateError, AmbiguousBracketError, NoMatchingBracketError,
  PercentageBaseMissingError, ChainedPercentageError, InvalidRateDateError,
  type RateCandidate, type WeightBracket, type LaneCriteria,
} from '../src/rateResolver';

const MAA = '11111111-1111-1111-1111-111111111111';
const DEL = '22222222-2222-2222-2222-222222222222';
const BOM = '33333333-3333-3333-3333-333333333333';

let seq = 0;
function line(over: Partial<RateCandidate> = {}): RateCandidate {
  seq += 1;
  return {
    id: `line-${seq}`,
    label: over.label ?? `L${seq}`,
    key: 'FREIGHT',
    originLocationId: null,
    destinationLocationId: null,
    basis: 'per_kg',
    ratePaise: 4200,
    percentBp: null,
    percentOfKey: null,
    minimumChargePaise: null,
    effectiveFrom: '2026-01-01',
    effectiveTo: null,
    brackets: [],
    ...over,
  };
}
const on = (onDate = '2026-08-22'): LaneCriteria => ({ originLocationId: MAA, destinationLocationId: DEL, onDate });

describe('dates', () => {
  it('rejects anything that is not a calendar date rather than producing NaN', () => {
    expect(() => toDayNumber('22-08-2026')).toThrow(InvalidRateDateError);
    expect(() => toDayNumber('')).toThrow(InvalidRateDateError);
  });

  it('an open-ended window is infinitely wide; a closed one is inclusive of both ends', () => {
    expect(windowLengthDays({ effectiveFrom: '2026-01-01', effectiveTo: null })).toBe(Infinity);
    expect(windowLengthDays({ effectiveFrom: '2026-01-01', effectiveTo: '2026-01-01' })).toBe(1);
    expect(windowLengthDays({ effectiveFrom: '2026-01-01', effectiveTo: '2026-01-31' })).toBe(31);
  });

  it('the window includes both endpoints and excludes the day either side', () => {
    const w = { effectiveFrom: '2026-08-01', effectiveTo: '2026-08-31' };
    expect(withinWindow(w, '2026-07-31')).toBe(false);
    expect(withinWindow(w, '2026-08-01')).toBe(true);
    expect(withinWindow(w, '2026-08-31')).toBe(true);
    expect(withinWindow(w, '2026-09-01')).toBe(false);
  });
});

describe('lane matching', () => {
  it('a null endpoint on the line is a wildcard; a named one must match exactly', () => {
    expect(matchesLane(line(), on())).toBe(true);
    expect(matchesLane(line({ originLocationId: MAA }), on())).toBe(true);
    expect(matchesLane(line({ originLocationId: BOM }), on())).toBe(false);
    expect(matchesLane(line({ originLocationId: MAA, destinationLocationId: BOM }), on())).toBe(false);
  });

  it('a shipment with no destination yet matches only a destination-wildcard line', () => {
    const criteria: LaneCriteria = { originLocationId: MAA, destinationLocationId: null, onDate: '2026-08-22' };
    expect(matchesLane(line({ originLocationId: MAA }), criteria)).toBe(true);
    expect(matchesLane(line({ originLocationId: MAA, destinationLocationId: DEL }), criteria)).toBe(false);
  });

  it('specificity counts named endpoints, and does not prefer origin over destination', () => {
    expect(laneSpecificity(line({ originLocationId: MAA, destinationLocationId: DEL }))).toBe(2);
    expect(laneSpecificity(line({ originLocationId: MAA }))).toBe(1);
    expect(laneSpecificity(line({ destinationLocationId: DEL }))).toBe(1);
    expect(laneSpecificity(line())).toBe(0);
  });
});

describe('selection · nothing matches', () => {
  it('returns null when no line covers the lane', () => {
    expect(selectRateLine([line({ originLocationId: BOM })], on())).toBeNull();
  });

  it('returns null when every matching line is outside its validity window', () => {
    const expired = line({ effectiveFrom: '2025-01-01', effectiveTo: '2025-12-31' });
    const future = line({ effectiveFrom: '2027-01-01' });
    expect(selectRateLine([expired, future], on())).toBeNull();
  });

  it('a single match is returned without any ranking', () => {
    const only = line({ ratePaise: 999 });
    expect(selectRateLine([only], on())?.id).toBe(only.id);
  });
});

describe('selection · rule 1 · exact lane beats wildcard', () => {
  it('both endpoints beat one endpoint beats none', () => {
    const wildcard = line({ label: 'wildcard' });
    const originOnly = line({ label: 'origin-only', originLocationId: MAA });
    const exact = line({ label: 'exact', originLocationId: MAA, destinationLocationId: DEL });
    expect(selectRateLine([wildcard, originOnly, exact], on())?.label).toBe('exact');
    expect(selectRateLine([wildcard, originOnly], on())?.label).toBe('origin-only');
  });

  it('a MORE specific lane wins even when the wildcard has a much narrower window', () => {
    const exact = line({ label: 'exact', originLocationId: MAA, destinationLocationId: DEL });
    const narrowWildcard = line({ label: 'narrow-wildcard', effectiveFrom: '2026-08-22', effectiveTo: '2026-08-22' });
    expect(selectRateLine([narrowWildcard, exact], on())?.label).toBe('exact');
  });
});

describe('selection · rule 2 · narrower validity beats wider', () => {
  it('a one-month exception beats a year-long agreement at the same specificity', () => {
    const yearly = line({ label: 'yearly', effectiveFrom: '2026-01-01', effectiveTo: '2026-12-31' });
    const monthly = line({ label: 'monthly', effectiveFrom: '2026-08-01', effectiveTo: '2026-08-31' });
    expect(selectRateLine([yearly, monthly], on())?.label).toBe('monthly');
  });

  it('any closed window beats an open-ended one', () => {
    const forever = line({ label: 'forever', effectiveTo: null });
    const decade = line({ label: 'decade', effectiveFrom: '2020-01-01', effectiveTo: '2030-12-31' });
    expect(selectRateLine([forever, decade], on())?.label).toBe('decade');
  });
});

describe('selection · rule 3 · the later agreement supersedes', () => {
  it('same specificity and same window width: the later effective_from wins', () => {
    const older = line({ label: 'older', effectiveFrom: '2026-08-01', effectiveTo: '2026-08-30' });
    const newer = line({ label: 'newer', effectiveFrom: '2026-08-02', effectiveTo: '2026-08-31' });
    expect(selectRateLine([older, newer], on())?.label).toBe('newer');
    expect(selectRateLine([newer, older], on())?.label).toBe('newer');
  });
});

describe('selection · rule 4 · ambiguity is an error that names both', () => {
  it('two identical wildcards throw and name both candidates', () => {
    const a = line({ label: 'card-A/FREIGHT' });
    const b = line({ label: 'card-B/FREIGHT' });
    let thrown: AmbiguousRateError | null = null;
    try { selectRateLine([a, b], on()); } catch (e) { thrown = e as AmbiguousRateError; }
    expect(thrown).toBeInstanceOf(AmbiguousRateError);
    expect(thrown!.candidates.map((c) => c.id).sort()).toEqual([a.id, b.id].sort());
    expect(thrown!.message).toContain('card-A/FREIGHT');
    expect(thrown!.message).toContain('card-B/FREIGHT');
  });

  it('origin-only versus destination-only is ambiguous, not silently resolved', () => {
    const fromMaa = line({ label: 'from-MAA', originLocationId: MAA });
    const toDel = line({ label: 'to-DEL', destinationLocationId: DEL });
    expect(() => selectRateLine([fromMaa, toDel], on())).toThrow(AmbiguousRateError);
  });

  it('the ambiguity is only between the tied FRONT RUNNERS, not every eligible line', () => {
    const a = line({ label: 'tied-A', originLocationId: MAA });
    const b = line({ label: 'tied-B', destinationLocationId: DEL });
    const alsoEligible = line({ label: 'wildcard' });
    let thrown: AmbiguousRateError | null = null;
    try { selectRateLine([a, b, alsoEligible], on()); } catch (e) { thrown = e as AmbiguousRateError; }
    expect(thrown!.candidates).toHaveLength(2);
    expect(thrown!.candidates.map((c) => c.label).sort()).toEqual(['tied-A', 'tied-B']);
  });

  it('is deterministic: input order never changes the outcome', () => {
    const exact = line({ label: 'exact', originLocationId: MAA, destinationLocationId: DEL });
    const monthly = line({ label: 'monthly', effectiveFrom: '2026-08-01', effectiveTo: '2026-08-31' });
    const wildcard = line({ label: 'wildcard' });
    for (const order of [[exact, monthly, wildcard], [wildcard, monthly, exact], [monthly, exact, wildcard]]) {
      expect(selectRateLine(order, on())?.label).toBe('exact');
    }
  });
});

describe('selection · many charge codes at once', () => {
  it('resolves one winner per key and skips keys with no eligible line', () => {
    const freightExact = line({ key: 'FREIGHT', label: 'freight-exact', originLocationId: MAA, destinationLocationId: DEL });
    const freightWild = line({ key: 'FREIGHT', label: 'freight-wild' });
    const pickup = line({ key: 'PICKUP', label: 'pickup', basis: 'per_shipment', ratePaise: 60000 });
    const handlingElsewhere = line({ key: 'HANDLING', originLocationId: BOM });
    const out = selectRateLines([freightExact, freightWild, pickup, handlingElsewhere], on());
    expect([...out.keys()]).toEqual(['FREIGHT', 'PICKUP']);
    expect(out.get('FREIGHT')!.label).toBe('freight-exact');
  });

  it('an ambiguity in one charge code fails the whole resolution rather than pricing the rest', () => {
    const a = line({ key: 'FREIGHT', label: 'A' });
    const b = line({ key: 'FREIGHT', label: 'B' });
    const pickup = line({ key: 'PICKUP', basis: 'per_shipment', ratePaise: 60000 });
    expect(() => selectRateLines([a, b, pickup], on())).toThrow(AmbiguousRateError);
  });
});

/* ─────────────────────────────── brackets ─────────────────────────────── */

const bracket = (over: Partial<WeightBracket> & { id: string }): WeightBracket => ({
  name: null, weightFromKg: 0, weightToKg: null, ratePaise: 0, minimumChargePaise: null, ...over,
});
const slabLine = (brackets: WeightBracket[]) => line({ basis: 'slab', ratePaise: null, brackets, label: 'SLAB/FREIGHT' });

describe('weight brackets', () => {
  const iata = [
    bracket({ id: 'b-min', name: 'MIN', weightFromKg: 0, weightToKg: 45, ratePaise: 9000 }),
    bracket({ id: 'b-45', name: '+45', weightFromKg: 45, weightToKg: 100, ratePaise: 7000 }),
    bracket({ id: 'b-100', name: '+100', weightFromKg: 100, weightToKg: null, ratePaise: 5500 }),
  ];

  it('intervals are half-open, so a boundary weight belongs to exactly one slab', () => {
    const l = slabLine(iata);
    expect(matchBracket(l, 44.999).name).toBe('MIN');
    expect(matchBracket(l, 45).name).toBe('+45');
    expect(matchBracket(l, 99.999).name).toBe('+45');
    expect(matchBracket(l, 100).name).toBe('+100');
    expect(matchBracket(l, 10_000).name).toBe('+100');
  });

  it('a weight outside every slab is an error naming the weight, not a zero', () => {
    const l = slabLine([bracket({ id: 'b', name: '+45', weightFromKg: 45, weightToKg: 100, ratePaise: 7000 })]);
    expect(() => matchBracket(l, 12)).toThrow(NoMatchingBracketError);
    expect(() => matchBracket(l, 12)).toThrow(/12 kg falls outside every slab/);
  });

  it('overlapping slabs are an error naming both, never a silent pick', () => {
    const l = slabLine([
      bracket({ id: 'b1', name: '+45', weightFromKg: 45, weightToKg: 200, ratePaise: 7000 }),
      bracket({ id: 'b2', name: '+100', weightFromKg: 100, weightToKg: null, ratePaise: 5500 }),
    ]);
    let thrown: AmbiguousBracketError | null = null;
    try { matchBracket(l, 150); } catch (e) { thrown = e as AmbiguousBracketError; }
    expect(thrown).toBeInstanceOf(AmbiguousBracketError);
    expect(thrown!.brackets.map((b) => b.id).sort()).toEqual(['b1', 'b2']);
  });
});

/* ─────────────────────────────── pricing ─────────────────────────────── */

describe('pricing · docs/01 §9 step 4 · amount = MAX(quantity x rate, minimum)', () => {
  it('per kg multiplies the server-resolved chargeable weight', () => {
    const p = priceRate(line({ basis: 'per_kg', ratePaise: 4200 }), { chargeableWeightKg: 184 });
    expect(p).toMatchObject({ quantity: 184, unit: 'KG', ratePaise: 4200, amountPaise: 772800, minimumApplied: false });
  });

  it('per shipment and per house bill are one unit, and differ only in the printed unit', () => {
    expect(priceRate(line({ basis: 'per_shipment', ratePaise: 60000 }), { chargeableWeightKg: 184 }))
      .toMatchObject({ quantity: 1, unit: 'SHIPMENT', amountPaise: 60000 });
    expect(priceRate(line({ basis: 'per_house_bill', ratePaise: 25000 }), { chargeableWeightKg: 184 }))
      .toMatchObject({ quantity: 1, unit: 'DOC', amountPaise: 25000 });
  });

  it('a slab rate prices at the matching slab and names it', () => {
    const l = slabLine([
      bracket({ id: 'b-min', name: 'MIN', weightFromKg: 0, weightToKg: 45, ratePaise: 9000, minimumChargePaise: 150000 }),
      bracket({ id: 'b-45', name: '+45', weightFromKg: 45, weightToKg: null, ratePaise: 7000 }),
    ]);
    expect(priceRate(l, { chargeableWeightKg: 120 }))
      .toMatchObject({ quantity: 120, unit: 'KG', ratePaise: 7000, amountPaise: 840000, bracketName: '+45' });
  });

  it('the minimum charge replaces the computed amount and the line stays internally consistent', () => {
    // 12 kg x 4200 = 50,400 paise, below the 100,000 paise minimum.
    const p = priceRate(line({ basis: 'per_kg', ratePaise: 4200, minimumChargePaise: 100000 }), { chargeableWeightKg: 12 });
    expect(p.amountPaise).toBe(100000);
    expect(p.minimumApplied).toBe(true);
    // quantity x rate must still equal amount, or chargeLineService.validateChargeLines refuses
    // the line as an unlogged override and the invoice cannot be generated.
    expect(Math.round(p.quantity * p.ratePaise)).toBe(p.amountPaise);
    expect(p.note).toContain('minimum charge');
  });

  it("a slab's own minimum overrides the line's minimum", () => {
    const l = slabLine([bracket({ id: 'b', name: 'MIN', weightFromKg: 0, weightToKg: null, ratePaise: 100, minimumChargePaise: 90000 })]);
    const withLineMinimum = { ...l, minimumChargePaise: 10000 };
    expect(priceRate(withLineMinimum, { chargeableWeightKg: 5 }).amountPaise).toBe(90000);
  });

  it('rounds to whole paise, never floats', () => {
    const p = priceRate(line({ basis: 'per_kg', ratePaise: 4233 }), { chargeableWeightKg: 97.5 });
    expect(p.amountPaise).toBe(Math.round(97.5 * 4233));
    expect(Number.isInteger(p.amountPaise)).toBe(true);
  });
});

describe('pricing · percentages', () => {
  const fuel = line({ key: 'OTHER', label: 'FUEL', basis: 'percentage', ratePaise: null, percentBp: 1500, percentOfKey: 'FREIGHT' });

  it('applies basis points to the base charge already priced on the shipment', () => {
    const p = priceRate(fuel, { chargeableWeightKg: 100, baseAmountsByKey: new Map([['FREIGHT', 772800]]) });
    expect(p.amountPaise).toBe(Math.round((772800 * 1500) / 10000)); // 15% = 115,920 paise
    expect(p).toMatchObject({ quantity: 1, unit: 'OTHER' });
    expect(Math.round(p.quantity * p.ratePaise)).toBe(p.amountPaise);
  });

  it('refuses when the base charge did not resolve, rather than charging zero', () => {
    expect(() => priceRate(fuel, { chargeableWeightKg: 100, baseAmountsByKey: new Map() }))
      .toThrow(PercentageBaseMissingError);
  });

  it('prices absolute charges first, so a percentage never depends on Map order', () => {
    const freight = line({ key: 'FREIGHT', basis: 'per_kg', ratePaise: 4200 });
    const selected = new Map([['OTHER', fuel], ['FREIGHT', freight]]); // percentage listed FIRST
    const priced = priceAll(selected, { chargeableWeightKg: 100 });
    const byKey = Object.fromEntries(priced.map((p) => [p.key, p.amountPaise]));
    expect(byKey.FREIGHT).toBe(420000);
    expect(byKey.OTHER).toBe(63000); // 15% of 420,000
  });

  it('refuses a percentage of a percentage instead of resolving it in some pass order', () => {
    const a = line({ key: 'SURCHARGE_A', basis: 'percentage', ratePaise: null, percentBp: 1000, percentOfKey: 'FREIGHT' });
    const b = line({ key: 'SURCHARGE_B', basis: 'percentage', ratePaise: null, percentBp: 500, percentOfKey: 'SURCHARGE_A' });
    const freight = line({ key: 'FREIGHT', basis: 'per_kg', ratePaise: 4200 });
    const selected = new Map([['FREIGHT', freight], ['SURCHARGE_A', a], ['SURCHARGE_B', b]]);
    expect(() => priceAll(selected, { chargeableWeightKg: 100 })).toThrow(ChainedPercentageError);
  });
});

describe('pricing · a whole shipment', () => {
  it('prices a realistic card end to end with no human input', () => {
    const selected = selectRateLines([
      line({ key: 'FREIGHT', label: 'RC/FREIGHT MAA->DEL', basis: 'slab', ratePaise: null, originLocationId: MAA, destinationLocationId: DEL,
        brackets: [
          bracket({ id: 'b1', name: 'MIN', weightFromKg: 0, weightToKg: 45, ratePaise: 9000, minimumChargePaise: 150000 }),
          bracket({ id: 'b2', name: '+45', weightFromKg: 45, weightToKg: null, ratePaise: 6800 }),
        ] }),
      line({ key: 'PICKUP', label: 'RC/PICKUP', basis: 'per_shipment', ratePaise: 60000 }),
      line({ key: 'HANDLING', label: 'RC/HANDLING', basis: 'per_kg', ratePaise: 150, minimumChargePaise: 35000 }),
    ], on());
    const priced = priceAll(selected, { chargeableWeightKg: 184 });
    const byKey = Object.fromEntries(priced.map((p) => [p.key, p]));
    expect(byKey.FREIGHT!.amountPaise).toBe(184 * 6800);
    expect(byKey.PICKUP!.amountPaise).toBe(60000);
    expect(byKey.HANDLING!.amountPaise).toBe(35000); // 184 x 150 = 27,600 -> minimum wins
    expect(byKey.HANDLING!.minimumApplied).toBe(true);
    expect(priced.reduce((s, p) => s + p.amountPaise, 0)).toBe(184 * 6800 + 60000 + 35000);
    for (const p of priced) expect(Math.round(p.quantity * p.ratePaise)).toBe(p.amountPaise);
  });
});
