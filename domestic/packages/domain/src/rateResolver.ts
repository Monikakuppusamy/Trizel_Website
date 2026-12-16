/**
 * AT-COM-009 · the rate resolver · PURE. No database, no clock, no configuration.
 *
 * docs/01 §9 states the sell-side auto-application logic in five steps:
 *   1. find the active rate card matching customer + mode + effective date
 *   2. match the route on origin/destination, treating null as a wildcard
 *   3. match the slab where chargeable_weight falls between min and max
 *   4. amount = MAX(chargeable_weight x rate, minimum_charge)
 *   5. create charge lines flagged is_auto_rated
 * Step 1 is a database query (the service does it). Steps 2-4 are this file, and they are pure
 * so that the precedence rules can be tested exhaustively without a database.
 *
 * WHAT THE DOC DOES NOT SAY, AND THIS FILE DECIDES (ADR-012 §Precedence):
 * "treating null as a wildcard" leaves the case where SEVERAL lines match one charge code -
 * an exact lane and a wildcard, or two overlapping validity windows. Picking silently is how a
 * customer gets billed at a rate nobody agreed. The order is:
 *
 *   1. LANE SPECIFICITY, descending. Both endpoints named (2) beats one (1) beats neither (0).
 *      An origin-only line and a destination-only line are BOTH specificity 1: there is no
 *      principled reason why "from Chennai, anywhere" should beat "to Delhi, from anywhere", so
 *      they do not separate here and fall through to the next rule.
 *   2. VALIDITY NARROWNESS, ascending. The shorter window wins: a rate agreed for one month is a
 *      deliberate exception to a rate agreed for a year. An open-ended window is infinitely wide.
 *   3. LATER effective_from wins. The documented tie-break: between two equally specific,
 *      equally wide agreements the more recent one is the renegotiation of the older.
 *   4. Still tied -> AmbiguousRateError, naming BOTH candidates. Never a silent pick.
 *
 * Weight brackets follow the same discipline: intervals are half-open [from, to) so that 45.0 kg
 * belongs to exactly one slab, no bracket -> NoMatchingBracketError naming the weight, and two
 * overlapping brackets -> AmbiguousBracketError naming both.
 *
 * Q-06 BOUNDARY. `chargeableWeightKg` is an INPUT. This file never decides which weight is
 * authoritative for billing, and never computes a volumetric weight; the server resolves that
 * from the LR and the tenant's configured divisor before calling in.
 */

export type RateBasis = 'per_kg' | 'per_shipment' | 'per_house_bill' | 'slab' | 'percentage';

/** The unit that lands on lr_charge_lines.unit / lr_cost_lines.unit (migration 012 CHECK). */
export type RateUnit = 'KG' | 'SHIPMENT' | 'PIECE' | 'DOC' | 'HOUR' | 'OTHER';

export interface WeightBracket {
  readonly id: string;
  readonly name: string | null;
  readonly weightFromKg: number;
  /** null = the open-ended top slab. */
  readonly weightToKg: number | null;
  readonly ratePaise: number;
  readonly minimumChargePaise: number | null;
}

/**
 * One rate line, normalised. Sell and buy differ in the database (a sell line hangs off a card,
 * a buy rate off a vendor) and are identical here on purpose: one resolver, one set of
 * precedence rules, one set of tests. `effectiveFrom`/`effectiveTo` are the EFFECTIVE window -
 * for the sell side the loader has already intersected the card's window with the line's.
 */
export interface RateCandidate {
  readonly id: string;
  /** Human-readable, used verbatim in error messages: 'RC-SI-2026-AIR/FREIGHT MAA->DEL'. */
  readonly label: string;
  /** The thing being priced: a charge code (sell) or a cost code (buy). */
  readonly key: string;
  readonly originLocationId: string | null;
  readonly destinationLocationId: string | null;
  readonly basis: RateBasis;
  readonly ratePaise: number | null;
  readonly percentBp: number | null;
  readonly percentOfKey: string | null;
  readonly minimumChargePaise: number | null;
  /** ISO yyyy-mm-dd. */
  readonly effectiveFrom: string;
  /** ISO yyyy-mm-dd, or null for open-ended. */
  readonly effectiveTo: string | null;
  readonly brackets: readonly WeightBracket[];
}

