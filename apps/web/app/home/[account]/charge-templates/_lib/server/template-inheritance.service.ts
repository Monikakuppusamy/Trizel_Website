import { filterValue } from '~/lib/postgrest-filter';
import { SupabaseClient } from '@supabase/supabase-js';
import { Database } from '~/lib/database.types';

export interface ParentTemplateResult {
  id: string;
  name: string;
  origin_location_code: string | null;
  pol_code: string | null;
  pod_code: string | null;
  destination_location_code: string | null;
  origin_country_code: string | null;
  destination_country_code: string | null;
  specificity_score: number;
  charge_count: number;
}

export interface ChargeComparison {
  charge_code_id: string | null;
  charge_code: string | null;
  charge_name: string | null;
  status: 'missing' | 'modified' | 'added' | 'unchanged';
  parent_amount: number | null;
  parent_currency: string | null;
  template_amount: number | null;
  template_currency: string | null;
  uom: string | null;
}

export interface DeviationRecord {
  template_id: string;
  parent_template_id: string;
  charge_code_id: string | null;
  deviation_type: 'EXCLUDED' | 'MODIFIED' | 'ADDED';
  parent_charge_snapshot: Record<string, unknown> | null;
}

export interface TemplateChargeData {
  charge_code_id: string | null;
  uom: string;
  currency: string;
  amount: number;
  description: string | null;
}

export interface TemplateData {
  id?: string;
  lspAccountId: string;
  name: string;
  origin_location_code: string | null;
  pol_code: string | null;
  pod_code: string | null;
  destination_location_code: string | null;
  origin_country_code: string | null;
  destination_country_code: string | null;
  transport_modes: string[];
  container_type_ids: string[];
  container_size_ids: string[];
  charges: TemplateChargeData[];
}

/**
 * Service for handling template inheritance and deviation tracking
 */
export class TemplateInheritanceService {
  constructor(private readonly client: SupabaseClient<Database>) {}

  /**
   * Resolve a location_code to its country_code by joining locations to countries.
   * Returns null if the location is not found.
   */
  private async resolveLocationCountryCode(locationCode: string): Promise<string | null> {
    const { data, error } = await this.client
      .from('locations')
      .select('country:countries!locations_country_id_fkey(country_code)')
      .eq('location_code', locationCode)
      .limit(1)
      .maybeSingle();

    if (error || !data) {
      return null;
    }

    const country = data.country as { country_code: string } | null;
    return country?.country_code ?? null;
  }

