import 'server-only';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

export async function loadUserApplications(userId: string) {
  const client = getSupabaseServerClient();

  const { data: shipperApplications } = await client
    .from('shipper_account_applications')
    .select('id, company_name, application_status, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  const { data: lspApplications } = await client
    .from('lsp_account_applications')
    .select('id, company_name, status, created_at')
    .eq('applicant_user_id', userId)
    .order('created_at', { ascending: false });

  return {
    shipperApplications: shipperApplications || [],
    lspApplications: lspApplications || [],
    hasApplications: !!(shipperApplications?.length || lspApplications?.length),
  };
}