export interface LaneCriteria {
  readonly originLocationId: string | null;
  readonly destinationLocationId: string | null;
  /** ISO yyyy-mm-dd; the date the rate is being applied for (the LR date, not "today"). */
  readonly onDate: string;
}

export interface PricedRate {
  readonly key: string;
  readonly rateLineId: string;
  readonly label: string;
  readonly basis: RateBasis;
  readonly quantity: number;
  readonly unit: RateUnit;
  readonly ratePaise: number;
  readonly amountPaise: number;
  /** True when the minimum charge replaced the computed amount (docs/01 §9 step 4). */
  readonly minimumApplied: boolean;
  readonly bracketName: string | null;
  readonly percentOfKey: string | null;
  /** Suffix a caller may append to a line description; '' when there is nothing to say. */
  readonly note: string;
}

/* ─────────────────────────────── errors ─────────────────────────────── */

export class AmbiguousRateError extends Error {
  constructor(
    public readonly key: string,
    public readonly candidates: ReadonlyArray<{ id: string; label: string }>,
  ) {
    super(
      `${candidates.length} rate lines match ${key} equally well and nothing separates them: ` +
      `${candidates.map((c) => `${c.label} (${c.id})`).join(' and ')}. ` +
      `Narrow one of them by lane or by validity window, or deactivate one.`,
    );
    this.name = 'AmbiguousRateError';
  }
}

export class AmbiguousBracketError extends Error {
  constructor(
    public readonly label: string,
    public readonly weightKg: number,
    public readonly brackets: ReadonlyArray<{ id: string; name: string | null }>,
  ) {
    super(
      `${weightKg} kg falls in ${brackets.length} overlapping weight slabs of ${label}: ` +
      `${brackets.map((b) => `${b.name ?? 'unnamed'} (${b.id})`).join(' and ')}. Slabs must not overlap.`,
    );
    this.name = 'AmbiguousBracketError';
  }
}

export class NoMatchingBracketError extends Error {
  constructor(public readonly label: string, public readonly weightKg: number) {
    super(`${label} is a slab rate and ${weightKg} kg falls outside every slab. Add a slab that covers it (leave the top slab's upper bound empty for "and above").`);
    this.name = 'NoMatchingBracketError';
  }
}

export class PercentageBaseMissingError extends Error {
  constructor(public readonly key: string, public readonly ofKey: string) {
    super(`${key} is a percentage of ${ofKey}, but ${ofKey} did not resolve on this shipment, so there is nothing to take a percentage of.`);
    this.name = 'PercentageBaseMissingError';
  }
}

export class ChainedPercentageError extends Error {
  constructor(public readonly key: string, public readonly ofKey: string) {
    super(`${key} is a percentage of ${ofKey}, which is itself a percentage. A percentage of a percentage is not supported: point it at an absolute charge.`);
    this.name = 'ChainedPercentageError';
  }
}

export class InvalidRateDateError extends Error {
  constructor(public readonly value: string) {
    super(`"${value}" is not a calendar date (YYYY-MM-DD).`);
    this.name = 'InvalidRateDateError';
  }
}

/* ─────────────────────────────── dates ─────────────────────────────── */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Days since epoch for a calendar date, timezone-free. Throws rather than returning NaN. */
export function toDayNumber(iso: string): number {
  if (!DATE_RE.test(iso)) throw new InvalidRateDateError(iso);
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  const ms = Date.UTC(y, m - 1, d);
  if (Number.isNaN(ms)) throw new InvalidRateDateError(iso);
  return Math.floor(ms / 86_400_000);
}

/** Inclusive length of a candidate's validity window in days; Infinity when open-ended. */
export function windowLengthDays(c: Pick<RateCandidate, 'effectiveFrom' | 'effectiveTo'>): number {
  if (c.effectiveTo === null) return Number.POSITIVE_INFINITY;
  return toDayNumber(c.effectiveTo) - toDayNumber(c.effectiveFrom) + 1;
}

export function withinWindow(c: Pick<RateCandidate, 'effectiveFrom' | 'effectiveTo'>, onDate: string): boolean {
  const d = toDayNumber(onDate);
  if (d < toDayNumber(c.effectiveFrom)) return false;
  return c.effectiveTo === null || d <= toDayNumber(c.effectiveTo);
}

