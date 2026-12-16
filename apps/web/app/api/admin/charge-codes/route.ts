import { NextResponse } from 'next/server';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

/**
 * @name GET
 * @description Fetches all active charge codes.
 */
export async function GET() {
  const client = getSupabaseServerClient();

  // Check authentication
  const { data: { user }, error: authError } = await client.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data, error } = await client
    .from('charge_codes')
    .select('id, charge_code, description')
    .eq('is_active', true)
    .order('charge_code');

  if (error) {
    console.error('Error fetching charge codes:', error);
    return NextResponse.json({ error: 'Failed to fetch charge codes' }, { status: 500 });
  }

  return NextResponse.json(data);
}