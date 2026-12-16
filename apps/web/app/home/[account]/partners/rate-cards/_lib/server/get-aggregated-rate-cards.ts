import { getSupabaseServerClient } from '@kit/supabase/server-client';

export interface AggregatedRateCard {
  relationship_id: string;
  primary_lsp_account_id: string;
  subcontractor_account_id: string;
  subcontractor_name: string;
  subcontractor_slug: string;
  markup_percentage: number;
  markup_type: string;
  source_rate_card_id: string;
  source_rate_card_code: string;
  rate_card_name: string;
  effective_from: string;
  effective_to: string | null;
  base_currency: string;
  lane_count: number;
  total_original_amount: number;
  total_marked_up_amount: number;
  service_scopes: string[];
  transport_modes: string[];
}

export async function getAggregatedSubcontractorRateCards(accountId: string) {
  const client = getSupabaseServerClient();
  
  // Query the aggregated view and group by rate card
  const { data, error } = await client
    .from('subcontractor_rate_cards_aggregated')
    .select('*')
    .eq('primary_lsp_account_id', accountId);

  if (error) {
    console.error('Error fetching aggregated rate cards:', error);
    throw error;
  }

  // Group by rate card and aggregate data
  const rateCardMap = new Map<string, AggregatedRateCard>();
  
  data?.forEach(row => {
    const key = row.source_rate_card_id!;

    if (!rateCardMap.has(key)) {
      rateCardMap.set(key, {
        relationship_id: row.relationship_id ?? '',
        primary_lsp_account_id: row.primary_lsp_account_id ?? '',
        subcontractor_account_id: row.subcontractor_account_id ?? '',
        subcontractor_name: row.subcontractor_name ?? '',
        subcontractor_slug: row.subcontractor_slug ?? '',
        markup_percentage: row.markup_percentage ?? 0,
        markup_type: row.markup_type ?? '',
        source_rate_card_id: row.source_rate_card_id ?? '',
        source_rate_card_code: row.source_rate_card_code ?? '',
        rate_card_name: row.rate_card_name ?? '',
        effective_from: row.effective_from ?? '',
        effective_to: row.effective_to ?? '',
        base_currency: row.base_currency ?? '',
        lane_count: 0,
        total_original_amount: 0,
        total_marked_up_amount: 0,
        service_scopes: [],
        transport_modes: []
      });
    }
    
    const rateCard = rateCardMap.get(key)!;
    
    // Count unique lane pairs
    rateCard.lane_count = (data.filter(r => 
      r.source_rate_card_id === key && 
      r.lane_pair_id
    ).map(r => r.lane_pair_id).filter((v, i, a) => a.indexOf(v) === i)).length;
    
    // Sum amounts
    if (row.original_amount) {
      rateCard.total_original_amount += Number(row.original_amount);
    }
    if (row.marked_up_amount) {
      rateCard.total_marked_up_amount += Number(row.marked_up_amount);
    }
    
    // Collect unique service scopes
    if (row.service_scope && !rateCard.service_scopes.includes(row.service_scope)) {
      rateCard.service_scopes.push(row.service_scope);
    }
    
    // Collect unique transport modes  
    if (row.transport_mode_id && !rateCard.transport_modes.includes(row.transport_mode_id)) {
      rateCard.transport_modes.push(row.transport_mode_id);
    }
  });
  
  return Array.from(rateCardMap.values());
}