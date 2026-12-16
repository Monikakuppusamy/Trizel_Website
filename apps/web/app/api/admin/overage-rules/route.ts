import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { isSuperAdmin } from '@kit/admin';

export async function GET() {
  const client = getSupabaseServerClient();
  
  // Check if user is super admin
  const isAdmin = await isSuperAdmin(client);
  if (!isAdmin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  // Use admin client to bypass RLS since this is an admin endpoint
  const adminClient = getSupabaseServerAdminClient();
  
  try {
    const { data, error } = await adminClient
      .from('metered_pricing_rules')
      .select('*')
      .order('resource_type', { ascending: true })
      .order('from_quantity', { ascending: true });

    if (error) {
      console.error('Error fetching overage rules:', error);
      return NextResponse.json({ error: 'Failed to fetch overage rules' }, { status: 500 });
    }

    console.log('Fetched overage rules from DB:', data);
    return NextResponse.json(data || []);
  } catch (error) {
    console.error('Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const client = getSupabaseServerClient();
  
  // Check if user is super admin
  const isAdmin = await isSuperAdmin(client);
  if (!isAdmin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  // Use admin client to bypass RLS since this is an admin endpoint
  const adminClient = getSupabaseServerAdminClient();

  try {
    const body = await request.json();
    
    const { data, error } = await adminClient
      .from('metered_pricing_rules')
      .insert([body])
      .select()
      .single();

    if (error) {
      console.error('Error creating overage rule:', error);
      return NextResponse.json({ error: 'Failed to create overage rule' }, { status: 500 });
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error('Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}