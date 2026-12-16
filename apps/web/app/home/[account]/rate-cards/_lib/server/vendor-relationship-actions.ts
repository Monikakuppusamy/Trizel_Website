'use server';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

/**
 * Get vendor relationships for an LSP account
 * This looks up relationships through the lsp_vendors table
 */
export async function getVendorRelationshipsForLSP(lspAccountId: string) {
  const supabase = getSupabaseServerClient();

  // Use the view that joins lsp_vendors with vendor_relationships
  const { data, error } = await supabase
    .from('lsp_vendor_relationships')
    .select(`
      vendor_relationship_id,
      vendor_name,
      vendor_code,
      vendor_status,
      shipper_id,
      shipper_name,
      shipper_slug
    `)
    .eq('lsp_account_id', lspAccountId);
    
  if (error) {
    console.error('Error fetching LSP vendor relationships:', error);
    return [];
  }
  
  // Transform the data to match the expected format
  const transformedData = (data || []).map(item => ({
    id: item.vendor_relationship_id,
    vendor_name: item.vendor_name,
    vendor_code: item.vendor_code,
    vendor_status: item.vendor_status,
    shipper_account: {
      id: item.shipper_id,
      name: item.shipper_name,
      slug: item.shipper_slug
    }
  }));

  return transformedData;
}