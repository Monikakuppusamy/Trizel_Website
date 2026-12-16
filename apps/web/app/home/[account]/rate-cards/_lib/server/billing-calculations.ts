import { getSupabaseServerClient } from '@kit/supabase/server-client';

/**
 * Calculate billable lane pairs for a rate card
 * A lane pair is unique by route (origin -> POL -> POD -> destination)
 * regardless of how many carriers serve that route
 */
export async function calculateBillableLanePairs(rateCardId: string): Promise<number> {
  const client = getSupabaseServerClient();
  
  // Get all lane pairs for the rate card
  const { data: lanePairs, error } = await client
    .from('rate_card_lane_pairs')
    .select(`
      origin_location_code,
      port_of_loading_code,
      port_of_discharge_code,
      delivery_location_code
    `)
    .eq('rate_card_id', rateCardId);

  if (error) {
    console.error('Error fetching lane pairs:', error);
    throw error;
  }

  if (!lanePairs || lanePairs.length === 0) {
    return 0;
  }

  // Create unique route signatures
  const uniqueRoutes = new Set(
    lanePairs.map(lp => 
      `${lp.origin_location_code || 'ANY'}-${lp.port_of_loading_code || 'ANY'}-${lp.port_of_discharge_code || 'ANY'}-${lp.delivery_location_code || 'ANY'}`
    )
  );

  return uniqueRoutes.size;
}

/**
 * Get lane pair billing summary for a rate card
 * Shows total stored lane pairs vs billable lane pairs
 */
export async function getLanePairBillingSummary(rateCardId: string) {
  const client = getSupabaseServerClient();
  
  const { data: lanePairs, error } = await client
    .from('rate_card_lane_pairs')
    .select(`
      id,
      origin_location_code,
      port_of_loading_code,
      port_of_discharge_code,
      delivery_location_code,
      carrier_id,
      carriers!inner(carrier_name)
    `)
    .eq('rate_card_id', rateCardId);

  if (error) {
    console.error('Error fetching lane pairs:', error);
    throw error;
  }

  if (!lanePairs || lanePairs.length === 0) {
    return {
      totalStoredLanePairs: 0,
      billableLanePairs: 0,
      lanePairGroups: []
    };
  }

  // Group by unique routes
  const routeGroups = lanePairs.reduce((acc, lp) => {
    const routeKey = `${lp.origin_location_code || 'ANY'}-${lp.port_of_loading_code || 'ANY'}-${lp.port_of_discharge_code || 'ANY'}-${lp.delivery_location_code || 'ANY'}`;
    
    if (!acc[routeKey]) {
      acc[routeKey] = {
        route: {
          origin: lp.origin_location_code,
          pol: lp.port_of_loading_code,
          pod: lp.port_of_discharge_code,
          destination: lp.delivery_location_code
        },
        carriers: [],
        lanePairIds: []
      };
    }
    
    acc[routeKey].carriers.push({
      id: lp.carrier_id,
      name: lp.carriers?.carrier_name || 'Unknown'
    });
    acc[routeKey].lanePairIds.push(lp.id);
    
    return acc;
  }, {} as Record<string, any>);

  return {
    totalStoredLanePairs: lanePairs.length,
    billableLanePairs: Object.keys(routeGroups).length,
    lanePairGroups: Object.values(routeGroups)
  };
}

/**
 * Get billable lane pairs count for multiple rate cards
 * Useful for account-level billing calculations
 */
export async function getBillableLanePairsForAccount(accountId: string) {
  const client = getSupabaseServerClient();
  
  // Get all rate cards for the account
  const { data: rateCards, error: rateCardsError } = await client
    .from('rate_cards')
    .select('id, rate_card_name')
    .eq('account_id', accountId);

  if (rateCardsError) {
    console.error('Error fetching rate cards:', rateCardsError);
    throw rateCardsError;
  }

  if (!rateCards || rateCards.length === 0) {
    return {
      totalBillableLanePairs: 0,
      rateCardSummaries: []
    };
  }

  // Calculate billable lane pairs for each rate card
  const summaries = await Promise.all(
    rateCards.map(async (rc) => {
      const billableCount = await calculateBillableLanePairs(rc.id);
      return {
        rateCardId: rc.id,
        rateCardName: rc.rate_card_name,
        billableLanePairs: billableCount
      };
    })
  );

  const totalBillableLanePairs = summaries.reduce(
    (sum, summary) => sum + summary.billableLanePairs, 
    0
  );

  return {
    totalBillableLanePairs,
    rateCardSummaries: summaries
  };
}