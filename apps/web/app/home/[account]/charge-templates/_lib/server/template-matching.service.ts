import { SupabaseClient } from '@supabase/supabase-js';
import { Database } from '~/lib/database.types';

export interface TemplateMatchParams {
  lspAccountId: string;
  origin?: string | null;
  pol?: string | null;
  pod?: string | null;
  destination?: string | null;
  transportMode?: Database['public']['Enums']['transport_mode'] | null;
  containerTypeId?: string | null;
  containerSizeId?: string | null;
}

export interface TemplateMatchResult {
  templateId: string;
  templateName: string;
  matchScore: number;
  originMatch: boolean;
  polMatch: boolean;
  podMatch: boolean;
  destinationMatch: boolean;
  containerMatch: boolean;
}

export interface TemplateWithCharges {
  id: string;
  name: string;
  origin_location_code: string | null;
  pol_code: string | null;
  pod_code: string | null;
  destination_location_code: string | null;
  transport_mode: Database['public']['Enums']['transport_mode'];
  container_type_id: string | null;
  container_size_id: string | null;
  is_active: boolean;
  charges: Array<{
    id: string;
    charge_code_id: string | null;
    uom: string;
    currency: string;
    amount: number;
    description: string | null;
    sort_order: number;
    charge_code?: {
      id: string;
      charge_code: number;
      charge_name: string;
      segment: string;
    } | null;
  }>;
}

/**
 * Service for finding matching charge templates based on location combination
 */
export class TemplateMatchingService {
  constructor(private readonly client: SupabaseClient<Database>) {}

  /**
   * Find the most specific matching template for the given parameters
   */
  async findMatchingTemplate(
    params: TemplateMatchParams
  ): Promise<{ template: TemplateWithCharges; matchDetails: TemplateMatchResult } | null> {
    const { lspAccountId, origin, pol, pod, destination, transportMode, containerTypeId, containerSizeId } = params;

    // At least one location must be provided
    if (!origin && !pol && !pod && !destination) {
      return null;
    }

    // Call the database matching function
    const { data: matchResult, error: matchError } = await this.client
      .rpc('get_matching_charge_template', {
        p_lsp_account_id: lspAccountId,
        p_origin: origin ?? undefined,
        p_pol: pol ?? undefined,
        p_pod: pod ?? undefined,
        p_destination: destination ?? undefined,
        p_transport_mode: transportMode ?? undefined,
        p_container_type_id: containerTypeId ?? undefined,
        p_container_size_id: containerSizeId ?? undefined,
      });

    if (matchError) {
      console.error('Error matching template:', matchError);
      throw new Error('Failed to find matching template');
    }

    // No match found
    if (!matchResult || matchResult.length === 0) {
      return null;
    }

    const match = matchResult[0] as {
      template_id: string;
      template_name: string;
      match_score: number;
      origin_match: boolean;
      pol_match: boolean;
      pod_match: boolean;
      destination_match: boolean;
      container_type_match: boolean;
      container_size_match: boolean;
      transport_mode_match: boolean;
    };

    if (!match) {
      return null;
    }

    // Fetch the complete template with charges
    const { data: template, error: templateError } = await this.client
      .from('charge_templates')
      .select(`
        *,
        charges:charge_template_charges(
          *,
          charge_code:charge_codes(id, charge_code, charge_name, segment)
        )
      `)
      .eq('id', match.template_id)
      .single();

    if (templateError || !template) {
      console.error('Error fetching matched template:', templateError);
      throw new Error('Failed to fetch matched template details');
    }

    // Sort charges by sort_order
    const sortedCharges = [...(template.charges || [])].sort(
      (a, b) => a.sort_order - b.sort_order
    );

    return {
      template: {
        ...template,
        charges: sortedCharges,
      } as TemplateWithCharges,
      matchDetails: {
        templateId: match.template_id,
        templateName: match.template_name,
        matchScore: match.match_score,
        originMatch: match.origin_match,
        polMatch: match.pol_match,
        podMatch: match.pod_match,
        destinationMatch: match.destination_match,
        containerMatch: match.container_type_match,
      },
    };
  }

  /**
   * Find matching templates for multiple lane pairs (batch operation)
   * Useful for CSV upload processing
   */
  async findMatchingTemplatesForLanePairs(
    lspAccountId: string,
    lanePairs: Array<{
      id: string;
      origin?: string | null;
      pol?: string | null;
      pod?: string | null;
      destination?: string | null;
      transportMode?: Database['public']['Enums']['transport_mode'] | null;
      containerTypeId?: string | null;
    }>
  ): Promise<Map<string, { template: TemplateWithCharges; matchDetails: TemplateMatchResult } | null>> {
    const results = new Map<string, { template: TemplateWithCharges; matchDetails: TemplateMatchResult } | null>();

    // Process in parallel but with some batching to avoid overwhelming the database
    const BATCH_SIZE = 10;

    for (let i = 0; i < lanePairs.length; i += BATCH_SIZE) {
      const batch = lanePairs.slice(i, i + BATCH_SIZE);

      const batchResults = await Promise.all(
        batch.map(async (lanePair) => {
          try {
            const result = await this.findMatchingTemplate({
              lspAccountId,
              origin: lanePair.origin,
              pol: lanePair.pol,
              pod: lanePair.pod,
              destination: lanePair.destination,
              transportMode: lanePair.transportMode,
              containerTypeId: lanePair.containerTypeId,
            });
            return { id: lanePair.id, result };
          } catch (error) {
            console.error(`Error matching template for lane pair ${lanePair.id}:`, error);
            return { id: lanePair.id, result: null };
          }
        })
      );

      batchResults.forEach(({ id, result }) => {
        results.set(id, result);
      });
    }

    return results;
  }
}

/**
 * Create a template matching service instance
 */
export function createTemplateMatchingService(
  client: SupabaseClient<Database>
): TemplateMatchingService {
  return new TemplateMatchingService(client);
}
