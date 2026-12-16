import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const accountType = searchParams.get('type') || 'shipper';

  const client = getSupabaseServerClient();

  try {
    // First get the pricing tiers
    const { data: tiers, error: tiersError } = await client
      .from('pricing_tiers')
      .select('*')
      .eq('account_type', accountType)
      .eq('is_active', true)
      .order('sort_order', { ascending: true });

    if (tiersError) {
      console.error('Error fetching pricing tiers:', tiersError);
      return NextResponse.json({ error: 'Failed to fetch pricing tiers' }, { status: 500 });
    }

    // Then get the dynamic limits for each tier
    const tiersWithLimits = await Promise.all(
      (tiers || []).map(async (tier) => {
        const { data: limits } = await client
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
  } catch (error) {
    console.error('Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}