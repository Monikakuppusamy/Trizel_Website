import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ accountId: string }> }
) {
  try {
    const { accountId } = await params;
    const client = getSupabaseServerClient();

    // Get customers for this LSP account
    const { data, error } = await client
      .from('customer_relationships')
      .select(`
        id,
        customer_code,
        customer_account_id,
        customer_accounts:customer_account_id (
          id,
          name,
          email
        )
      `)
      .eq('lsp_account_id', accountId)
      .order('customer_code');

    if (error) {
      console.error('Error fetching customers:', error);
      return NextResponse.json(
        { error: 'Failed to fetch customers' },
        { status: 500 }
      );
    }

    // Format the response
    const customers = data?.map((rel: any) => ({
      id: rel.customer_account_id,
      customer_code: rel.customer_code,
      name: rel.customer_accounts?.name || 'Unknown Customer',
      email: rel.customer_accounts?.email
    })) || [];

    return NextResponse.json(customers);
  } catch (error) {
    console.error('Error in customers API:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}