'use server';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { compareNullable, fetchAllRows, fetchAllRowsByIds } from '~/lib/server/fetch-all-rows';

import { type LanePairFilter, findRateCardIdsByLaneFilters } from './rate-card-lane-filter';

/**
 * Get rate cards for a partner in an LSP account
 * Partners should only see their own rate cards, not customer rate cards
 */
export async function getPartnerRateCards(
  accountId: string,
  partnerRelationshipId: string,
  filters?: {
    search?: string;
    status?: string;
    carrier?: string;
    service_type?: string;
    currency?: string;
    page?: string;
    date_from?: string;
    date_to?: string;
  }
) {
  const client = getSupabaseServerClient();

  // A function, because the list is read a page at a time (TRZ-359): one select stopped at the 1,000-row cap.
  // Ordered newest first after the read, not in the query (fetchAllRows pages by id).
  const buildCardQuery = () => {
    let query = client
      .from('rate_cards')
      .select(`
        id,
        rate_card_id,
        rate_card_name,
        supplier_code,
        forwarder_name,
        effective_from,
        effective_to,
        base_currency,
        approval_status,
        is_active,
        partner_relationship_id,
        created_at,
        account_id,
        version_number,
        parent_rate_card_id,
        is_latest_version,
        version_notes,
        partner_relationship:partner_relationship_id (
          id,
          partner_code,
          status,
          primary_lsp_account_id,
          markup_percentage,
          markup_type
        ),
        customer:account_id (
          id,
          name,
          slug
        ),
        rate_card_approvals (
          id,
          approval_status,
          approver_email,
          approval_sequence,
          is_final_approver
        ),
        lane_pairs:rate_card_lane_pairs(count)
      `, { count: 'exact' })
      // Only show rate cards created by this partner for this LSP
      .eq('account_id', accountId)
      .eq('partner_relationship_id', partnerRelationshipId);

    // Apply filters
    if (filters?.search) {
      query = query.ilike('rate_card_name', `%${filters.search}%`);
    }
  
    if (filters?.status && filters.status !== 'all') {
      query = query.eq('approval_status', filters.status);
    }
  
    if (filters?.currency) {
      query = query.eq('base_currency', filters.currency);
    }
  
    if (filters?.date_from) {
      query = query.gte('effective_from', filters.date_from);
    }
  
    if (filters?.date_to) {
      query = query.lte('effective_to', filters.date_to);
    }

    return query;
  };

  // Apply lane pair filters if needed
  if (filters?.carrier || filters?.service_type) {
    // First get matching rate card IDs from lane pairs.
    // TRZ-359: every matching lane pair, not the first 1,000 (see findRateCardIdsByLaneFilters), and each card id
    // once: the same card has many lanes, and repeating its id made the `.in('id', ...)` below overflow the URL.
    const lanePairFilters: LanePairFilter[] = [];
    if (filters.carrier) lanePairFilters.push({ column: 'carrier_id', value: filters.carrier });
    if (filters.service_type) lanePairFilters.push({ column: 'service_type_id', value: filters.service_type });
    const rateCardIds = [
      ...(await findRateCardIdsByLaneFilters(client, lanePairFilters, 'partner-rate-cards:lane-filter')).ids,
    ];

    if (rateCardIds.length === 0) {
      // No matching lane pairs, return empty result
      return [];
    }

    // The matching cards, in URL-sized chunks of ids, then newest first as the query above orders them.
    const { rows } = await fetchAllRowsByIds(rateCardIds, (idChunk) => buildCardQuery().in('id', idChunk), {
      label: 'partner-rate-cards:by-lane',
    });
    return rows.sort((a, b) => compareNullable(a.created_at, b.created_at, false));
  }

  try {
    const { rows } = await fetchAllRows(buildCardQuery, { label: 'partner-rate-cards' });
    return rows.sort((a, b) => compareNullable(a.created_at, b.created_at, false));
  } catch (error) {
    console.error('Error fetching partner rate cards:', error);
    throw error;
  }
}

/**
 * Create a rate card as a partner
 */
export async function createPartnerRateCard(
  accountId: string,
  partnerRelationshipId: string,
  rateCardData: any
) {
  const client = getSupabaseServerClient();
  
  // Add partner relationship to the rate card data
  const rateCardWithPartner = {
    ...rateCardData,
    account_id: accountId, // LSP account
    partner_relationship_id: partnerRelationshipId,
    approval_status: 'draft', // Partners start with draft status
  };
  
  const { data, error } = await client
    .from('rate_cards')
    .insert(rateCardWithPartner)
    .select()
    .single();
    
  if (error) {
    console.error('Error creating partner rate card:', error);
    throw error;
  }
  
  return data;
}