  /**
   * Find parent templates that are less specific but would match the same criteria.
   * For existing templates, uses the DB function. For new templates, queries directly.
   */
  async findParentTemplates(templateData: TemplateData): Promise<ParentTemplateResult[]> {
    const {
      lspAccountId,
      origin_location_code,
      pol_code,
      pod_code,
      destination_location_code,
      origin_country_code,
      destination_country_code,
      id,
    } = templateData;

    if (id) {
      // For existing templates, use the database function
      const { data, error } = await this.client.rpc('get_parent_templates', {
        p_template_id: id,
      });

      if (error) {
        console.error('Error finding parent templates:', error);
        return [];
      }

      // Fetch additional details for each parent template
      const parentIds = (data || []).map((row: any) => row.parent_template_id);
      if (parentIds.length === 0) return [];

      const { data: templates } = await this.client
        .from('charge_templates')
        .select(`
          id,
          name,
          origin_location_code,
          pol_code,
          pod_code,
          destination_location_code,
          origin_country_code,
          destination_country_code,
          charges:charge_template_charges(count)
        `)
        .in('id', parentIds);

      return (data || []).map((row: any) => {
        const template = templates?.find((t) => t.id === row.parent_template_id);
        return {
          id: row.parent_template_id,
          name: row.parent_template_name,
          origin_location_code: template?.origin_location_code || null,
          pol_code: template?.pol_code || null,
          pod_code: template?.pod_code || null,
          destination_location_code: template?.destination_location_code || null,
          origin_country_code: template?.origin_country_code || null,
          destination_country_code: template?.destination_country_code || null,
          specificity_score: row.specificity_score,
          charge_count: (template?.charges as { count: number }[] | null)?.[0]?.count || 0,
        };
      });
    }

    // For new templates (no ID yet), query directly to find potential parents.
    // Resolve the child's location codes to country codes so we can match
    // against parent templates that use country-level matching.
    const [originCountry, destinationCountry] = await Promise.all([
      origin_location_code
        ? this.resolveLocationCountryCode(origin_location_code)
        : Promise.resolve(null),
      destination_location_code
        ? this.resolveLocationCountryCode(destination_location_code)
        : Promise.resolve(null),
    ]);

    let query = this.client
      .from('charge_templates')
      .select(`
        id,
        name,
        origin_location_code,
        pol_code,
        pod_code,
        destination_location_code,
        origin_country_code,
        destination_country_code,
        is_active,
        charges:charge_template_charges(count)
      `)
      .eq('lsp_account_id', lspAccountId)
      .eq('is_active', true);

    // Parent templates must have wildcards (NULL) OR match the same value for each location,
    // OR have a country code that matches the child's resolved location country.
    if (origin_location_code) {
      // Parent can: have no origin (wildcard), match exact origin, or have a country code
      // matching the child's origin country (with no exact origin set).
      const originFilters = [
        'origin_location_code.is.null,origin_country_code.is.null',
        `origin_location_code.eq.${filterValue(origin_location_code)}`,
      ];
      if (originCountry) {
        originFilters.push(`origin_country_code.eq.${originCountry}`);
      }
      query = query.or(originFilters.join(','));
    } else if (origin_country_code) {
      // Child has only country code -- parent must be wildcard or match same country
      query = query.or(
        `origin_location_code.is.null,origin_country_code.is.null,origin_country_code.eq.${filterValue(origin_country_code)}`
      );
    }

    if (pol_code) {
      query = query.or(`pol_code.is.null,pol_code.eq.${filterValue(pol_code)}`);
    }
    if (pod_code) {
      query = query.or(`pod_code.is.null,pod_code.eq.${filterValue(pod_code)}`);
    }

    if (destination_location_code) {
      const destFilters = [
        'destination_location_code.is.null,destination_country_code.is.null',
        `destination_location_code.eq.${filterValue(destination_location_code)}`,
      ];
      if (destinationCountry) {
        destFilters.push(`destination_country_code.eq.${destinationCountry}`);
      }
      query = query.or(destFilters.join(','));
    } else if (destination_country_code) {
      query = query.or(
        `destination_location_code.is.null,destination_country_code.is.null,destination_country_code.eq.${filterValue(destination_country_code)}`
      );
    }

    const { data, error } = await query;

    if (error) {
      console.error('Error finding parent templates:', error);
      return [];
    }

    // Determine effective country codes for the child template.
    // If the child has an exact location, use the resolved country.
    // Otherwise, use the explicit country code from the template data.
    const childOriginCountry = originCountry ?? origin_country_code;
    const childDestinationCountry = destinationCountry ?? destination_country_code;

    // Calculate current template specificity
    const currentSpecificity = this.calculateSpecificity({
      origin_location_code,
      pol_code,
      pod_code,
      destination_location_code,
      origin_country_code,
      destination_country_code,
    });

    return (data || [])
      .filter((row) => {
        // Exclude templates that are not actually valid parents.
        // A parent with a country code must match the child's country for that dimension.
        if (row.origin_country_code && !row.origin_location_code) {
          if (row.origin_country_code !== childOriginCountry) {
            return false;
          }
        }
        if (row.destination_country_code && !row.destination_location_code) {
          if (row.destination_country_code !== childDestinationCountry) {
            return false;
          }
        }
        return true;
      })
      .map((row) => {
        const spec = this.calculateSpecificity({
          origin_location_code: row.origin_location_code,
          pol_code: row.pol_code,
          pod_code: row.pod_code,
          destination_location_code: row.destination_location_code,
          origin_country_code: row.origin_country_code,
          destination_country_code: row.destination_country_code,
        });
        return {
          id: row.id,
          name: row.name,
          origin_location_code: row.origin_location_code,
          pol_code: row.pol_code,
          pod_code: row.pod_code,
          destination_location_code: row.destination_location_code,
          origin_country_code: row.origin_country_code,
          destination_country_code: row.destination_country_code,
          specificity_score: spec,
          charge_count: (row.charges as { count: number }[] | null)?.[0]?.count || 0,
        };
      })
      .filter((t) => t.specificity_score < currentSpecificity && t.specificity_score > 0)
      .sort((a, b) => b.specificity_score - a.specificity_score)
      .slice(0, 10);
  }

