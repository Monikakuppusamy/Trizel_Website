import 'server-only';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getLogger } from '@kit/shared/logger';

export type CustomerDetails = {
  id: string;
  lsp_account_id: string;
  customer_account_id: string;
  customer_name: string;
  customer_code: string;
  customer_status: string;
  customer_category: string | null;
  customer_tier: string | null;
  primary_contact_name: string | null;
  primary_contact_email: string | null;
  primary_contact_phone: string | null;
  customer_data: any;
  created_at: string;
  updated_at: string;
  source_type: 'customer_relationship' | 'vendor_relationship';
  // Account details
  account: {
    id: string;
    name: string;
    email: string | null;
    picture_url: string | null;
    slug: string | null;
  };
  // Metrics
  active_rate_cards_count: number;
  total_invoices: number;
};

export async function getCustomerDetails(
  lspAccountId: string,
  customerId: string
): Promise<CustomerDetails | null> {
  const logger = await getLogger();
  const client = getSupabaseServerClient();
  
  const ctx = {
    name: 'customers.get-details',
    lspAccountId,
    customerId,
  };

  logger.info(ctx, 'Fetching customer details');

  try {
    // First check if this is a direct customer relationship
    const { data: customerRelationship, error: crError } = await client
      .from('customer_relationships')
      .select(`
        *,
        account:customer_account_id (
          id,
          name,
          email,
          picture_url,
          slug
        )
      `)
      .eq('id', customerId)
      .eq('lsp_account_id', lspAccountId)
      .single();

    if (customerRelationship && !crError) {
      // Get metrics for customer relationship
      const [rateCardsResult, invoicesResult] = await Promise.all([
        // Count rate cards
        client
          .from('rate_cards')
          .select('id', { count: 'exact', head: true })
          .eq('vendor_account_id', lspAccountId)
          .eq('account_id', customerRelationship.customer_account_id)
          .eq('approval_status', 'approved'),
        
        // Count invoices (placeholder - adjust based on your invoice structure)
        client
          .from('invoices')
          .select('id', { count: 'exact', head: true })
          .eq('vendor_id', lspAccountId)
          .eq('account_id', customerRelationship.customer_account_id),
      ]);

      return {
        ...customerRelationship,
        source_type: 'customer_relationship',
        active_rate_cards_count: rateCardsResult.count || 0,
        total_invoices: invoicesResult.count || 0,
      } as any;
    }

    // Check if this is a vendor relationship mapped to customer view
    const { data: vendorRelationship, error: vrError } = await client
      .from('vendor_relationships')
      .select(`
        id,
        vendor_account_id,
        shipper_account_id,
        vendor_code,
        vendor_status,
        vendor_category,
        vendor_tier,
        primary_contact_name,
        primary_contact_email,
        primary_contact_phone,
        notes,
        created_at,
        updated_at,
        vendor_data,
        account:shipper_account_id (
          id,
          name,
          email,
          picture_url,
          slug
        )
      `)
      .eq('id', customerId)
      .single() as { data: any; error: any };

    if (vendorRelationship && !vrError) {
      // Verify this vendor relationship belongs to the LSP
      // This requires checking if the vendor's personal account owner is a member of the LSP
      const { data: vendorAccount } = await client
        .from('accounts')
        .select('primary_owner_user_id')
        .eq('id', vendorRelationship.vendor_account_id)
        .single();

      if (vendorAccount) {
        const { data: membership } = await client
          .from('accounts_memberships')
          .select('account_id')
          .eq('user_id', vendorAccount.primary_owner_user_id)
          .eq('account_id', lspAccountId)
          .single();

        if (!membership) {
          logger.warn(ctx, 'Vendor relationship does not belong to this LSP');
          return null;
        }
      }

      // Get metrics
      const [rateCardsResult, invoicesResult] = await Promise.all([
        client
          .from('rate_cards')
          .select('id', { count: 'exact', head: true })
          .eq('vendor_account_id', vendorRelationship.vendor_account_id)
          .eq('account_id', vendorRelationship.shipper_account_id)
          .eq('approval_status', 'approved'),
        
        client
          .from('invoices')
          .select('id', { count: 'exact', head: true })
          .eq('vendor_id', vendorRelationship.vendor_account_id)
          .eq('account_id', vendorRelationship.shipper_account_id),
      ]);

      // Map vendor relationship to customer details format
      return {
        id: vendorRelationship.id,
        lsp_account_id: lspAccountId,
        customer_account_id: vendorRelationship.shipper_account_id,
        customer_name: vendorRelationship.account.name,
        customer_code: vendorRelationship.vendor_code,
        customer_status: vendorRelationship.vendor_status === 'active' ? 'active' : 
                        vendorRelationship.vendor_status === 'suspended' ? 'suspended' : 'inactive',
        customer_category: vendorRelationship.vendor_category,
        customer_tier: vendorRelationship.vendor_tier,
        primary_contact_name: vendorRelationship.primary_contact_name,
        primary_contact_email: vendorRelationship.primary_contact_email,
        primary_contact_phone: vendorRelationship.primary_contact_phone,
        customer_data: vendorRelationship.vendor_data || {},
        created_at: vendorRelationship.created_at,
        updated_at: vendorRelationship.updated_at || vendorRelationship.created_at,
        source_type: 'vendor_relationship',
        account: vendorRelationship.account as any,
        active_rate_cards_count: rateCardsResult.count || 0,
        total_invoices: invoicesResult.count || 0,
      };
    }

    logger.warn(ctx, 'Customer not found or access denied');
    return null;
  } catch (error) {
    logger.error({ ...ctx, error }, 'Error fetching customer details');
    throw error;
  }
}