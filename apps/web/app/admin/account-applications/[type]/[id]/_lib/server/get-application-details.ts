import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

export async function getApplicationDetails(type: 'shipper' | 'lsp', id: string) {
  const client = getSupabaseServerAdminClient();
  
  if (type === 'shipper') {
    const { data, error } = await client
      .from('shipper_account_applications')
      .select(`
        *,
        pricing_tier:selected_tier_id (
          id,
          tier_name,
          display_name,
          monthly_price,
          annual_price
        ),
        documents:account_documents!shipper_application_id (
          id,
          document_type,
          document_name,
          status,
          created_at,
          file_name,
          file_size,
          storage_path
        )
      `)
      .eq('id', id)
      .single();
      
    if (error) {
      console.error('Error fetching shipper application:', error);
      return null;
    }
    
    // Fetch user data
    if (data && data.user_id) {
      const { data: { users } } = await client.auth.admin.listUsers({
        page: 1,
        perPage: 1000
      });
      const user = users?.find(u => u.id === data.user_id);
      if (user) {
        (data as any).user = {
          id: user.id,
          email: user.email || '',
          raw_user_meta_data: user.user_metadata || {}
        };
      }
    }

    return data;
  } else {
    const { data, error } = await client
      .from('lsp_account_applications')
      .select(`
        *,
        pricing_tier:requested_pricing_tier_id (
          id,
          tier_name,
          display_name,
          monthly_price,
          annual_price
        ),
        documents:account_documents!lsp_application_id (
          id,
          document_type,
          document_name,
          status,
          created_at,
          file_name,
          file_size,
          storage_path
        )
      `)
      .eq('id', id)
      .single();

    if (error) {
      console.error('Error fetching LSP application:', error);
      return null;
    }

    // Fetch user data
    if (data && data.applicant_user_id) {
      const { data: { users } } = await client.auth.admin.listUsers({
        page: 1,
        perPage: 1000
      });
      const user = users?.find(u => u.id === data.applicant_user_id);
      if (user) {
        (data as any).user = {
          id: user.id,
          email: user.email || '',
          raw_user_meta_data: user.user_metadata || {}
        };
      }
    }
    
    return data;
  }
}