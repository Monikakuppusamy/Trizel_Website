/**
 * Shared UOM display & normalization utilities.
 *
 * All write paths (CSV upload, edit form, charge templates) now store
 * canonical short codes from the units_of_measurement table (CNTR, PCT,
 * SHPT, etc.). This module provides helpers for display formatting and
 * transport-mode-based filtering of UOM options.
 */

// Maps old long-form UOM values (written by the CSV parser before this
// fix) to canonical short codes. Needed so that editing a rate card
// uploaded with the old code still shows the correct value in the
// dropdown. New uploads already write short codes directly.
const LEGACY_UOM_MAP: Record<string, string> = {
  'per container': 'CNTR',
  'per shipment': 'SHPT',
  'per cbm': 'CBM',
  'per kg': 'KG',
  'per ton': 'MT',
  'per document': 'DOC',
  'per hour': 'HOUR',
  'per day': 'DAY',
  'per week': 'WEEK',
  'per unit': 'UNIT',
  'per teu': 'TEU',
  'per feu': 'FEU',
  percentage: 'PCT',
  fixed: 'LS',
};

/**
 * Normalize a UOM value to its canonical uppercase short code.
 *
 * - Known legacy long-form → mapped short code (e.g. 'per container' → 'CNTR')
 * - Already a short code → uppercased (e.g. 'cntr' → 'CNTR')
 * - null/undefined/empty → fallback (default '—')
 */
export function toUomCode(
  uom: string | null | undefined,
  fallback = '—',
): string {
  if (!uom || uom.trim() === '') return fallback;
  const normalized = uom.trim().toLowerCase();
  return LEGACY_UOM_MAP[normalized] ?? uom.trim().toUpperCase();
}

/**
 * Display formatter for UOM values on the rate card detail page.
 * Alias for toUomCode with '—' fallback.
 */
export function formatUomCode(
  uom: string | null | undefined,
): string {
  return toUomCode(uom, '—');
}

/**
 * UOM types relevant per transport mode, used to filter the dynamic
 * units_of_measurement options in the rate card edit/creation form.
 *
 * Common types (SHIPMENT, PIECE, TIME, PERCENTAGE) are included for
 * every mode. Mode-specific types (CONTAINER, VOLUME, WEIGHT) are
 * added based on the transport mode and, for sea, the container type.
 */
export function getRelevantUomTypes(
  transportMode: string | null | undefined,
  containerType: string | null | undefined,
): string[] {
  const common = ['SHIPMENT', 'PIECE', 'TIME', 'PERCENTAGE'];

  if (!transportMode) {
    // No transport mode selected — show everything
    return ['CONTAINER', 'VOLUME', 'WEIGHT', ...common];
  }

  switch (transportMode.toLowerCase()) {
    case 'air':
      return ['WEIGHT', ...common];

    case 'sea':
      if (containerType?.toUpperCase() === 'LCL') {
        return ['VOLUME', 'WEIGHT', ...common];
      }
      // FCL (default for sea)
      return ['CONTAINER', ...common];

    case 'road':
      return ['WEIGHT', 'VOLUME', ...common];

    case 'rail':
      return ['CONTAINER', 'WEIGHT', 'VOLUME', ...common];

    case 'multimodal':
      return ['CONTAINER', 'VOLUME', 'WEIGHT', ...common];

    default:
      return ['CONTAINER', 'VOLUME', 'WEIGHT', ...common];
  }
}
