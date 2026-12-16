import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { enhanceRouteHandler } from '@kit/next/routes';

/**
 * GET /api/rate-card-templates/[templateId]/customers
 * Get all customers using a specific rate card template
 */
export const GET = enhanceRouteHandler(
  async function ({ params, user }) {
    const templateId = params.templateId;
    
    if (!templateId) {
      return NextResponse.json(
        { error: 'Template ID is required' },
        { status: 400 }
      );
    }
    
    const client = getSupabaseServerClient();
    
    try {
      // First verify the template exists and user has access
      const { data: template } = await (client as any)
        .from('rate_card_templates')
        .select('id, lsp_account_id, template_name')
        .eq('id', templateId)
        .single() as { data: { id: string; lsp_account_id: string; template_name: string } | null };
      
      if (!template) {
        return NextResponse.json(
          { error: 'Template not found' },
          { status: 404 }
        );
      }
      
      // Verify user has access to the LSP account
      const { data: membership } = await client
        .from('accounts_memberships')
        .select('account_role')
        .eq('account_id', template.lsp_account_id)
        .eq('user_id', user.id)
        .single();
      
      if (!membership) {
        return NextResponse.json(
          { error: 'Access denied' },
          { status: 403 }
        );
      }
      
      // Get all customers using this template
      const { data: assignments, error } = await client
        .from('rate_cards')
        .select(`
          id,
          rate_card_id,
          rate_card_name,
          approval_status,
          account_id,
          account:accounts!rate_cards_account_id_fkey(
            id,
            name,
            slug,
            picture_url
          ),
          assignment:rate_card_customer_assignments!inner(
            assigned_at,
            is_active
          )
        `)
        .eq('template_id', templateId)
        .eq('is_template_based', true)
        .eq('assignment.is_active', true)
        .order('account.name');
      
      if (error) {
        console.error('Error fetching template customers:', error);
        throw error;
      }
      
      // Transform the data
      const customers = assignments?.map(item => ({
        customerId: item.account_id,
        customerName: item.account?.name || 'Unknown',
        customerSlug: item.account?.slug || '',
        rateCardId: item.id,
        rateCardCode: item.rate_card_id,
        currentStatus: item.approval_status,
        assignedAt: item.assignment?.[0]?.assigned_at
      })) || [];
      
      return NextResponse.json({
        success: true,
        templateId,
        templateName: template.template_name,
        customers,
        total: customers.length
      });
      
    } catch (error) {
      console.error('Failed to fetch template customers:', error);
      return NextResponse.json(
        { error: 'Failed to fetch customers' },
        { status: 500 }
      );
    }
  },
  {
    auth: true,
  }
);