  /**
   * Calculate specificity score for location dimensions.
   * Exact location = 1.0 per field, country-only = 0.5 per field, wildcard = 0.0.
   * POL and POD keep their existing scoring (1.0 for exact, 0.0 for wildcard).
   */
  private calculateSpecificity(locations: {
    origin_location_code: string | null;
    pol_code: string | null;
    pod_code: string | null;
    destination_location_code: string | null;
    origin_country_code?: string | null;
    destination_country_code?: string | null;
  }): number {
    let score = 0;

    // Origin: exact location = 1.0, country-only = 0.5
    if (locations.origin_location_code) {
      score += 1;
    } else if (locations.origin_country_code) {
      score += 0.5;
    }

    // POL: exact only (no country-level for POL)
    if (locations.pol_code) {
      score += 1;
    }

    // POD: exact only (no country-level for POD)
    if (locations.pod_code) {
      score += 1;
    }

    // Destination: exact location = 1.0, country-only = 0.5
    if (locations.destination_location_code) {
      score += 1;
    } else if (locations.destination_country_code) {
      score += 0.5;
    }

    return score;
  }

  /**
   * Compare template charges with a parent template
   */
  async compareWithParent(
    templateData: TemplateData,
    parentTemplateId: string
  ): Promise<ChargeComparison[]> {
    // Get parent template charges
    const { data: parentCharges, error } = await this.client
      .from('charge_template_charges')
      .select(`
        id,
        charge_code_id,
        uom,
        currency,
        amount,
        description,
        charge_code:charge_codes(id, charge_code, charge_name)
      `)
      .eq('template_id', parentTemplateId)
      .order('sort_order');

    if (error) {
      console.error('Error fetching parent charges:', error);
      return [];
    }

    const comparisons: ChargeComparison[] = [];

    // Create a map of template charges by charge_code_id for quick lookup
    const templateChargeMap = new Map<string, TemplateChargeData>();
    for (const charge of templateData.charges) {
      if (charge.charge_code_id) {
        templateChargeMap.set(charge.charge_code_id, charge);
      }
    }

    // Check each parent charge
    for (const parentCharge of parentCharges || []) {
      const chargeCodeId = parentCharge.charge_code_id;
      const chargeCodeData = parentCharge.charge_code as { charge_code?: number; charge_name?: string } | null;

      if (chargeCodeId) {
        const templateCharge = templateChargeMap.get(chargeCodeId);

        if (!templateCharge) {
          // Charge exists in parent but not in template = MISSING
          comparisons.push({
            charge_code_id: chargeCodeId,
            charge_code: chargeCodeData?.charge_code?.toString() || null,
            charge_name: chargeCodeData?.charge_name || null,
            status: 'missing',
            parent_amount: Number(parentCharge.amount),
            parent_currency: parentCharge.currency,
            template_amount: null,
            template_currency: null,
            uom: parentCharge.uom,
          });
        } else {
          // Charge exists in both - check if modified
          const isModified =
            templateCharge.amount !== Number(parentCharge.amount) ||
            templateCharge.currency !== parentCharge.currency;

          comparisons.push({
            charge_code_id: chargeCodeId,
            charge_code: chargeCodeData?.charge_code?.toString() || null,
            charge_name: chargeCodeData?.charge_name || null,
            status: isModified ? 'modified' : 'unchanged',
            parent_amount: Number(parentCharge.amount),
            parent_currency: parentCharge.currency,
            template_amount: templateCharge.amount,
            template_currency: templateCharge.currency,
            uom: parentCharge.uom,
          });

          // Remove from map so we can find "added" charges later
          templateChargeMap.delete(chargeCodeId);
        }
      }
    }

    // Remaining charges in templateChargeMap are ADDED (not in parent)
    for (const [chargeCodeId, charge] of templateChargeMap) {
      comparisons.push({
        charge_code_id: chargeCodeId,
        charge_code: null, // Would need to fetch charge code details
        charge_name: null,
        status: 'added',
        parent_amount: null,
        parent_currency: null,
        template_amount: charge.amount,
        template_currency: charge.currency,
        uom: charge.uom,
      });
    }

    return comparisons;
  }

