/**
 * AT-FIN-007 (FIN-06) — GST determination.
 *
 * Source: docs/01-requirement-baseline.md §13.1
 *   IF origin_state == destination_state:   CGST + SGST   (each = rate ÷ 2)
 *   ELSE:                                   IGST          (= full rate)
 *
 * BOUNDARY — this module does not derive origin/destination state codes from
 * bookings, LRs, or any other record (that touches Q-04, LR grain / booking↔LR
 * cardinality). Callers must pass explicit, already-resolved state codes.
 * State codes are opaque strings compared for exact equality; this module does
 * not validate or normalize them (e.g. GSTIN 2-digit numeric vs ISO alpha
 * codes) — that is a caller concern.
 *
 * Rounding rule (documented, not invented at call sites):
 *   The rate is converted to integer basis points (1 bp = 0.01%) via
 *   Math.round(ratePct * 100) BEFORE any split, so all arithmetic below that
 *   point is integer arithmetic — no floating-point drift.
 *   For CGST/SGST, the total basis points are split with cgstBp = floor(totalBp / 2)
 *   and sgstBp = totalBp - cgstBp, so the two halves always sum back to the
 *   original totalBp exactly, even when totalBp is odd (the odd bp lands on
 *   SGST). Percent fields (…Pct) are derived from the exact bp fields purely
 *   for display/consumption convenience — treat the …Bp fields as the source
 *   of truth for any further exact arithmetic.
 */

export interface GstCgstSgst {
  readonly kind: 'CGST_SGST';
  readonly cgstBp: number;
  readonly sgstBp: number;
  readonly cgstPct: number;
  readonly sgstPct: number;
  readonly totalBp: number;
  readonly totalPct: number;
}

export interface GstIgst {
  readonly kind: 'IGST';
  readonly igstBp: number;
  readonly igstPct: number;
  readonly totalBp: number;
  readonly totalPct: number;
}

export type GstBreakdown = GstCgstSgst | GstIgst;

/**
 * Pure GST determination for a single charge line's tax rate.
 *
 * @param originStateCode      opaque state code of the origin (caller-resolved)
 * @param destinationStateCode opaque state code of the destination (caller-resolved)
 * @param ratePct              the GST slab rate as a percentage, e.g. 18 for 18%,
 *                              5 for 5%. Must be finite and >= 0.
 */
export function determineGst(
  originStateCode: string,
  destinationStateCode: string,
  ratePct: number
): GstBreakdown {
  if (originStateCode.length === 0) {
    throw new Error('determineGst: originStateCode must not be empty');
  }
  if (destinationStateCode.length === 0) {
    throw new Error('determineGst: destinationStateCode must not be empty');
  }
  if (!Number.isFinite(ratePct) || ratePct < 0) {
    throw new Error(`determineGst: ratePct must be a finite number >= 0, got ${ratePct}`);
  }

  const totalBp = Math.round(ratePct * 100);

  if (originStateCode === destinationStateCode) {
    const cgstBp = Math.floor(totalBp / 2);
    const sgstBp = totalBp - cgstBp;
    return {
      kind: 'CGST_SGST',
      cgstBp,
      sgstBp,
      cgstPct: cgstBp / 100,
      sgstPct: sgstBp / 100,
      totalBp,
      totalPct: totalBp / 100,
    };
  }

  return {
    kind: 'IGST',
    igstBp: totalBp,
    igstPct: totalBp / 100,
    totalBp,
    totalPct: totalBp / 100,
  };
}
