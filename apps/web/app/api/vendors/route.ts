import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { enhanceRouteHandler } from '@kit/next/routes';

// Schema for query parameters
const VendorsQuerySchema = z.object({
  account_id: z.string().uuid(),
  status: z.enum(['active', 'inactive', 'pending', 'suspended']).optional(),
});

export const GET = enhanceRouteHandler(
  async ({ request }: { request: NextRequest }) => {
    const client = getSupabaseServerClient();
    
    // Parse query parameters
    const searchParams = request.nextUrl.searchParams;
    const params = {
      account_id: searchParams.get('account_id'),
      status: searchParams.get('status'),
    };

    // Validate parameters
    const validation = VendorsQuerySchema.safeParse(params);
    if (!validation.success) {
      return NextResponse.json(
        { error: 'Invalid parameters', details: validation.error.errors },
        { status: 400 }
      );
    }

    // Check user has access to the account
    const { data: membership } = await client
      .from('accounts_memberships')
      .select('account_id')
      .eq('account_id', validation.data.account_id)
      .single();

    if (!membership) {
      return NextResponse.json(
        { error: 'Access denied' },
        { status: 403 }
      );
    }

    // Fetch vendors
    let query = client
      .from('vendor_relationships')
      .select(`
        vendor_account_id,
        vendor_name,
        vendor_code,
        vendor_status,
        vendor:accounts!vendor_account_id(
          id,
          name,
          account_type
        )
      `)
      .eq('shipper_account_id', validation.data.account_id);

    if (validation.data.status) {
      query = query.eq('vendor_status', validation.data.status);
    }

    const { data, error } = await query;

    if (error) {
      console.error('Error fetching vendors:', error);
      return NextResponse.json(
        { error: 'Failed to fetch vendors' },
        { status: 500 }
      );
    }

    // Transform data for the frontend
    const vendors = data?.map(item => ({
      id: item.vendor_account_id,
      name: item.vendor_name,
      code: item.vendor_code,
      status: item.vendor_status,
    })) || [];

    return NextResponse.json(vendors);
  },
  {
    auth: true,
  }
);