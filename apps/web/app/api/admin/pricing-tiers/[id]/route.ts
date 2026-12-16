import { NextResponse } from 'next/server';
import { enhanceRouteHandler } from '@kit/next/routes';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { isSuperAdmin } from '@kit/admin';
import { z } from 'zod';

const UpdatePricingTierSchema = z.object({
  display_name: z.string().optional(),
  tier_name: z.string().optional(),
  monthly_price: z.number().optional(),
  annual_price: z.number().optional(),
  sort_order: z.number().optional(),
  is_active: z.boolean().optional(),
  is_popular: z.boolean().optional(),
  features: z.record(z.union([z.boolean(), z.number()])).optional(),
});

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
    const id = pathParts[pathParts.length - 1];

    const adminClient = getSupabaseServerAdminClient();
    
    const { data, error } = await adminClient
      .from('pricing_tiers')
      .update(body)
      .eq('id', id!)
      .select()
      .single();

    if (error) {
      console.error('Error updating pricing tier:', error);
      return NextResponse.json({ error: 'Failed to update pricing tier' }, { status: 500 });
    }

    return NextResponse.json(data);
  },
  {
    schema: UpdatePricingTierSchema,
    auth: true,
  }
);

export const DELETE = enhanceRouteHandler(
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
    const id = pathParts[pathParts.length - 1];

    const adminClient = getSupabaseServerAdminClient();

    const { error } = await adminClient
      .from('pricing_tiers')
      .delete()
      .eq('id', id!);

    if (error) {
      console.error('Error deleting pricing tier:', error);
      return NextResponse.json({ error: 'Failed to delete pricing tier' }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  },
  {
    auth: true,
  }
);