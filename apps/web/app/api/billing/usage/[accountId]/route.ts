import { NextResponse } from 'next/server';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { requireUser } from '@kit/supabase/require-user';

interface RouteParams {
  params: Promise<{
    accountId: string;
  }>;
}

export async function GET(
  request: Request,
  { params }: RouteParams
) {
  const client = getSupabaseServerClient();
  
  // Check authentication
  const auth = await requireUser(client);
  if (auth.error) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401 }
    );
  }
  
  const user = auth.data;
  const { accountId } = await params;

  // Check if user has access to this account
  const { data: hasAccess } = await client
    .from('accounts_memberships')
    .select('account_id')
    .eq('account_id', accountId)
    .eq('user_id', user.id)
    .single();

  const { data: isOwner } = await client
    .from('accounts')
    .select('id')
    .eq('id', accountId)
    .eq('primary_owner_user_id', user.id)
    .single();

  if (!hasAccess && !isOwner) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 403 }
    );
  }

  // Get usage summary using the database function
  const { data: usage, error } = await client.rpc('get_usage_summary', {
    p_account_id: accountId
  });

  if (error) {
    console.error('Failed to fetch usage:', error);
    return NextResponse.json(
      { error: 'Failed to fetch usage data' },
      { status: 500 }
    );
  }

  return NextResponse.json(usage || []);
}