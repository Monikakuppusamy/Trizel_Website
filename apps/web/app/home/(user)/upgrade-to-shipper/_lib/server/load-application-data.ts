import 'server-only';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';

export async function loadApplicationData(applicationId: string) {
  const client = getSupabaseServerClient();
  const user = await requireUserInServerComponent();

  // Get application with pricing tier info
  const { data: application, error } = await client
    .from('shipper_account_applications')
    .select(`
      *,
      pricing_tier:selected_tier_id (
        id,
        display_name,
        monthly_price,
        annual_price,
        tier_name
      )
    `)
    .eq('id', applicationId)
    .eq('user_id', user.id) // Ensure user owns this application
    .single();

  if (error) {
    console.error('Error loading application:', error);
    return null;
  }

  // Get existing documents
  const { data: documents } = await client
    .from('account_documents')
    .select('*')
    .eq('shipper_application_id', applicationId)
    .order('created_at', { ascending: false });

  return {
    ...application,
    documents: documents || [],
  };
}