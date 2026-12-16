import { NextResponse } from 'next/server';

import { enhanceRouteHandler } from '@kit/next/routes';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { Database } from '~/lib/database.types';

/**
 * GET /api/charge-templates/match
 *
 * Find the most specific matching charge template for a given lane pair.
 * Uses a scoring system where each matching location adds 1 point.
 * Returns the template with the highest score (most specific match).
 *
 * Query Parameters:
 * - account_id: LSP account ID (required)
 * - origin: Origin location code (optional)
 * - pol: Port of Loading code (optional)
 * - pod: Port of Discharge code (optional)
 * - destination: Destination location code (optional)
 * - transport_mode: Transport mode (optional)
 * - container_type_id: Container type UUID (optional)
 */
export const GET = enhanceRouteHandler(
  async ({ request }) => {
    const client = getSupabaseServerClient<Database>();
    const url = new URL(request.url);

    const accountId = url.searchParams.get('account_id');
    const origin = url.searchParams.get('origin') || null;
    const pol = url.searchParams.get('pol') || null;
    const pod = url.searchParams.get('pod') || null;
    const destination = url.searchParams.get('destination') || null;
    const transportMode = url.searchParams.get('transport_mode') as Database['public']['Enums']['transport_mode'] | null;
    const containerTypeId = url.searchParams.get('container_type_id') || null;

    if (!accountId) {
      return NextResponse.json(
        { error: 'Account ID is required' },
        { status: 400 }
      );
    }

    // At least one location parameter should be provided for matching
    if (!origin && !pol && !pod && !destination) {
      return NextResponse.json(
        { error: 'At least one location parameter is required for matching' },
        { status: 400 }
      );
    }

    try {
      // Call the database matching function
      const { data: matchResult, error: matchError } = await client
        .rpc('get_matching_charge_template', {
          p_lsp_account_id: accountId,
          p_origin: origin ?? undefined,
          p_pol: pol ?? undefined,
          p_pod: pod ?? undefined,
          p_destination: destination ?? undefined,
          p_transport_mode: transportMode ?? undefined,
          p_container_type_id: containerTypeId ?? undefined,
        });

      if (matchError) {
        console.error('Error matching template:', matchError);
        return NextResponse.json(
          { error: 'Failed to find matching template' },
          { status: 500 }
        );
      }

      // If no match found, return null
      if (!matchResult || matchResult.length === 0) {
        return NextResponse.json({
          data: null,
          message: 'No matching template found',
        });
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

      // Fetch the complete template with charges
      const { data: template, error: templateError } = await client
        .from('charge_templates')
        .select(`
          *,
          charges:charge_template_charges(
            *,
            charge_code:charge_codes(id, charge_code, charge_name, segment)
          ),
          container_type:container_types(id, container_type),
          container_size:container_sizes(id, size_code, description)
        `)
        .eq('id', match.template_id)
        .single();

      if (templateError) {
        console.error('Error fetching matched template:', templateError);
        return NextResponse.json(
          { error: 'Failed to fetch matched template details' },
          { status: 500 }
        );
      }

      // Sort charges by sort_order
      if (template?.charges) {
        template.charges.sort((a: any, b: any) => a.sort_order - b.sort_order);
      }

      return NextResponse.json({
        data: {
          template,
          matchDetails: {
            score: match.match_score,
            originMatch: match.origin_match,
            polMatch: match.pol_match,
            podMatch: match.pod_match,
            destinationMatch: match.destination_match,
            containerMatch: match.container_type_match,
          },
        },
      });
    } catch (error) {
      console.error('Template matching error:', error);
      return NextResponse.json(
        { error: 'An unexpected error occurred during template matching' },
        { status: 500 }
      );
    }
  },
  {
    auth: true,
  }
);
