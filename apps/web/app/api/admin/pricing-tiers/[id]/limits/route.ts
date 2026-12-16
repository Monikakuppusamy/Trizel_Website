import { NextResponse } from 'next/server';
import { enhanceRouteHandler } from '@kit/next/routes';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { isSuperAdmin } from '@kit/admin';
import { z } from 'zod';

const UpdateLimitsSchema = z.object({
  limits: z.array(z.object({
    limit_key: z.string(),
    limit_value: z.number(),
  })),
});

// GET /api/admin/pricing-tiers/[id]/limits
export const GET = enhanceRouteHandler(
  async ({ request }) => {
    const client = getSupabaseServerClient();
    
    // Check if user is super admin
    const isAdmin = await isSuperAdmin(client);
    if (!isAdmin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }
    
    // Extract id from the URL
    const url = new URL(request.url);
    const pathParts = url.pathname.split('/');
    const id = pathParts[pathParts.length - 2]; // -2 because last part is 'limits'
    
    const adminClient = getSupabaseServerAdminClient();
    
    // Get all limits for this pricing tier
    const { data, error } = await adminClient
      .rpc('get_pricing_tier_limits', {
        p_pricing_tier_id: id!
      });
    
    if (error) {
      console.error('Error fetching tier limits:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    
    return NextResponse.json(data || []);
  },
  {
    auth: true,
  }
);

// PUT /api/admin/pricing-tiers/[id]/limits
export const PUT = enhanceRouteHandler(
  async ({ body, request }) => {
    const client = getSupabaseServerClient();
    
    // Check if user is super admin
    const isAdmin = await isSuperAdmin(client);
    if (!isAdmin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }
    
    // Extract id from the URL
    const url = new URL(request.url);
    const pathParts = url.pathname.split('/');
    const id = pathParts[pathParts.length - 2]; // -2 because last part is 'limits'
    
    const adminClient = getSupabaseServerAdminClient();
    
    // Update multiple limits in a transaction
    const updates = body.limits || [];
    
    // Start a transaction
    const promises = updates.map((limit: any) => 
      adminClient
        .from('pricing_tier_dynamic_limits')
        .upsert({
          pricing_tier_id: id!,
          limit_key: limit.limit_key,
          limit_value: limit.limit_value,
          updated_at: new Date().toISOString(),
        } as any, {
          onConflict: 'pricing_tier_id,limit_key'
        })
    );
    
    const results = await Promise.all(promises);
    const errors = results.filter(r => r.error);
    
    if (errors.length > 0) {
      console.error('Errors updating tier limits:', errors);
      return NextResponse.json(
        { error: 'Failed to update some limits' },
        { status: 500 }
      );
    }
    
    // Return updated limits
    const { data } = await adminClient
      .rpc('get_pricing_tier_limits', {
        p_pricing_tier_id: id!
      });
    
    return NextResponse.json(data || []);
  },
  {
    schema: UpdateLimitsSchema,
    auth: true,
  }
);