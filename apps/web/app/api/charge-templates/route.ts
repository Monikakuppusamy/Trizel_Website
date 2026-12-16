import { NextResponse } from 'next/server';

import { z } from 'zod';

import { enhanceRouteHandler } from '@kit/next/routes';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { Database } from '~/lib/database.types';

// GET handler to fetch charge templates with nested charges
export const GET = enhanceRouteHandler(
  async ({ request }) => {
    const client = getSupabaseServerClient<Database>();
    const url = new URL(request.url);
    const accountId = url.searchParams.get('account_id');
    const transportMode = url.searchParams.get('transport_mode');
    const activeOnly = url.searchParams.get('active_only') === 'true';
    const includeCharges = url.searchParams.get('include_charges') !== 'false';

    if (!accountId) {
      return NextResponse.json(
        { error: 'Account ID is required' },
        { status: 400 }
      );
    }

    // Build query based on whether we want charges included
    let query;

    if (includeCharges) {
      query = client
        .from('charge_templates')
        .select(`
          *,
          charges:charge_template_charges(
            *,
            charge_code:charge_codes(id, charge_code, charge_name, segment)
          ),
          container_type:container_types(id, container_type),
          container_size:container_sizes(id, size_code, description),
          transport_modes:charge_template_transport_modes(transport_mode),
          container_types:charge_template_container_types(
            container_type_id,
            container_type:container_types(id, container_type)
          ),
          container_sizes:charge_template_container_sizes(
            container_size_id,
            container_size:container_sizes(id, size_code, description)
          )
        `)
        .eq('lsp_account_id', accountId)
        .order('name');
    } else {
      // Use the view for summary statistics - also fetch junction table data
      // First get the view data, then enrich with junction table data
      query = client
        .from('charge_templates_with_usage')
        .select(`
          *,
          transport_modes:charge_template_transport_modes(transport_mode),
          container_types:charge_template_container_types(
            container_type_id,
            container_type:container_types(id, container_type)
          ),
          container_sizes:charge_template_container_sizes(
            container_size_id,
            container_size:container_sizes(id, size_code, description)
          )
        `)
        .eq('lsp_account_id', accountId)
        .order('name');
    }

    if (transportMode) {
      query = query.eq('transport_mode', transportMode as 'air' | 'sea' | 'road' | 'rail' | 'multimodal');
    }

    if (activeOnly) {
      query = query.eq('is_active', true);
    }

    const { data, error } = await query;

    if (error) {
      console.error('Error fetching charge templates:', error);
      return NextResponse.json(
        { error: 'Failed to fetch charge templates' },
        { status: 500 }
      );
    }

    // Sort charges by sort_order if included
    if (includeCharges && data) {
      data.forEach((template: any) => {
        if (template.charges) {
          template.charges.sort((a: any, b: any) => a.sort_order - b.sort_order);
        }
      });
    }

    return NextResponse.json({ data });
  },
  {
    auth: true,
  }
);

// POST handler to create a charge template (keeping for backwards compatibility)
// Note: Prefer using the server action createChargeTemplateAction instead
export const POST = enhanceRouteHandler(
  async ({ body, user }) => {
    const client = getSupabaseServerClient<Database>();

    const accountId = body.account_id;
    if (!accountId) {
      return NextResponse.json(
        { error: 'Account ID is required' },
        { status: 400 }
      );
    }

    // Validate at least one location is provided
    const hasLocation = body.origin_location_code || body.pol_code || body.pod_code || body.destination_location_code;
    if (!hasLocation) {
      return NextResponse.json(
        { error: 'At least one location (Origin, POL, POD, or Destination) must be specified' },
        { status: 400 }
      );
    }

    // Check if user has permission
    const { data: hasPermission } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: accountId,
      permission_name: 'rate_cards.manage' as Database['public']['Enums']['app_permissions'],
    });

    if (!hasPermission) {
      return NextResponse.json(
        { error: 'You do not have permission to create charge templates' },
        { status: 403 }
      );
    }

    const { account_id, charges, ...templateData } = body;

    // Insert the template
    const { data: template, error: templateError } = await client
      .from('charge_templates')
      .insert({
        ...templateData,
        lsp_account_id: accountId,
        created_by: user.id,
        updated_by: user.id,
      })
      .select()
      .single();

    if (templateError) {
      console.error('Error creating charge template:', templateError);

      if (templateError.code === '23505') {
        return NextResponse.json(
          { error: 'A template with this location combination already exists' },
          { status: 409 }
        );
      }

      return NextResponse.json(
        { error: 'Failed to create charge template' },
        { status: 500 }
      );
    }

    // Insert charges if provided
    if (charges && Array.isArray(charges) && charges.length > 0) {
      const chargeInserts = charges.map((charge: any, index: number) => ({
        template_id: template.id,
        charge_code_id: charge.charge_code_id || null,
        uom: charge.uom,
        currency: charge.currency,
        amount: charge.amount,
        description: charge.description || null,
        sort_order: charge.sort_order ?? index,
      }));

      const { error: chargesError } = await client
        .from('charge_template_charges')
        .insert(chargeInserts);

      if (chargesError) {
        console.error('Error creating template charges:', chargesError);
        // Rollback template
        await client.from('charge_templates').delete().eq('id', template.id);
        return NextResponse.json(
          { error: 'Failed to create template charges' },
          { status: 500 }
        );
      }
    }

    // Fetch complete template
    const { data: completeTemplate } = await client
      .from('charge_templates')
      .select(`
        *,
        charges:charge_template_charges(*)
      `)
      .eq('id', template.id)
      .single();

    return NextResponse.json({ data: completeTemplate || template });
  },
  {
    auth: true,
    schema: z.object({
      account_id: z.string().uuid(),
      name: z.string().min(1).max(255),
      origin_location_code: z.string().nullable().optional(),
      pol_code: z.string().nullable().optional(),
      pod_code: z.string().nullable().optional(),
      destination_location_code: z.string().nullable().optional(),
      transport_mode: z.enum(['air', 'sea', 'road', 'rail', 'multimodal']),
      container_type_id: z.string().uuid().nullable().optional(),
      container_size_id: z.string().uuid().nullable().optional(),
      is_active: z.boolean().optional(),
      charges: z.array(z.object({
        charge_code_id: z.string().uuid().nullable().optional(),
        uom: z.string().min(1),
        currency: z.string().length(3),
        amount: z.number().min(0),
        description: z.string().nullable().optional(),
        sort_order: z.number().int().optional(),
      })).optional(),
    }),
  }
);
