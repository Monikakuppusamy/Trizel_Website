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

  // Use admin client to get all limit definitions
  const adminClient = getSupabaseServerAdminClient();

  // Check for accountType filter (used when creating new pricing tiers)
  const { searchParams } = new URL(request.url);
  const accountType = searchParams.get('accountType');

  let query = adminClient
    .from('pricing_limit_definitions')
    .select('*')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  // Filter by account type if provided
  // account_types is an array like ['lsp'], ['shipper'], or ['lsp', 'shipper']
  if (accountType && (accountType === 'lsp' || accountType === 'shipper')) {
    query = query.contains('account_types', [accountType]);
  }

  const { data: limits, error } = await query;

  if (error) {
    console.error('Error fetching pricing limit definitions:', error);
    return NextResponse.json(
      { error: 'Failed to fetch pricing limit definitions' },
      { status: 500 }
    );
  }

  return NextResponse.json(limits);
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
    
    const { data, error } = await adminClient
      .from('pricing_limit_definitions')
      .insert([body])
      .select()
      .single();

    if (error) {
      console.error('Error creating pricing limit definition:', error);
      return NextResponse.json(
        { error: 'Failed to create pricing limit definition' },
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