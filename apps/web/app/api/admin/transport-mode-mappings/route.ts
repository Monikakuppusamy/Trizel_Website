import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { enhanceRouteHandler } from '@kit/next/routes';
import { isSuperAdmin } from '@kit/admin';

// Schema for creating a mapping
const CreateMappingSchema = z.object({
  transport_mode_id: z.string().uuid(),
  container_type: z.string().min(1),
  container_sizes: z.array(z.string().uuid()).optional().default([]),
  requires_size_selection: z.boolean(),
  display_order: z.number().int().optional().default(0),
});

// Schema for updating a mapping
const UpdateMappingSchema = z.object({
  container_type: z.string().min(1),
  container_sizes: z.array(z.string().uuid()).optional(),
  requires_size_selection: z.boolean(),
  display_order: z.number().int().optional(),
});

/**
 * @name GET
 * @description Fetches all transport mode container mappings with related data
 */
export const GET = enhanceRouteHandler(
  async () => {
    const client = getSupabaseServerClient();
    
    // Check if user is super admin
    const isAdmin = await isSuperAdmin(client);
    if (!isAdmin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const adminClient = getSupabaseServerAdminClient();

    // Fetch all mappings
    const { data: mappings, error: mappingsError } = await adminClient
      .from('transport_mode_container_mappings')
      .select('*');

    if (mappingsError) {
      console.error('Error fetching mappings:', mappingsError);
      return NextResponse.json({ error: 'Failed to fetch mappings' }, { status: 500 });
    }

    // Fetch all transport modes
    const { data: transportModes, error: modesError } = await adminClient
      .from('transport_modes')
      .select('*');

    if (modesError) {
      console.error('Error fetching transport modes:', modesError);
      return NextResponse.json({ error: 'Failed to fetch transport modes' }, { status: 500 });
    }

    console.log('Transport modes data:', transportModes);
    
    // Create a map of transport modes for easy lookup
    const transportModeMap = (transportModes || []).reduce((acc, mode) => {
      if (mode && mode.id) {
        acc[mode.id] = {
          id: mode.id,
          mode: mode.transport_mode,
          display_name: mode.transport_mode // Use transport_mode as display_name
        };
      }
      return acc;
    }, {} as Record<string, any>);

    // Enhance mappings with transport mode data and sort
    const enhancedMappings = (mappings?.map(mapping => ({
      ...mapping,
      transport_mode: transportModeMap[mapping.transport_mode_id]
    })) || []).sort((a, b) => {
      // First sort by transport mode
      if (a.transport_mode_id !== b.transport_mode_id) {
        return a.transport_mode_id.localeCompare(b.transport_mode_id);
      }
      // Then by display order
      return (a.display_order || 0) - (b.display_order || 0);
    });

    // Transform transport modes to expected format
    const sortedTransportModes = transportModes?.map(mode => ({
      id: mode.id,
      mode: mode.transport_mode,
      display_name: mode.transport_mode.charAt(0).toUpperCase() + mode.transport_mode.slice(1)
    })).sort((a, b) => {
      const modeA = a.mode || '';
      const modeB = b.mode || '';
      return modeA.localeCompare(modeB);
    }) || [];

    // Fetch all container sizes for the multi-select
    const { data: containerSizes, error: sizesError } = await adminClient
      .from('container_sizes')
      .select('*')
      .eq('is_active', true);

    if (sizesError) {
      console.error('Error fetching container sizes:', sizesError);
      return NextResponse.json({ error: 'Failed to fetch container sizes' }, { status: 500 });
    }

    // Sort container sizes by display order
    const sortedContainerSizes = containerSizes?.sort((a, b) => ((a as any).display_order || 0) - ((b as any).display_order || 0)) || [];

    return NextResponse.json({
      mappings: enhancedMappings,
      transportModes: sortedTransportModes,
      containerSizes: sortedContainerSizes,
    });
  },
  {
    auth: true,
  }
);

/**
 * @name POST
 * @description Creates a new transport mode container mapping
 */
export const POST = enhanceRouteHandler(
  async ({ body }: { body: z.infer<typeof CreateMappingSchema> }) => {
    const client = getSupabaseServerClient();
    
    // Check if user is super admin
    const isAdmin = await isSuperAdmin(client);
    if (!isAdmin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const adminClient = getSupabaseServerAdminClient();

    const { data, error } = await adminClient
      .from('transport_mode_container_mappings')
      .insert(body)
      .select()
      .single();

    if (error) {
      console.error('Error creating mapping:', error);
      if (error.code === '23505') {
        return NextResponse.json({ error: 'This mapping already exists' }, { status: 409 });
      }
      return NextResponse.json({ error: 'Failed to create mapping' }, { status: 500 });
    }

    return NextResponse.json(data);
  },
  {
    auth: true,
    schema: CreateMappingSchema,
  }
);

/**
 * @name PUT
 * @description Updates an existing transport mode container mapping
 */
export const PUT = enhanceRouteHandler(
  async ({ request }: { request: NextRequest }) => {
    const client = getSupabaseServerClient();
    
    // Check if user is super admin
    const isAdmin = await isSuperAdmin(client);
    if (!isAdmin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const adminClient = getSupabaseServerAdminClient();
    const body = await request.json();
    const mappingId = request.nextUrl.searchParams.get('id');

    if (!mappingId) {
      return NextResponse.json({ error: 'Missing mapping ID' }, { status: 400 });
    }

    // Validate the body
    const validation = UpdateMappingSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const { data, error } = await adminClient
      .from('transport_mode_container_mappings')
      .update(validation.data)
      .eq('id', mappingId)
      .select()
      .single();

    if (error) {
      console.error('Error updating mapping:', error);
      return NextResponse.json({ error: 'Failed to update mapping' }, { status: 500 });
    }

    return NextResponse.json(data);
  },
  {
    auth: true,
  }
);

/**
 * @name DELETE
 * @description Deletes a transport mode container mapping
 */
export const DELETE = enhanceRouteHandler(
  async ({ request }: { request: NextRequest }) => {
    const client = getSupabaseServerClient();
    
    // Check if user is super admin
    const isAdmin = await isSuperAdmin(client);
    if (!isAdmin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const adminClient = getSupabaseServerAdminClient();
    const mappingId = request.nextUrl.searchParams.get('id');

    if (!mappingId) {
      return NextResponse.json({ error: 'Missing mapping ID' }, { status: 400 });
    }

    const { error } = await adminClient
      .from('transport_mode_container_mappings')
      .delete()
      .eq('id', mappingId);

    if (error) {
      console.error('Error deleting mapping:', error);
      return NextResponse.json({ error: 'Failed to delete mapping' }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  },
  {
    auth: true,
  }
);