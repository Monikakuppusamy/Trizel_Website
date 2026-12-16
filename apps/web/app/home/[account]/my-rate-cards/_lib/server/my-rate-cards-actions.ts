'use server';

import { filterUuid } from '~/lib/postgrest-filter';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { Database } from '~/lib/database.types';
import { isEffectiveToExpired } from '~/lib/utils/date-format';

type AssignedRateCard = {
  id: string;
  rate_card_id: string;
  rate_card_name: string | null;
  effective_from: string | null;
  effective_to: string | null;
  is_active: boolean | null;
  base_currency: string | null;
  approval_status: string | null;
  lsp_account_id: string;
  lsp_name: string;
  lsp_slug: string | null;
  assigned_at: string | null;
  lane_pairs_count: number;
};

export async function getMyAssignedRateCards(
  accountId: string, 
  filters?: {
    search?: string;
    status?: string;
    lsp?: string;
    currency?: string;
    date_from?: string;
    date_to?: string;
  }
) {
  const client = getSupabaseServerClient();

  // First, get the current user
  const { data: { user } } = await client.auth.getUser();
  if (!user) {
    throw new Error('User not authenticated');
  }

  // Get the user's personal account ID
  const { data: personalAccount } = await client
    .from('accounts')
    .select('id')
    .eq('primary_owner_user_id', user.id)
    .eq('is_personal_account', true)
    .single();

  // Build the filter to check both the shipper account ID and personal account ID
  let query = client
    .from('rate_card_customer_assignments')
    .select(`
      id,
      rate_card_id,
      assigned_at,
      is_active,
      customer_account_id,
      rate_cards!rate_card_customer_assignments_rate_card_id_fkey (
        id,
        rate_card_id,
        rate_card_name,
        effective_from,
        effective_to,
        is_active,
        base_currency,
        approval_status,
        account_id,
        vendor_account_id,
        accounts!rate_cards_vendor_account_id_fkey (
          id,
          name,
          slug
        )
      )
    `)
    .eq('is_active', true)
    .order('assigned_at', { ascending: false });

  // Filter by either the shipper account ID or the personal account ID
  if (personalAccount) {
    query = query.or(`customer_account_id.eq.${filterUuid(accountId)},customer_account_id.eq.${personalAccount.id}`);
  } else {
    query = query.eq('customer_account_id', accountId);
  }

  const { data, error } = await query;

  if (error) {
    console.error('Error fetching assigned rate cards:', error);
    throw new Error('Failed to fetch assigned rate cards');
  }

  // Apply filtering in memory after fetching
  let filteredData = data || [];

  if (filters) {
    // Search filter
    if (filters.search) {
      const searchLower = filters.search.toLowerCase();
      filteredData = filteredData.filter(assignment => 
        assignment.rate_cards.rate_card_id.toLowerCase().includes(searchLower) ||
        assignment.rate_cards.rate_card_name?.toLowerCase().includes(searchLower) ||
        assignment.rate_cards.accounts?.name.toLowerCase().includes(searchLower)
      );
    }

    // LSP filter
    if (filters.lsp && filters.lsp !== 'all') {
      filteredData = filteredData.filter(assignment => 
        assignment.rate_cards.accounts?.id === filters.lsp
      );
    }

    // Currency filter
    if (filters.currency && filters.currency !== 'all') {
      filteredData = filteredData.filter(assignment => 
        assignment.rate_cards.base_currency === filters.currency
      );
    }

    // Status filter
    if (filters.status && filters.status !== 'all') {
      filteredData = filteredData.filter(assignment => {
        const rateCard = assignment.rate_cards;
        const now = new Date();
        
        if (filters.status === 'active') {
          // Approved and currently effective — effective_to is a whole
          // calendar day, so the card stays valid through 23:59:59 of that
          // day, not from its 00:00 start.
          return rateCard.approval_status === 'approved' &&
                 rateCard.effective_from && new Date(rateCard.effective_from) <= now &&
                 (!rateCard.effective_to || !isEffectiveToExpired(rateCard.effective_to));
        } else if (filters.status === 'pending') {
          // Future effective date or awaiting approval
          return (rateCard.effective_from && new Date(rateCard.effective_from) > now) ||
                 rateCard.approval_status === 'pending' ||
                 rateCard.approval_status === 'submitted';
        } else if (filters.status === 'expired') {
          // Past effective to date
          return rateCard.effective_to && isEffectiveToExpired(rateCard.effective_to);
        } else if (filters.status === 'draft') {
          return rateCard.approval_status === 'draft';
        }
        
        return true;
      });
    }

    // Date range filter
    if (filters.date_from || filters.date_to) {
      filteredData = filteredData.filter(assignment => {
        const assignedDate = new Date(assignment.assigned_at as any);
        
        if (filters.date_from && assignedDate < new Date(filters.date_from)) {
          return false;
        }
        
        if (filters.date_to && assignedDate > new Date(filters.date_to)) {
          return false;
        }
        
        return true;
      });
    }
  }

  // Transform the data to flatten the structure and add lane pairs count
  const transformedData = await Promise.all(filteredData.map(async (assignment) => {
    // Fetch lane pairs count for each rate card
    const { count } = await client
      .from('rate_card_lane_pairs')
      .select('*', { count: 'exact', head: true })
      .eq('rate_card_id', assignment.rate_cards.id);

    return {
      id: assignment.id,
      rate_card_id: assignment.rate_cards.rate_card_id,
      rate_card_name: assignment.rate_cards.rate_card_name,
      effective_from: assignment.rate_cards.effective_from,
      effective_to: assignment.rate_cards.effective_to,
      is_active: assignment.rate_cards.is_active,
      base_currency: assignment.rate_cards.base_currency,
      approval_status: assignment.rate_cards.approval_status,
      lsp_account_id: assignment.rate_cards.accounts?.id,
      lsp_name: assignment.rate_cards.accounts?.name,
      lsp_slug: assignment.rate_cards.accounts?.slug,
      assigned_at: assignment.assigned_at,
      lane_pairs_count: count || 0,
    };
  }));

  // Group by LSP for easier navigation
  const groupedByLSP = transformedData.reduce((acc: Record<string, any>, rateCard: any) => {
    const lspId = rateCard.lsp_account_id as string;
    if (!acc[lspId]) {
      acc[lspId] = {
        lsp_id: lspId,
        lsp_name: rateCard.lsp_name,
        lsp_slug: rateCard.lsp_slug,
        rate_cards: [],
      };
    }
    acc[lspId].rate_cards.push(rateCard);
    return acc;
  }, {} as Record<string, any>);

  return {
    rate_cards: transformedData,
    grouped_by_lsp: Object.values(groupedByLSP),
    total_count: transformedData.length,
  };
}