  /**
   * Get missing charges from parent template
   */
  async getMissingCharges(
    templateData: TemplateData,
    parentTemplateId: string
  ): Promise<TemplateChargeData[]> {
    const comparisons = await this.compareWithParent(templateData, parentTemplateId);

    // Get parent charges for missing items
    const { data: parentCharges } = await this.client
      .from('charge_template_charges')
      .select('*')
      .eq('template_id', parentTemplateId);

    const missingChargeCodeIds = comparisons
      .filter(c => c.status === 'missing')
      .map(c => c.charge_code_id)
      .filter((id): id is string => id !== null);

    return (parentCharges || [])
      .filter(charge => missingChargeCodeIds.includes(charge.charge_code_id || ''))
      .map(charge => ({
        charge_code_id: charge.charge_code_id,
        uom: charge.uom,
        currency: charge.currency,
        amount: Number(charge.amount),
        description: charge.description,
      }));
  }

  /**
   * Save deviation records when user acknowledges differences
   */
  async saveDeviation(
    templateId: string,
    parentTemplateId: string,
    deviations: ChargeComparison[],
    reason: string,
    userId: string
  ): Promise<void> {
    const deviationRecords = deviations
      .filter(d => d.status !== 'unchanged')
      .map(deviation => ({
        template_id: templateId,
        parent_template_id: parentTemplateId,
        charge_code_id: deviation.charge_code_id,
        deviation_type: deviation.status === 'missing'
          ? 'EXCLUDED'
          : deviation.status === 'modified'
            ? 'MODIFIED'
            : 'ADDED',
        parent_charge_snapshot: deviation.parent_amount !== null ? {
          amount: deviation.parent_amount,
          currency: deviation.parent_currency,
          uom: deviation.uom,
        } : null,
        acknowledged_at: new Date().toISOString(),
        acknowledged_by: userId,
        acknowledgment_reason: reason,
      }));

    if (deviationRecords.length === 0) {
      return;
    }

    // Delete existing deviations for this template-parent pair
    await this.client
      .from('charge_template_deviations')
      .delete()
      .eq('template_id', templateId)
      .eq('parent_template_id', parentTemplateId);

    // Insert new deviations
    const { error } = await this.client
      .from('charge_template_deviations')
      .insert(deviationRecords);

    if (error) {
      console.error('Error saving deviations:', error);
      throw new Error('Failed to save deviation records');
    }
  }

  /**
   * Get deviations for a template
   */
  async getDeviations(templateId: string): Promise<{
    parentTemplateName: string;
    deviationCount: number;
    excludedCount: number;
    modifiedCount: number;
    addedCount: number;
  } | null> {
    const { data, error } = await this.client
      .from('charge_template_deviations')
      .select(`
        deviation_type,
        parent_template:charge_templates!parent_template_id(name)
      `)
      .eq('template_id', templateId);

    if (error || !data || data.length === 0) {
      return null;
    }

    const parentName = (data[0]?.parent_template as { name?: string } | null)?.name || 'Unknown';

    return {
      parentTemplateName: parentName,
      deviationCount: data.length,
      excludedCount: data.filter(d => d.deviation_type === 'EXCLUDED').length,
      modifiedCount: data.filter(d => d.deviation_type === 'MODIFIED').length,
      addedCount: data.filter(d => d.deviation_type === 'ADDED').length,
    };
  }
}

/**
 * Create a template inheritance service instance
 */
export function createTemplateInheritanceService(
  client: SupabaseClient<Database>
): TemplateInheritanceService {
  return new TemplateInheritanceService(client);
}