/* ─────────────────────────────── lane ─────────────────────────────── */

/** 2 = both endpoints named, 1 = one, 0 = a pure wildcard. */
export function laneSpecificity(c: Pick<RateCandidate, 'originLocationId' | 'destinationLocationId'>): 0 | 1 | 2 {
  return ((c.originLocationId === null ? 0 : 1) + (c.destinationLocationId === null ? 0 : 1)) as 0 | 1 | 2;
}

/** A null endpoint on the LINE is a wildcard. A null endpoint on the SHIPMENT matches only a wildcard. */
export function matchesLane(c: RateCandidate, criteria: LaneCriteria): boolean {
  if (c.originLocationId !== null && c.originLocationId !== criteria.originLocationId) return false;
  if (c.destinationLocationId !== null && c.destinationLocationId !== criteria.destinationLocationId) return false;
  return true;
}

/* ─────────────────────────────── selection ─────────────────────────────── */

/**
 * The winner among candidates for ONE key, or null when none applies.
 * Throws AmbiguousRateError when the four rules cannot separate the front runners.
 */
export function selectRateLine(candidates: readonly RateCandidate[], criteria: LaneCriteria): RateCandidate | null {
  const eligible = candidates.filter((c) => matchesLane(c, criteria) && withinWindow(c, criteria.onDate));
  if (eligible.length === 0) return null;
  if (eligible.length === 1) return eligible[0]!;

  const scored = eligible.map((c) => ({
    c,
    specificity: laneSpecificity(c),
    width: windowLengthDays(c),
    from: toDayNumber(c.effectiveFrom),
  }));
  scored.sort((a, b) =>
    b.specificity - a.specificity          // rule 1 · exact lane beats wildcard
    || a.width - b.width                   // rule 2 · narrower validity beats wider
    || b.from - a.from,                    // rule 3 · the later agreement supersedes
  );
  const top = scored[0]!;
  const tied = scored.filter((s) => s.specificity === top.specificity && s.width === top.width && s.from === top.from);
  if (tied.length > 1) {
    // rule 4 · indistinguishable. Name every one of them; the operator picks.
    throw new AmbiguousRateError(top.c.key, tied.map((s) => ({ id: s.c.id, label: s.c.label })));
  }
  return top.c;
}

/**
 * The winner per key, over a mixed set of candidates. Deterministic: the returned Map iterates
 * in the order the keys were first seen in `candidates`, so a caller numbering lines gets a
 * stable order for a stable input.
 */
export function selectRateLines(candidates: readonly RateCandidate[], criteria: LaneCriteria): Map<string, RateCandidate> {
  const byKey = new Map<string, RateCandidate[]>();
  for (const c of candidates) {
    const list = byKey.get(c.key);
    if (list) list.push(c); else byKey.set(c.key, [c]);
  }
  const out = new Map<string, RateCandidate>();
  for (const [key, list] of byKey) {
    const winner = selectRateLine(list, criteria);
    if (winner) out.set(key, winner);
  }
  return out;
}

/* ─────────────────────────────── brackets ─────────────────────────────── */

/** The one slab covering `weightKg`. Half-open: [from, to). Throws when none or several match. */
export function matchBracket(line: RateCandidate, weightKg: number): WeightBracket {
  const hits = line.brackets.filter((b) => weightKg >= b.weightFromKg && (b.weightToKg === null || weightKg < b.weightToKg));
  if (hits.length === 0) throw new NoMatchingBracketError(line.label, weightKg);
  if (hits.length > 1) throw new AmbiguousBracketError(line.label, weightKg, hits.map((b) => ({ id: b.id, name: b.name })));
  return hits[0]!;
}

/* ─────────────────────────────── pricing ─────────────────────────────── */

export interface PricingContext {
  /** Server-resolved chargeable weight for the shipment, in kg. */
  readonly chargeableWeightKg: number;
  /** Amounts already priced on this shipment, by key: the base a percentage line applies to. */
  readonly baseAmountsByKey?: ReadonlyMap<string, number>;
}

const UNIT_FOR: Record<RateBasis, RateUnit> = {
  per_kg: 'KG', slab: 'KG', per_shipment: 'SHIPMENT', per_house_bill: 'DOC', percentage: 'OTHER',
};