export async function getRateCardDetails(rateCardId: string, accountId: string) {
  const client = getSupabaseServerClient();

  // First, get the current user
  const { data: { user } } = await client.auth.getUser();
  if (!user) {
    throw new Error('User not authenticated');
  }

  // Get the user's personal account ID
  const { data: personalAccount } = await client
    .from('accounts')
    .select('id')
    .eq('primary_owner_user_id', user.id)
    .eq('is_personal_account', true)
    .single();

  // First find the rate card by its string ID
  const { data: rateCardData, error: rateCardLookupError } = await client
    .from('rate_cards')
    .select('id')
    .eq('rate_card_id', rateCardId)
    .single();

  if (rateCardLookupError || !rateCardData) {
    throw new Error('Rate card not found');
  }

  // Build the query to check assignment
  let assignmentQuery = client
    .from('rate_card_customer_assignments')
    .select('id')
    .eq('rate_card_id', rateCardData.id)
    .eq('is_active', true);

  // Check both the shipper account ID and personal account ID
  if (personalAccount) {
    assignmentQuery = assignmentQuery.or(`customer_account_id.eq.${filterUuid(accountId)},customer_account_id.eq.${personalAccount.id}`);
  } else {
    assignmentQuery = assignmentQuery.eq('customer_account_id', accountId);
  }

  const { data: assignment, error: assignmentError } = await assignmentQuery.single();

  if (assignmentError || !assignment) {
    throw new Error('You do not have access to this rate card');
  }

  // Fetch the rate card details with lane pairs
  const { data: rateCard, error: rateCardError } = await client
    .from('rate_cards')
    .select(`
      *,
      accounts!rate_cards_vendor_account_id_fkey (
        id,
        name,
        slug
      ),
      rate_card_lane_pairs (
        id,
        port_of_loading_code,
        port_of_discharge_code,
        origin_location_code,
        delivery_location_code,
        service_scope,
        transit_time_days,
        lane_valid_from,
        lane_valid_to,
        direct_or_transhipment,
        container_type_id,
        container_size_id,
        charges: rate_card_charges (
          id,
          charge_amount,
          charge_currency,
          charge_segment
        )
      )
    `)
    .eq('id', rateCardData.id)
    .single();

  if (rateCardError) {
    console.error('Error fetching rate card details:', rateCardError);
    throw new Error('Failed to fetch rate card details');
  }

  return rateCard;
}

export async function getMyRateCardFilters(accountId: string) {
  const client = getSupabaseServerClient();

  // First, get the current user
  const { data: { user } } = await client.auth.getUser();
  if (!user) {
    throw new Error('User not authenticated');
  }

  // Get the user's personal account ID
  const { data: personalAccount } = await client
    .from('accounts')
    .select('id')
    .eq('primary_owner_user_id', user.id)
    .eq('is_personal_account', true)
    .single();

  // Get all assignments for this shipper
  let query = client
    .from('rate_card_customer_assignments')
    .select(`
      rate_cards!rate_card_customer_assignments_rate_card_id_fkey (
        base_currency,
        accounts!rate_cards_vendor_account_id_fkey (
          id,
          name
        )
      )
    `)
    .eq('is_active', true);

  // Filter by either the shipper account ID or the personal account ID
  if (personalAccount) {
    query = query.or(`customer_account_id.eq.${filterUuid(accountId)},customer_account_id.eq.${personalAccount.id}`);
  } else {
    query = query.eq('customer_account_id', accountId);
  }

  const { data, error } = await query;

  if (error) {
    console.error('Error fetching filter options:', error);
    throw new Error('Failed to fetch filter options');
  }

  // Extract unique values
  const lsps = new Map<string, string>();
  const currencies = new Set<string>();

  (data || []).forEach(assignment => {
    if (assignment.rate_cards) {
      // LSPs
      if (assignment.rate_cards.accounts) {
        lsps.set(assignment.rate_cards.accounts.id, assignment.rate_cards.accounts.name);
      }
      
      // Currencies
      if (assignment.rate_cards.base_currency) {
        currencies.add(assignment.rate_cards.base_currency);
      }
    }
  });

  return {
    lsps: Array.from(lsps.entries()).map(([id, name]) => ({ id, name })),
    currencies: Array.from(currencies).map(code => ({ id: code, currency_code: code })),
  };
}