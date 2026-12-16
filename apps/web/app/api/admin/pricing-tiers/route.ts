import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { isSuperAdmin } from '@kit/admin';

export async function GET(request: NextRequest) {
  const client = getSupabaseServerClient();
  
  // Check if user is super admin
  const isAdmin = await isSuperAdmin(client);
  if (!isAdmin) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 403 }
    );
  }

  // Get account type from query params
  const searchParams = request.nextUrl.searchParams;
  const accountType = searchParams.get('type') || searchParams.get('accountType');

  if (!accountType || !['lsp', 'shipper'].includes(accountType)) {
    return NextResponse.json(
      { error: 'Invalid account type' },
      { status: 400 }
    );
  }

  // Use admin client to bypass RLS and see all tiers (including inactive ones)
  const adminClient = getSupabaseServerAdminClient();
  
  // Fetch pricing tiers for the account type
  const { data: tiers, error } = await adminClient
    .from('pricing_tiers')
    .select('*')
    .eq('account_type', accountType)
    .order('sort_order', { ascending: true });

  if (error) {
    console.error('Error fetching pricing tiers:', error);
    return NextResponse.json(
      { error: 'Failed to fetch pricing tiers' },
      { status: 500 }
    );
  }

  // Fetch dynamic limits for each tier
  const tiersWithLimits = await Promise.all(
    (tiers || []).map(async (tier) => {
      const { data: limits } = await adminClient
        .rpc('get_pricing_tier_limits', {
          p_pricing_tier_id: tier.id
        });

      // Convert limits array to object for easier access
      const limitsMap = (limits || []).reduce((acc: any, limit: any) => {
        acc[limit.limit_key] = limit.limit_value;
        return acc;
      }, {});

      return {
        ...tier,
        // Map the dynamic limits to the expected properties
        included_users: limitsMap.users || 0,
        included_monthly_invoices: limitsMap.invoices || 0,
        included_customer_accounts: limitsMap.customer_accounts || 0,
        included_lane_pairs: limitsMap.lane_pairs || 0,
        included_lsp_connections: limitsMap.lsp_connections || 0,
        included_storage_gb: limitsMap.storage || 0,
        // Keep the original limits map for reference
        dynamic_limits: limitsMap
      };
    })
  );

  return NextResponse.json(tiersWithLimits);
}

export async function POST(request: NextRequest) {
  const client = getSupabaseServerClient();
  
  // Check if user is super admin
  const isAdmin = await isSuperAdmin(client);
  if (!isAdmin) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const adminClient = getSupabaseServerAdminClient();
    
    // Generate a unique tier_name if not provided
    if (!body.tier_name && body.display_name && body.account_type) {
      const prefix = body.account_type === 'lsp' ? 'lsp_' : 'shipper_';
      body.tier_name = prefix + body.display_name.toLowerCase().replace(/\s+/g, '_');
    }
    
    const { data, error } = await adminClient
      .from('pricing_tiers')
      .insert([body])
      .select()
      .single();

    if (error) {
      console.error('Error creating pricing tier:', error);
      return NextResponse.json(
        { error: 'Failed to create pricing tier' },
        { status: 500 }
      );
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error('Error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}