import { getSupabaseServerClient } from '@kit/supabase/server-client';

export interface PartnerWithDetails {
  id: string;
  primary_lsp_account_id: string;
  partner_account_id: string;
  partner_code: string;
  status: string;
  markup_percentage: number;
  markup_type: string;
  payment_terms: string | null;
  performance_score: number | null;
  on_time_delivery_rate: number | null;
  quality_rating: number | null;
  primary_contact_name: string | null;
  primary_contact_email: string | null;
  primary_contact_phone: string | null;
  relationship_data: any;
  created_at: string;
  updated_at: string;
  // Partner account details
  partner_name: string;
  partner_slug: string | null;
  partner_picture_url: string | null;
  partner_email: string | null;
  // LSP profile details
  partner_legal_name: string | null;
  partner_tax_id: string | null;
  partner_website: string | null;
  partner_freight_modes: string[] | null;
  partner_service_types: string[] | null;
  partner_regions: any | null;
}

export async function getPartners(accountId: string) {
  const client = getSupabaseServerClient();
  
  const { data, error } = await client
    .from('lsp_partners_view')
    .select('*')
    .eq('primary_lsp_account_id', accountId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching partners:', error);
    throw error;
  }

  return data as unknown as PartnerWithDetails[];
}

export async function getPartnerInvitations(accountId: string) {
  const client = getSupabaseServerClient();
  
  const { data, error } = await client
    .from('partner_invitations')
    // Every column but invitation_token, which is a credential and goes to the browser otherwise.
    .select(
      'id, partner_email, partner_name, partner_code, primary_lsp_account_id, invitation_message, markup_percentage, markup_type, status, created_at, created_by, expires_at, accepted_at, declined_at, updated_at, updated_by',
    )
    .eq('primary_lsp_account_id', accountId)
    .in('status', ['pending', 'expired'])
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching partner invitations:', error);
    throw error;
  }

  return data;
}