/**
 * docs/01 §9 step 4 · amount = MAX(quantity x rate, minimum_charge), in integer paise.
 *
 * When the minimum wins, the priced line is emitted as ONE unit at the minimum rather than as
 * "n kg at a rate that does not multiply out": every downstream consumer (and
 * chargeLineService.validateChargeLines, which refuses a line whose amount is not quantity x
 * rate without a logged override) then sees an internally consistent line, and a printed invoice
 * shows a minimum charge the way a freight invoice actually shows one.
 */
export function priceRate(line: RateCandidate, ctx: PricingContext): PricedRate {
  const base = {
    key: line.key, rateLineId: line.id, label: line.label, basis: line.basis,
    percentOfKey: line.percentOfKey, bracketName: null as string | null,
  };

  if (line.basis === 'percentage') {
    const of = line.percentOfKey!;
    const baseAmount = ctx.baseAmountsByKey?.get(of);
    if (baseAmount === undefined) throw new PercentageBaseMissingError(line.key, of);
    const computed = Math.round((baseAmount * line.percentBp!) / 10_000);
    const minimum = line.minimumChargePaise ?? 0;
    const amount = Math.max(computed, minimum);
    return {
      ...base, quantity: 1, unit: UNIT_FOR.percentage, ratePaise: amount, amountPaise: amount,
      minimumApplied: amount !== computed,
      note: `${line.percentBp! / 100}% of ${of}${amount !== computed ? ', minimum applied' : ''}`,
    };
  }

  let ratePaise: number;
  let quantity: number;
  let minimum: number;
  let bracketName: string | null = null;

  if (line.basis === 'slab') {
    const b = matchBracket(line, ctx.chargeableWeightKg);
    ratePaise = b.ratePaise;
    quantity = ctx.chargeableWeightKg;
    minimum = b.minimumChargePaise ?? line.minimumChargePaise ?? 0;
    bracketName = b.name;
  } else if (line.basis === 'per_kg') {
    ratePaise = line.ratePaise!;
    quantity = ctx.chargeableWeightKg;
    minimum = line.minimumChargePaise ?? 0;
  } else {
    ratePaise = line.ratePaise!;
    quantity = 1;
    minimum = line.minimumChargePaise ?? 0;
  }

  const computed = Math.round(quantity * ratePaise);
  if (computed >= minimum) {
    return {
      ...base, bracketName, quantity, unit: UNIT_FOR[line.basis], ratePaise, amountPaise: computed,
      minimumApplied: false,
      note: bracketName ? `slab ${bracketName}` : '',
    };
  }
  return {
    ...base, bracketName, quantity: 1, unit: 'SHIPMENT', ratePaise: minimum, amountPaise: minimum,
    minimumApplied: true,
    note: `minimum charge (${quantity} ${UNIT_FOR[line.basis].toLowerCase()} would have been ${computed} paise)`,
  };
}

/**
 * Price every selected line. Absolute bases are priced first, then percentage lines against
 * their result, so a percentage never depends on the iteration order of the Map. A percentage of
 * a percentage is refused rather than resolved in some arbitrary pass order.
 */
export function priceAll(selected: ReadonlyMap<string, RateCandidate>, ctx: PricingContext): PricedRate[] {
  const absolute: RateCandidate[] = [];
  const percentages: RateCandidate[] = [];
  for (const line of selected.values()) (line.basis === 'percentage' ? percentages : absolute).push(line);

  const priced: PricedRate[] = [];
  const amounts = new Map<string, number>(ctx.baseAmountsByKey ?? []);
  for (const line of absolute) {
    const p = priceRate(line, { ...ctx, baseAmountsByKey: amounts });
    priced.push(p);
    amounts.set(p.key, (amounts.get(p.key) ?? 0) + p.amountPaise);
  }
  for (const line of percentages) {
    const of = line.percentOfKey!;
    const target = selected.get(of);
    if (target && target.basis === 'percentage') throw new ChainedPercentageError(line.key, of);
    const p = priceRate(line, { ...ctx, baseAmountsByKey: amounts });
    priced.push(p);
    amounts.set(p.key, (amounts.get(p.key) ?? 0) + p.amountPaise);
  }
  return priced;
}
