import { boundedSearchTerm, filterContains } from '~/lib/postgrest-filter';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

export async function getSubcontractorRateCards(
  subcontractorAccountId: string,
  filters: {
    search?: string;
    approval_status?: string;
    carrier?: string;
    service_type?: string;
    currency?: string;
    date_from?: string;
    date_to?: string;
  }
) {
  const client = getSupabaseServerClient();
  
  let query = client
    .from('rate_cards')
    .select(`
      *,
      lane_pairs_count:rate_card_lane_pairs(count),
      total_value:rate_card_charges(
        charge_amount.sum()
      )
    `)
    .eq('account_id', subcontractorAccountId)
    .order('created_at', { ascending: false });
  
  // Apply filters
  if (filters.search && boundedSearchTerm(filters.search)) {
    query = query.or(`rate_card_id.ilike.${filterContains(filters.search)},rate_card_name.ilike.${filterContains(filters.search)}`);
  }
  
  if (filters.approval_status) {
    query = query.eq('approval_status', filters.approval_status);
  }
  
  if (filters.date_from) {
    query = query.gte('effective_from', filters.date_from);
  }
  
  if (filters.date_to) {
    query = query.lte('effective_to', filters.date_to);
  }
  
  const { data, error } = await query;
  
  if (error) {
    console.error('Error fetching subcontractor rate cards:', error);
    throw error;
  }
  
  return data || [];
}