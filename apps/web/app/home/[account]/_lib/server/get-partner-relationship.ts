'use server';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

/**
 * Get the partner relationship for the current user in an LSP account
 */
export async function getPartnerRelationship(lspAccountId: string, userId: string) {
  const client = getSupabaseServerClient();
  
  const { data: partnerRelationship } = await client
    .from('partner_relationships')
    .select('*')
    .eq('primary_lsp_account_id', lspAccountId)
    .eq('partner_user_id', userId)
    .eq('status', 'active')
    .single();
    
  return partnerRelationship;
}

/**
 * Check if the current user is a partner in the given account
 */
export async function checkIsPartnerWithRelationship(userId: string, accountId: string) {
  const client = getSupabaseServerClient();
  
  // Check if user has partner role in this account
  const { data: membership } = await client
    .from('accounts_memberships')
    .select('account_role')
    .eq('user_id', userId)
    .eq('account_id', accountId)
    .single();
    
  if (membership?.account_role !== 'partner') {
    return { isPartner: false, partnerRelationship: null };
  }
  
  // Get the partner relationship
  const partnerRelationship = await getPartnerRelationship(accountId, userId);
  
  return {
    isPartner: true,
    partnerRelationship
  };
}