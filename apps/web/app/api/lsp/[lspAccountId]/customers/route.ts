import { NextResponse } from 'next/server';
import { enhanceRouteHandler } from '@kit/next/routes';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { z } from 'zod';

const ParamsSchema = z.object({
  lspAccountId: z.string().uuid(),
});

/**
 * GET /api/lsp/[lspAccountId]/customers
 * Returns list of customers connected to an LSP account
 */
export const GET = enhanceRouteHandler(
  async function ({ params, user }) {
    const { lspAccountId } = ParamsSchema.parse(params);
    const client = getSupabaseServerClient();

    // Check if user has access to this LSP account
    const { data: membership } = await client
      .from('accounts_memberships')
      .select('account_role')
      .eq('account_id', lspAccountId)
      .eq('user_id', user.id)
      .single();

    if (!membership) {
      return NextResponse.json(
        { error: 'You do not have access to this account' },
        { status: 403 }
      );
    }

    // Get customers for this LSP
    const { data: customers, error } = await client
      .from('lsp_customers_view')
      .select(`
        customer_account_id,
        customer_name,
        account_slug,
        customer_status
      `)
      .eq('lsp_account_id', lspAccountId)
      .eq('customer_status', 'active')
      .order('customer_name');

    if (error) {
      console.error('Error fetching customers:', error);
      return NextResponse.json(
        { error: 'Failed to fetch customers' },
        { status: 500 }
      );
    }

    // Transform the response to match expected frontend format
    const transformedCustomers = customers?.map((customer: any) => ({
      id: customer.customer_account_id,
      name: customer.customer_name,
      slug: customer.account_slug || customer.customer_account_id, // Use account ID as fallback for personal accounts
      status: customer.customer_status
    })) || [];

    return NextResponse.json({ 
      customers: transformedCustomers
    });
  },
  {
    auth: true,
    params: ParamsSchema,
  }
);