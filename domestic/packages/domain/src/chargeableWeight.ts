/**
 * Chargeable weight computation (AT-CRIT-001 / OPS-04).
 *
 * Source: docs/01-requirement-baseline.md §5 "Service modes and chargeable weight"
 * (corroborated by docs/trizel_lsp_domestic_scope.md §3).
 *
 *   volumetric_weight = (L x W x H x pieces) / divisor      [most modes]
 *   RAIL is the documented exception: divide by 28,000, then multiply by 4
 *     (net divisor of 7,000, but implemented as the two documented steps
 *     rather than pre-collapsed, so the arithmetic matches the source doc).
 *   chargeable_weight = MAX(actual_weight, volumetric_weight)
 *
 * BOUNDARY - Q-06 (which weight is AUTHORITATIVE for billing) is NOT encoded
 * here. This module only computes candidate weights; it does not decide
 * which one a downstream billing process must use. It also does not decide
 * gross-actual-vs-declared precedence (that is a billing-input concern, not
 * a computation concern) - callers pass in whichever "actual weight" they
 * have already resolved.
 *
 * No rounding rule is specified in the source docs for chargeable/volumetric
 * weight, so none is applied here - values are returned as computed
 * (IEEE-754 double), full precision. If a rounding convention is later
 * ratified, apply it at the caller/display layer, not inside this pure
 * function, to keep this module a single source of arithmetic truth.
 */

/** The six transport modes as coded in the domain (01 §5 / LSP scope §3). */
export type TransportMode =
  | "AIR_A2A"
  | "AIR_D2D"
  | "ROAD_FTL"
  | "ROAD_PTL"
  | "RAIL"
  | "SEA";

/**
 * Volumetric divisor per transport mode, verbatim from docs/01-requirement-baseline.md §5.
 * RAIL is not a plain divisor - see `RAIL_MULTIPLIER` below and the doc note:
 * "divide by 28,000 then multiply by 4".
 * Never hardcode a divisor value in the calculation logic - always read it from this table.
 */
export const VOLUMETRIC_DIVISORS: Readonly<Record<TransportMode, number>> = Object.freeze({
  AIR_A2A: 6_000,
  AIR_D2D: 6_000,
  ROAD_FTL: 5_000,
  ROAD_PTL: 4_000,
  RAIL: 28_000,
  SEA: 1_000_000,
});

/** RAIL-only post-division multiplier, per doc: "divide by 28,000 then multiply by 4". */
export const RAIL_MULTIPLIER = 4;

/** One physical package's dimensions in centimetres. */
export interface PackageDimensions {
  readonly lengthCm: number;
  readonly widthCm: number;
  readonly heightCm: number;
  /** Number of identical pieces with these dimensions. Defaults to 1 if omitted by the caller. */
  readonly pieces?: number;
}

export interface ChargeableWeightInput {
  readonly mode: TransportMode;
  /** Actual (already-resolved) gross weight in kilograms. */
  readonly actualWeightKg: number;
  /** One or more packages; volumetric weight is summed across all of them. */
  readonly packages: readonly PackageDimensions[];
}

export interface ChargeableWeightResult {
  readonly mode: TransportMode;
  readonly divisor: number;
  readonly actualWeightKg: number;
  readonly volumetricWeightKg: number;
  readonly chargeableWeightKg: number;
}

export type ChargeableWeightErrorCode =
  | "INVALID_MODE"
  | "INVALID_ACTUAL_WEIGHT"
  | "NO_PACKAGES"
  | "INVALID_DIMENSION"
  | "INVALID_PIECES";

export class ChargeableWeightError extends Error {
  readonly code: ChargeableWeightErrorCode;

  constructor(code: ChargeableWeightErrorCode, message: string) {
    super(message);
    this.name = "ChargeableWeightError";
    this.code = code;
  }
}

function isFiniteNonNegative(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

function isFinitePositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

/**
 * Computes chargeable weight = MAX(actual weight, volumetric weight) for a shipment,
 * summing volumetric weight across all supplied packages.
 *
 * Pure function: no I/O, no defaults pulled from outside the input, throws
 * a typed `ChargeableWeightError` on invalid input rather than returning NaN
 * or silently coercing.
 */
export function computeChargeableWeight(
  input: ChargeableWeightInput,
): ChargeableWeightResult {
  const { mode, actualWeightKg, packages } = input;

  const divisor = VOLUMETRIC_DIVISORS[mode];
  if (divisor === undefined) {
    throw new ChargeableWeightError(
      "INVALID_MODE",
      `Unknown transport mode: ${String(mode)}. Must be one of ${Object.keys(VOLUMETRIC_DIVISORS).join(", ")}.`,
    );
  }

  if (!isFiniteNonNegative(actualWeightKg)) {
    throw new ChargeableWeightError(
      "INVALID_ACTUAL_WEIGHT",
      `actualWeightKg must be a finite number >= 0, got ${actualWeightKg}.`,
    );
  }

  if (packages.length === 0) {
    throw new ChargeableWeightError("NO_PACKAGES", "At least one package is required.");
  }

  let volumetricWeightKg = 0;

  for (let i = 0; i < packages.length; i++) {
    const pkg = packages[i];
    if (pkg === undefined) {
      throw new ChargeableWeightError("INVALID_DIMENSION", `Package at index ${i} is missing.`);
    }

    const { lengthCm, widthCm, heightCm } = pkg;
    const pieces = pkg.pieces ?? 1;

    if (!isFinitePositive(lengthCm) || !isFinitePositive(widthCm) || !isFinitePositive(heightCm)) {
      throw new ChargeableWeightError(
        "INVALID_DIMENSION",
        `Package at index ${i} must have finite, positive lengthCm/widthCm/heightCm.`,
      );
    }

    if (!Number.isInteger(pieces) || pieces < 1) {
      throw new ChargeableWeightError(
        "INVALID_PIECES",
        `Package at index ${i} pieces must be a positive integer, got ${pieces}.`,
      );
    }

    const volume = lengthCm * widthCm * heightCm * pieces;

    const packageVolumetricKg =
      mode === "RAIL"
        ? (volume / divisor) * RAIL_MULTIPLIER
        : volume / divisor;

    volumetricWeightKg += packageVolumetricKg;
  }

  const chargeableWeightKg = Math.max(actualWeightKg, volumetricWeightKg);

  return {
    mode,
    divisor,
    actualWeightKg,
    volumetricWeightKg,
    chargeableWeightKg,
  };
}
