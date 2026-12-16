import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { enhanceRouteHandler } from '@kit/next/routes';

// Schema for query parameters
const CoverageTimelineSchema = z.object({
  shipper_account_id: z.string().uuid(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  pol_code: z.string().optional().nullable(),
  pod_code: z.string().optional().nullable(),
  origin_code: z.string().optional().nullable(),
  delivery_code: z.string().optional().nullable(),
});

export const GET = enhanceRouteHandler(
  async ({ request }: { request: NextRequest }) => {
    const client = getSupabaseServerClient();
    
    // Parse query parameters
    const searchParams = request.nextUrl.searchParams;
    const params = {
      shipper_account_id: searchParams.get('shipper_account_id'),
      start_date: searchParams.get('start_date'),
      end_date: searchParams.get('end_date'),
      pol_code: searchParams.get('pol_code'),
      pod_code: searchParams.get('pod_code'),
      origin_code: searchParams.get('origin_code'),
      delivery_code: searchParams.get('delivery_code'),
    };

    // Validate parameters
    const validation = CoverageTimelineSchema.safeParse(params);
    if (!validation.success) {
      return NextResponse.json(
        { error: 'Invalid parameters', details: validation.error.errors },
        { status: 400 }
      );
    }

    // Check user has access to the shipper account
    const { data: membership } = await client
      .from('accounts_memberships')
      .select('account_id')
      .eq('account_id', validation.data.shipper_account_id)
      .single();

    if (!membership) {
      return NextResponse.json(
        { error: 'Access denied' },
        { status: 403 }
      );
    }

    // Call the database function
    const { data, error } = await client.rpc('get_lane_coverage_timeline' as any, {
      p_shipper_account_id: validation.data.shipper_account_id,
      p_origin_code: validation.data.origin_code || null,
      p_pol_code: validation.data.pol_code || null,
      p_pod_code: validation.data.pod_code || null,
      p_delivery_code: validation.data.delivery_code || null,
      p_start_date: validation.data.start_date,
      p_end_date: validation.data.end_date,
    });

    if (error) {
      console.error('Error fetching coverage timeline:', error);
      return NextResponse.json(
        { error: 'Failed to fetch coverage timeline' },
        { status: 500 }
      );
    }

    return NextResponse.json(data || []);
  },
  {
    auth: true,
  }
);