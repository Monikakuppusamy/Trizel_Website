// shipment-utils.ts
// Pure utility functions — safe for both server and client components.
// NO server-only imports allowed in this file.

import { AT_RISK_THRESHOLD_DAYS } from './shipment-constants';

// ----------------------------------------------------------------
// Buffer days utilities
// ----------------------------------------------------------------

/**
 * Compute buffer days: target_delivery_date minus ETA — the slack between
 * when the shipment is due and when it's actually expected to arrive.
 * Positive = ETA lands ahead of the target (buffer remaining).
 * Negative = ETA lands after the target (already eating into the buffer).
 * This is the mirror image of computeEtaGapDays (buffer_days === -gapDays).
 */
export function computeBufferDays(
  targetDate: string | null,
  eta: string | null,
): number | null {
  const gapDays = computeEtaGapDays(eta, targetDate);
  // `|| 0` normalizes -0 (from -gapDays when gapDays is 0) back to 0.
  return gapDays === null ? null : -gapDays || 0;
}

// ----------------------------------------------------------------
// At Risk column: ETA-vs-target gap, traffic-light tier, sort score
// ----------------------------------------------------------------

export type AtRiskTier = 'delayed' | 'at_risk' | 'on_time';

/**
 * Day-count gap between ETA and target delivery date (onsite date).
 * Positive = ETA lands after the target (late), negative = ahead of it.
 * Returns null when either date is missing.
 */
export function computeEtaGapDays(
  eta: string | null,
  targetDeliveryDate: string | null,
): number | null {
  if (!eta || !targetDeliveryDate) return null;
  // Append T00:00:00 so date-only strings (e.g. "2026-03-05") parse as local
  // midnight rather than UTC midnight, avoiding off-by-one day drift.
  const etaMs = new Date(`${eta}T00:00:00`).getTime();
  const targetMs = new Date(`${targetDeliveryDate}T00:00:00`).getTime();
  return Math.round((etaMs - targetMs) / (1000 * 60 * 60 * 24));
}

/**
 * Live At Risk tier for a shipment — computed directly from ETA vs target
 * delivery date, not from the stored is_at_risk/risk_reason columns (the old
 * risk-engine.ts BR-05/BR-06 calculation that used to write those is
 * commented out; see computeRiskState in risk-engine.ts).
 *
 * Using bufferDays = target_delivery_date - ETA (computeBufferDays):
 *   bufferDays < 0                     -> delayed (red)   ETA is after target
 *   0 <= bufferDays < thresholdDays     -> at_risk (amber) ETA is close to target
 *   bufferDays >= thresholdDays         -> on_time (green) comfortable buffer
 *
 * Delivered/completed shipments are always on_time (matches the old engine's
 * exemption). Returns null when eta or targetDeliveryDate is missing and the
 * shipment isn't delivered/completed — insufficient data to classify.
 */
export function computeAtRiskTier(
  eta: string | null,
  targetDeliveryDate: string | null,
  status: string,
  thresholdDays: number = AT_RISK_THRESHOLD_DAYS,
): AtRiskTier | null {
  if (status === 'delivered' || status === 'completed') return 'on_time';

  const bufferDays = computeBufferDays(targetDeliveryDate, eta);
  if (bufferDays === null) return null;
  if (bufferDays < 0) return 'delayed';
  if (bufferDays < thresholdDays) return 'at_risk';
  return 'on_time';
}

const AT_RISK_TIER_RANK: Record<AtRiskTier, number> = {
  delayed: 2,
  at_risk: 1,
  on_time: 0,
};

/**
 * Sortable "most at risk" score for the At Risk column sort toggle.
 * Tier dominates (delayed > at risk > on time) so sorting by this score
 * groups delayed -> at risk -> on time (or reversed); the target-vs-ETA
 * buffer is only a tiebreaker within a tier (smaller/more negative buffer
 * sorts first — closer to or further past the target). Shipments with no
 * computable tier (missing ETA/target) rank alongside on_time.
 */
export function getAtRiskSortScore(
  eta: string | null,
  targetDeliveryDate: string | null,
  status: string,
  thresholdDays: number = AT_RISK_THRESHOLD_DAYS,
): number {
  const tier = computeAtRiskTier(eta, targetDeliveryDate, status, thresholdDays);
  const bufferDays = computeBufferDays(targetDeliveryDate, eta);
  const tierRank = tier ? AT_RISK_TIER_RANK[tier] : 0;
  return tierRank * 100_000 - (bufferDays ?? 0);
}

// ----------------------------------------------------------------
// Hierarchy entity types and constants
// ----------------------------------------------------------------

/** Entity types in the R1 shipping hierarchy: MBL -> HBL -> Container -> PO */
export type HierarchyEntityType = 'mbl' | 'hbl' | 'container' | 'po';

/**
 * Badge color mapping for hierarchy entities.
 * Maps to Tailwind color classes used by UI components.
 */
export const HIERARCHY_BADGE_COLORS = {
  mbl: 'purple',
  hbl: 'blue',
  container: 'gray',
  po: 'green',
} as const;

/** Human-readable labels for hierarchy entities. */
export const HIERARCHY_ENTITY_LABELS = {
  mbl: 'MBL',
  hbl: 'HBL',
  container: 'Container',
  po: 'PO',
} as const;

// ----------------------------------------------------------------
// MBL status display helpers
// ----------------------------------------------------------------

/**
 * Map an MBL status string to a display label and badge variant.
 * Variants correspond to the shadcn Badge component variants.
 */
export function getMblStatusDisplay(status: string): {
  label: string;
  variant: 'default' | 'secondary' | 'destructive' | 'outline';
} {
  switch (status) {
    case 'pending':
      return { label: 'Pending', variant: 'outline' };
    case 'departed':
      return { label: 'Departed', variant: 'default' };
    case 'in_transit':
      return { label: 'In Transit', variant: 'default' };
    case 'arrived':
      return { label: 'Arrived', variant: 'secondary' };
    case 'closed':
      return { label: 'Closed', variant: 'secondary' };
    default:
      return { label: status, variant: 'outline' };
  }
}

// ----------------------------------------------------------------
// Date formatting
// ----------------------------------------------------------------

const vesselDateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/**
 * Format a date string for vessel milestone display.
 * Returns formatted date (e.g. "15 Mar 2026") or "--" if null.
 */
export function formatVesselMilestone(date: string | null): string {
  if (!date) return '--';
  const parsed = new Date(date);
  if (isNaN(parsed.getTime())) return '--';
  return vesselDateFormatter.format(parsed);
}

const lastUpdatedFormatter = new Intl.DateTimeFormat('en-AU', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/**
 * Format `shipments.last_modified` for display. Unlike the milestone dates this
 * is a timestamp, not a date — the time matters for "when did this last change".
 * Returns "--" for null/unparseable so callers can render it unconditionally.
 */
export function formatLastUpdated(timestamp: string | null): string {
  if (!timestamp) return '--';
  const parsed = new Date(timestamp);
  if (isNaN(parsed.getTime())) return '--';
  return lastUpdatedFormatter.format(parsed);
}
