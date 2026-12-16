import { NextResponse } from 'next/server';

import { z } from 'zod';

import { enhanceRouteHandler } from '@kit/next/routes';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { Database } from '~/lib/database.types';

// Schema for updating a location-based charge template
const UpdateChargeTemplateSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  origin_location_code: z.string().nullable().optional(),
  pol_code: z.string().nullable().optional(),
  pod_code: z.string().nullable().optional(),
  destination_location_code: z.string().nullable().optional(),
  transport_mode: z.enum(['air', 'sea', 'road', 'rail', 'multimodal']).optional(),
  container_size_id: z.string().uuid().nullable().optional(),
  container_type_id: z.string().uuid().nullable().optional(),
  is_active: z.boolean().optional(),
});

interface RouteParams {
  params: Promise<{ id: string }>;
}

// GET handler to fetch a single charge template with its charges
export const GET = enhanceRouteHandler(
  async ({ request }) => {
    const client = getSupabaseServerClient<Database>();
    const url = new URL(request.url);
    const pathParts = url.pathname.split('/');
    const id = pathParts[pathParts.length - 1];
    const includeCharges = url.searchParams.get('include_charges') !== 'false';

    if (!id) {
      return NextResponse.json(
        { error: 'Template ID is required' },
        { status: 400 }
      );
    }

    let query;

    if (includeCharges) {
      query = client
        .from('charge_templates')
        .select(`
          *,
          charges:charge_template_charges(
            *,
            charge_code:charge_codes(id, charge_code, charge_name, segment),
            taxes:charge_template_charge_taxes(
              id,
              tax_type_id,
              override_rate
            )
          ),
          transport_modes:charge_template_transport_modes(transport_mode),
          container_types:charge_template_container_types(container_type_id),
          container_sizes:charge_template_container_sizes(container_size_id),
          container_type:container_types(id, container_type),
          container_size:container_sizes(id, size_code, description),
          origins:charge_template_origins(location_code),
          pols:charge_template_pols(port_code),
          pods:charge_template_pods(port_code),
          destinations:charge_template_destinations(location_code),
          origin_countries:charge_template_origin_countries(country_code),
          destination_countries:charge_template_destination_countries(country_code)
        `)
        .eq('id', id)
        .single();
    } else {
      query = client
        .from('charge_templates_with_usage')
        .select('*')
        .eq('id', id)
        .single();
    }

    const { data, error } = await query;

    if (error) {
      console.error('Error fetching charge template:', error);

      if (error.code === 'PGRST116') {
        return NextResponse.json(
          { error: 'Charge template not found' },
          { status: 404 }
        );
      }

      return NextResponse.json(
        { error: 'Failed to fetch charge template' },
        { status: 500 }
      );
    }

    // Sort charges by sort_order if included
    if (includeCharges && data && 'charges' in data && Array.isArray(data.charges)) {
      data.charges.sort((a: any, b: any) => a.sort_order - b.sort_order);
    }

    return NextResponse.json({ data });
  },
  {
    auth: true,
  }
);

// PATCH handler to update a charge template
export const PATCH = enhanceRouteHandler(
  async ({ body, user, request }) => {
    const client = getSupabaseServerClient<Database>();
    const url = new URL(request.url);
    const pathParts = url.pathname.split('/');
    const id = pathParts[pathParts.length - 1];

    if (!id) {
      return NextResponse.json(
        { error: 'Template ID is required' },
        { status: 400 }
      );
    }

    // First, get the template to check permissions
    const { data: template, error: fetchError } = await client
      .from('charge_templates')
      .select('lsp_account_id, origin_location_code, pol_code, pod_code, destination_location_code')
      .eq('id', id)
      .single();

    if (fetchError || !template) {
      return NextResponse.json(
        { error: 'Charge template not found' },
        { status: 404 }
      );
    }

    // Check if user has permission to manage rate cards for this account
    const { data: hasPermission } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: template.lsp_account_id,
      permission_name: 'rate_cards.manage' as Database['public']['Enums']['app_permissions'],
    });

    if (!hasPermission) {
      return NextResponse.json(
        { error: 'You do not have permission to update this charge template' },
        { status: 403 }
      );
    }

    // Validate at least one location will remain after update
    const locationFields = ['origin_location_code', 'pol_code', 'pod_code', 'destination_location_code'] as const;
    const hasLocationUpdate = locationFields.some(field => field in body);

    if (hasLocationUpdate) {
      const mergedLocations = {
        origin_location_code: body.origin_location_code ?? template.origin_location_code,
        pol_code: body.pol_code ?? template.pol_code,
        pod_code: body.pod_code ?? template.pod_code,
        destination_location_code: body.destination_location_code ?? template.destination_location_code,
      };

      const hasAtLeastOneLocation = Object.values(mergedLocations).some(v => v);
      if (!hasAtLeastOneLocation) {
        return NextResponse.json(
          { error: 'At least one location must be specified' },
          { status: 400 }
        );
      }
    }

    const { data, error } = await client
      .from('charge_templates')
      .update({
        ...body,
        updated_by: user.id,
      })
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('Error updating charge template:', error);

      if (error.code === '23505') {
        return NextResponse.json(
          { error: 'A template with this location combination already exists' },
          { status: 409 }
        );
      }

      return NextResponse.json(
        { error: 'Failed to update charge template' },
        { status: 500 }
      );
    }

    return NextResponse.json({ data });
  },
  {
    auth: true,
    schema: UpdateChargeTemplateSchema,
  }
);

// DELETE handler to delete a charge template
export const DELETE = enhanceRouteHandler(
  async ({ user, request }) => {
    const client = getSupabaseServerClient<Database>();
    const url = new URL(request.url);
    const pathParts = url.pathname.split('/');
    const id = pathParts[pathParts.length - 1];

    if (!id) {
      return NextResponse.json(
        { error: 'Template ID is required' },
        { status: 400 }
      );
    }

    // First, get the template to check permissions
    const { data: template, error: fetchError } = await client
      .from('charge_templates')
      .select('lsp_account_id')
      .eq('id', id)
      .single();

    if (fetchError || !template) {
      return NextResponse.json(
        { error: 'Charge template not found' },
        { status: 404 }
      );
    }

    // Check if user has permission to manage rate cards for this account
    const { data: hasPermission } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: template.lsp_account_id,
      permission_name: 'rate_cards.manage' as Database['public']['Enums']['app_permissions'],
    });

    if (!hasPermission) {
      return NextResponse.json(
        { error: 'You do not have permission to delete this charge template' },
        { status: 403 }
      );
    }

    // Check if template is in use (either currently linked or as original template)
    const { count } = await client
      .from('rate_card_charges')
      .select('*', { count: 'exact', head: true })
      .or(`charge_template_id.eq.${id},original_template_id.eq.${id}`);

    if (count && count > 0) {
      return NextResponse.json(
        { error: `Cannot delete template that is in use by ${count} charge(s). Please unlink all charges first.` },
        { status: 409 }
      );
    }

    // Delete the template (charges will cascade delete)
    const { error } = await client
      .from('charge_templates')
      .delete()
      .eq('id', id);

    if (error) {
      console.error('Error deleting charge template:', error);
      return NextResponse.json(
        { error: 'Failed to delete charge template' },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  },
  {
    auth: true,
  }
);
