'use server';

import { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

/**
 * Phase 2: Template Overlap & Uniqueness Validation
 *
 * Checks for charge conflicts across templates before save.
 * A charge is unique when: charge_code_id + currency + UOM + container scope + location scope
 * are all distinct. If two templates have overlapping location scope AND the same charge,
 * that's a conflict.
 */

export interface OverlapConflict {
  type: 'error' | 'warning';
  rule: 'duplicate_charge' | 'hierarchy_override' | 'wildcard_overlap';
  message: string;
  conflictingTemplateId: string;
  conflictingTemplateName: string;
  chargeCodeId: string;
  chargeCodeName: string;
  currency: string;
  uom: string;
}

export interface OverlapCheckResult {
  hasErrors: boolean;
  hasWarnings: boolean;
  conflicts: OverlapConflict[];
}

interface TemplateCharge {
  charge_code_id: string | null;
  currency: string;
  uom: string;
}

interface TemplateScope {
  templateId?: string; // Exclude self when editing
  lspAccountId: string;
  originCodes: string[];
  polCodes: string[];
  podCodes: string[];
  destinationCodes: string[];
  originCountryCodes: string[];
  destinationCountryCodes: string[];
  containerTypeIds: string[];
  containerSizeIds: string[];
  charges: TemplateCharge[];
}

/**
 * Check for overlapping charges across templates.
 */
export async function checkTemplateOverlap(scope: TemplateScope): Promise<OverlapCheckResult> {
  const client = getSupabaseServerClient();
  const conflicts: OverlapConflict[] = [];

  // Get all other active templates for this LSP
  let query = client
    .from('charge_templates')
    .select(`
      id, name,
      charges:charge_template_charges(charge_code_id, uom, currency),
      origins:charge_template_origins(location_code),
      pols:charge_template_pols(port_code),
      pods:charge_template_pods(port_code),
      destinations:charge_template_destinations(location_code),
      origin_countries:charge_template_origin_countries(country_code),
      destination_countries:charge_template_destination_countries(country_code),
      container_types:charge_template_container_types(container_type_id),
      container_sizes:charge_template_container_sizes(container_size_id)
    `)
    .eq('lsp_account_id', scope.lspAccountId)
    .eq('is_active', true);

  // Exclude self when editing
  if (scope.templateId) {
    query = query.neq('id', scope.templateId);
  }

  const { data: otherTemplates, error } = await query;

  if (error || !otherTemplates) {
    console.error('Error fetching templates for overlap check:', error);
    return { hasErrors: false, hasWarnings: false, conflicts: [] };
  }

  // For each charge in the new/edited template, check against other templates
  for (const charge of scope.charges) {
    if (!charge.charge_code_id) continue;

    for (const other of otherTemplates) {
      const otherCharges = (other as any).charges as TemplateCharge[] ?? [];

      // Check if the other template has the same charge (code + currency + uom)
      const matchingCharge = otherCharges.find(
        (oc) =>
          oc.charge_code_id === charge.charge_code_id &&
          oc.currency === charge.currency &&
          oc.uom === charge.uom,
      );

      if (!matchingCharge) continue;

      // Same charge exists — check if location scopes overlap
      const otherOrigins = ((other as any).origins ?? []).map((o: any) => o.location_code);
      const otherPols = ((other as any).pols ?? []).map((p: any) => p.port_code);
      const otherPods = ((other as any).pods ?? []).map((p: any) => p.port_code);
      const otherDests = ((other as any).destinations ?? []).map((d: any) => d.location_code);
      const otherOriginCountries = ((other as any).origin_countries ?? []).map((c: any) => c.country_code);
      const otherDestCountries = ((other as any).destination_countries ?? []).map((c: any) => c.country_code);
      const otherContainerTypes = ((other as any).container_types ?? []).map((ct: any) => ct.container_type_id);
      const otherContainerSizes = ((other as any).container_sizes ?? []).map((cs: any) => cs.container_size_id);

      const locationOverlap = checkLocationOverlap(
        {
          origins: scope.originCodes,
          pols: scope.polCodes,
          pods: scope.podCodes,
          destinations: scope.destinationCodes,
          originCountries: scope.originCountryCodes,
          destCountries: scope.destinationCountryCodes,
        },
        {
          origins: otherOrigins,
          pols: otherPols,
          pods: otherPods,
          destinations: otherDests,
          originCountries: otherOriginCountries,
          destCountries: otherDestCountries,
        },
      );

      if (!locationOverlap.overlaps) continue;

      // Check container scope overlap
      const containerOverlap = checkContainerOverlap(
        { typeIds: scope.containerTypeIds, sizeIds: scope.containerSizeIds },
        { typeIds: otherContainerTypes, sizeIds: otherContainerSizes },
      );

      if (!containerOverlap.overlaps) continue;

      // We have a conflict — determine severity
      const chargeCodeName = charge.charge_code_id; // Will be resolved in UI

      if (locationOverlap.type === 'exact') {
        // Rule 1: Same specificity = ERROR
        conflicts.push({
          type: 'error',
          rule: 'duplicate_charge',
          message: `Charge "${charge.currency} ${charge.uom}" already exists in template "${(other as any).name}" with overlapping location scope. Edit that template instead, or remove the charge from it first.`,
          conflictingTemplateId: (other as any).id,
          conflictingTemplateName: (other as any).name,
          chargeCodeId: charge.charge_code_id,
          chargeCodeName,
          currency: charge.currency,
          uom: charge.uom,
        });
      } else if (locationOverlap.type === 'hierarchy') {
        // Rule 2: Hierarchy override = WARNING
        conflicts.push({
          type: 'warning',
          rule: 'hierarchy_override',
          message: `This charge will override the same charge in parent template "${(other as any).name}" for the overlapping lanes.`,
          conflictingTemplateId: (other as any).id,
          conflictingTemplateName: (other as any).name,
          chargeCodeId: charge.charge_code_id,
          chargeCodeName,
          currency: charge.currency,
          uom: charge.uom,
        });
      }

      if (containerOverlap.type === 'wildcard') {
        // Rule 4: Wildcard overlap = WARNING
        conflicts.push({
          type: 'warning',
          rule: 'wildcard_overlap',
          message: `Container scope overlaps with template "${(other as any).name}" because one or both have wildcard (all) containers.`,
          conflictingTemplateId: (other as any).id,
          conflictingTemplateName: (other as any).name,
          chargeCodeId: charge.charge_code_id ?? '',
          chargeCodeName,
          currency: charge.currency,
          uom: charge.uom,
        });
      }
    }
  }

  // Deduplicate conflicts (same template + same charge = keep highest severity)
  const deduped = deduplicateConflicts(conflicts);

  return {
    hasErrors: deduped.some((c) => c.type === 'error'),
    hasWarnings: deduped.some((c) => c.type === 'warning'),
    conflicts: deduped,
  };
}

interface LocationScope {
  origins: string[];
  pols: string[];
  pods: string[];
  destinations: string[];
  originCountries: string[];
  destCountries: string[];
}

/**
 * Check if two location scopes overlap.
 * Empty array = wildcard (matches all) for that dimension.
 */
function checkLocationOverlap(
  a: LocationScope,
  b: LocationScope,
): { overlaps: boolean; type: 'exact' | 'hierarchy' | 'partial' } {
  // For each dimension, check if there's intersection
  // Empty = wildcard = overlaps with everything
  const originOverlap = dimensionOverlaps(a.origins, b.origins);
  const polOverlap = dimensionOverlaps(a.pols, b.pols);
  const podOverlap = dimensionOverlaps(a.pods, b.pods);
  const destOverlap = dimensionOverlaps(a.destinations, b.destinations);
  const originCountryOverlap = dimensionOverlaps(a.originCountries, b.originCountries);
  const destCountryOverlap = dimensionOverlaps(a.destCountries, b.destCountries);

  // All dimensions must overlap for templates to conflict
  const allOverlap =
    originOverlap.overlaps &&
    polOverlap.overlaps &&
    podOverlap.overlaps &&
    destOverlap.overlaps &&
    originCountryOverlap.overlaps &&
    destCountryOverlap.overlaps;

  if (!allOverlap) {
    return { overlaps: false, type: 'exact' };
  }

  // Determine type:
  // - exact: both have same non-empty values (or both empty) in all dimensions
  // - hierarchy: one is more specific (has values where other is empty/wildcard)
  // - partial: some dimensions have partial intersection
  const allExactOrBothEmpty =
    originOverlap.type === 'exact' &&
    polOverlap.type === 'exact' &&
    podOverlap.type === 'exact' &&
    destOverlap.type === 'exact' &&
    originCountryOverlap.type === 'exact' &&
    destCountryOverlap.type === 'exact';

  if (allExactOrBothEmpty) {
    return { overlaps: true, type: 'exact' };
  }

  // Check if one is strictly more specific than the other (hierarchy)
  const aMoreSpecific =
    (a.origins.length > 0 && b.origins.length === 0) ||
    (a.pols.length > 0 && b.pols.length === 0) ||
    (a.pods.length > 0 && b.pods.length === 0) ||
    (a.destinations.length > 0 && b.destinations.length === 0);

  const bMoreSpecific =
    (b.origins.length > 0 && a.origins.length === 0) ||
    (b.pols.length > 0 && a.pols.length === 0) ||
    (b.pods.length > 0 && a.pods.length === 0) ||
    (b.destinations.length > 0 && a.destinations.length === 0);

  if ((aMoreSpecific && !bMoreSpecific) || (bMoreSpecific && !aMoreSpecific)) {
    return { overlaps: true, type: 'hierarchy' };
  }

  return { overlaps: true, type: 'partial' };
}

/**
 * Check if two arrays overlap. Empty = wildcard.
 */
function dimensionOverlaps(
  a: string[],
  b: string[],
): { overlaps: boolean; type: 'exact' | 'wildcard' | 'partial' } {
  // Both empty = both wildcard = exact match (both match everything)
  if (a.length === 0 && b.length === 0) {
    return { overlaps: true, type: 'exact' };
  }

  // One empty = wildcard = overlaps with anything
  if (a.length === 0 || b.length === 0) {
    return { overlaps: true, type: 'wildcard' };
  }

  // Both have values — check intersection
  const intersection = a.filter((v) => b.includes(v));
  if (intersection.length === 0) {
    return { overlaps: false, type: 'exact' };
  }

  // Full overlap (same values) vs partial
  if (intersection.length === a.length && intersection.length === b.length) {
    return { overlaps: true, type: 'exact' };
  }

  return { overlaps: true, type: 'partial' };
}

interface ContainerScope {
  typeIds: string[];
  sizeIds: string[];
}

/**
 * Check if container scopes overlap. Empty = wildcard.
 */
function checkContainerOverlap(
  a: ContainerScope,
  b: ContainerScope,
): { overlaps: boolean; type: 'exact' | 'wildcard' | 'partial' } {
  const typeOverlap = dimensionOverlaps(a.typeIds, b.typeIds);
  const sizeOverlap = dimensionOverlaps(a.sizeIds, b.sizeIds);

  if (!typeOverlap.overlaps || !sizeOverlap.overlaps) {
    return { overlaps: false, type: 'exact' };
  }

  if (typeOverlap.type === 'wildcard' || sizeOverlap.type === 'wildcard') {
    return { overlaps: true, type: 'wildcard' };
  }

  if (typeOverlap.type === 'exact' && sizeOverlap.type === 'exact') {
    return { overlaps: true, type: 'exact' };
  }

  return { overlaps: true, type: 'partial' };
}

/**
 * Deduplicate conflicts — keep highest severity per template+charge combo.
 */
function deduplicateConflicts(conflicts: OverlapConflict[]): OverlapConflict[] {
  const seen = new Map<string, OverlapConflict>();

  for (const conflict of conflicts) {
    const key = `${conflict.conflictingTemplateId}:${conflict.chargeCodeId}:${conflict.currency}:${conflict.uom}`;
    const existing = seen.get(key);

    if (!existing || (conflict.type === 'error' && existing.type === 'warning')) {
      seen.set(key, conflict);
    }
  }

  return Array.from(seen.values());
}
