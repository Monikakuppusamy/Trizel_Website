'use server';

import { filterUuid, filterValue } from '~/lib/postgrest-filter';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { ExchangeRateService } from './exchange-rate-service';
import { fetchByIdsChunkedPaged, describeError, CHARGES_ID_CHUNK_SIZE } from './comparison-fetch';
import { assertAccountAccess } from '~/lib/server/assert-access';

/**
 * Get rate card IDs that the current user is allowed to compare.
 * For customers: only rate cards assigned to them (via rate_card_customer_assignments),
 *   scoped to this LSP, excluding drafts.
 * For LSP/shipper users: assigned cards + vendor-uploaded cards belonging to this account.
 */
async function getAccessibleRateCardIds(accountId: string): Promise<string[]> {
  const client = getSupabaseServerClient();
  const { data: { user } } = await client.auth.getUser();
  const userId = user?.id || '';

  // Check if user is a customer on this account
  const { data: membership } = await client
    .from('accounts_memberships')
    .select('account_role')
    .eq('user_id', userId)
    .eq('account_id', accountId)
    .single();

  const isCustomer = membership?.account_role === 'customer';

  if (isCustomer) {
    // Customer: only show rate cards assigned to their own accounts (not the LSP account)
    const customerAccountIds = new Set<string>();
    customerAccountIds.add(userId); // personal account

    const { data: otherMemberships } = await client
      .from('accounts_memberships')
      .select('account_id')
      .eq('user_id', userId)
      .neq('account_id', accountId);

    otherMemberships?.forEach(m => customerAccountIds.add(m.account_id));

    if (customerAccountIds.size === 0) return [];

    const { data: assignments } = await client
      .from('rate_card_customer_assignments')
      .select('rate_card_id')
      .in('customer_account_id', [...customerAccountIds])
      .eq('is_active', true);

    const assignedIds = assignments?.map(a => a.rate_card_id) || [];
    if (assignedIds.length === 0) return [];

    // Further filter: only rate cards from this LSP and not drafts
    const { data: filtered } = await client
      .from('rate_cards')
      .select('id')
      .in('id', assignedIds)
      .or(`account_id.eq.${filterUuid(accountId)},vendor_account_id.eq.${filterUuid(accountId)}`)
      .neq('approval_status', 'draft');

    return filtered?.map(rc => rc.id) || [];
  }

  // Non-customer: existing logic — assigned cards + vendor-uploaded cards
  const { data: personalAccount } = await client
    .from('accounts')
    .select('id')
    .eq('primary_owner_user_id', userId)
    .eq('is_personal_account', true)
    .single();

  const { data: assignments } = await client
    .from('rate_card_customer_assignments')
    .select('rate_card_id')
    .or(`customer_account_id.eq.${filterUuid(accountId)}${personalAccount ? `,customer_account_id.eq.${personalAccount.id}` : ''}`)
    .eq('is_active', true);

  const assignedIds = assignments?.map(a => a.rate_card_id) || [];

  const { data: vendorRateCards } = await client
    .from('rate_cards')
    .select('id')
    .eq('account_id', accountId)
    .not('vendor_relationship_id', 'is', null)
    .in('approval_status', ['submitted', 'pending_approval', 'approved']);

  const vendorUploadedIds = vendorRateCards?.map(rc => rc.id) || [];

  return [...new Set([...assignedIds, ...vendorUploadedIds])];
}

export interface FilterOptions {
  origins: string[];
  portsOfLoading: string[];
  portsOfDischarge: string[];
  destinations: string[];
  transportModes: Array<{ id: string; name: string }>;
  containerTypes: Array<{ id: string; name: string }>;
  containerSizes: Array<{ id: string; name: string }>;
  serviceTypes: Array<{ id: string; name: string }>;
  lsps: Array<{ id: string; name: string; logo?: string }>;
}

export interface FilteredLanePair {
  id: string;
  origin: string;
  portOfLoading?: string;
  portOfDischarge?: string;
  destination: string;
  transportMode?: { id: string; name: string };
  containerType?: { id: string; name: string };
  containerSize?: { id: string; name: string };
  serviceType?: { id: string; name: string };
  rateCards: Array<{
    id: string;
    rate_card_id: string;
    rate_card_name: string;
    lanePairId: string;
    lsp: { id: string; name: string; logo?: string };
    totalCharge: number;
    currency: string;
    chargeCount: number;
    variant?: number;
    approvalStatus?: string;
    /**
     * Per-charge detail so the client can re-value this card into any chosen
     * comparison currency, in either rate mode. `currency` above is this card's
     * base currency; `totalCharge` is its sum in that base (used as a fallback).
     */
    charges: Array<{
      charge_amount: number;
      charge_currency?: string | null;
      base_currency_amount?: number | null;
      exchange_rate_to_base?: number | null;
      uom?: string | null;
    }>;
  }>;
}

export async function getFilterOptions(accountId: string): Promise<FilterOptions> {
  const client = getSupabaseServerClient();

  try {
    const allRateCardIds = await getAccessibleRateCardIds(accountId);

    if (allRateCardIds.length === 0) {
      return {
        origins: [],
        portsOfLoading: [],
        portsOfDischarge: [],
        destinations: [],
        transportModes: [],
        containerTypes: [],
        containerSizes: [],
        serviceTypes: [],
        lsps: [],
      };
    }

    // Get all unique values from lane pairs. Chunked + paged so a large
    // accessible set (hundreds of cards) can't overflow the request URL (a big
    // `.in(...)` 414s and returned no filter options) or truncate at 1000 rows.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const lanePairs = await fetchByIdsChunkedPaged<any>(
      allRateCardIds,
      (idChunk) =>
        client
          .from('rate_card_lane_pairs')
          .select(`
        id,
        rate_card_id,
        origin_location_code,
        port_of_loading_code,
        port_of_discharge_code,
        delivery_location_code,
        transport_mode_id,
        container_type_id,
        container_size_id,
        service_type_id
      `)
          .in('rate_card_id', idChunk)
          .order('id', { ascending: true }),
    );
    
    // Build a map from rate_card_id → vendor_account_id for vendor counting
    const rcToVendorMap = new Map<string, string>();
    // We'll populate this after fetching rate cards below

    // Extract unique values - combine location codes and port codes for origin/destination
    const originSet = new Set<string>();
    const destinationSet = new Set<string>();

    lanePairs.forEach(lp => {
      // For origin: use origin_location_code or port_of_loading_code
      if (lp.origin_location_code) originSet.add(lp.origin_location_code);
      if (lp.port_of_loading_code) originSet.add(lp.port_of_loading_code);

      // For destination: use delivery_location_code or port_of_discharge_code
      if (lp.delivery_location_code) destinationSet.add(lp.delivery_location_code);
      if (lp.port_of_discharge_code) destinationSet.add(lp.port_of_discharge_code);
    });

    const origins = [...originSet].sort();
    const destinations = [...destinationSet].sort();
    const portsOfLoading = [...new Set(lanePairs.map(lp => lp.port_of_loading_code).filter(Boolean))].sort();
    const portsOfDischarge = [...new Set(lanePairs.map(lp => lp.port_of_discharge_code).filter(Boolean))].sort();
    
    // Get unique IDs for lookups
    const transportModeIds = [...new Set(lanePairs.map(lp => lp.transport_mode_id).filter((id): id is string => Boolean(id)))];
    const containerTypeIds = [...new Set(lanePairs.map(lp => lp.container_type_id).filter((id): id is string => Boolean(id)))];
    const containerSizeIds = [...new Set(lanePairs.map(lp => lp.container_size_id).filter((id): id is string => Boolean(id)))];
    const serviceTypeIds = [...new Set(lanePairs.map(lp => lp.service_type_id).filter((id): id is string => Boolean(id)))];
    
    // Get rate cards to find vendor IDs (exclude rejected). Chunked + paged.
    const rateCardIds = [...new Set(lanePairs.map(lp => lp.rate_card_id))];
    const filterToday = new Date().toISOString().split('T')[0];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rateCards = await fetchByIdsChunkedPaged<any>(
      rateCardIds,
      (idChunk) =>
        client
          .from('rate_cards')
          .select('id, vendor_account_id, vendor_name, rate_card_name')
          .in('id', idChunk)
          .in('approval_status', ['submitted', 'pending_approval', 'approved'])
          .or(`effective_to.gte.${filterToday},effective_to.is.null`)
          .order('id', { ascending: true }),
    );

    // Populate rate card → vendor mapping for comparable-filter logic
    rateCards?.forEach(rc => {
      if (rc.vendor_account_id) rcToVendorMap.set(rc.id, rc.vendor_account_id);
    });

    // Get unique vendor IDs from rate cards
    const vendorIds = [...new Set(rateCards?.map(rc => rc.vendor_account_id).filter((id): id is string => Boolean(id)) || [])];
    
    // Fetch vendor accounts
    const { data: vendors } = await client
      .from('accounts')
      .select('id, name, picture_url')
      .in('id', vendorIds);
    
    // Get LSPs - combine vendor accounts and vendor names from rate cards
    const lspMap = new Map<string, { id: string; name: string; logo?: string }>();
    
    // Add vendors from accounts table
    vendors?.forEach(vendor => {
      lspMap.set(vendor.id, {
        id: vendor.id,
        name: vendor.name,
        logo: vendor.picture_url || undefined,
      });
    });
    
    // Add vendor info from rate cards for any we couldn't fetch via accounts table
    rateCards?.forEach(rc => {
      if (rc.vendor_account_id && !lspMap.has(rc.vendor_account_id)) {
        lspMap.set(rc.vendor_account_id, {
          id: rc.vendor_account_id,
          name: rc.vendor_name || rc.rate_card_name || 'Unknown Vendor',
          logo: undefined,
        });
      }
    });
    
    // Fetch reference data
    const [transportModes, containerTypes, containerSizes, serviceTypes] = await Promise.all([
      transportModeIds.length > 0 
        ? client.from('transport_modes').select('id, transport_mode').in('id', transportModeIds)
        : { data: [] },
      containerTypeIds.length > 0
        ? client.from('container_types').select('id, container_type').in('id', containerTypeIds)
        : { data: [] },
      containerSizeIds.length > 0
        ? client.from('container_sizes').select('id, size_code').in('id', containerSizeIds)
        : { data: [] },
      serviceTypeIds.length > 0
        ? client.from('service_types').select('id, service_type').in('id', serviceTypeIds)
        : { data: [] },
    ]);
    
    // Only show filter options where 2+ distinct vendors have matching lane pairs
    // This prevents users from selecting combinations with no comparison possible
    type LanePairRow = NonNullable<typeof lanePairs>[0];
    function vendorsForValue(extractor: (lp: LanePairRow) => string | null): Set<string> {
      const vendorsByValue = new Map<string, Set<string>>();
      for (const lp of lanePairs!) {
        const val = extractor(lp);
        if (!val) continue;
        const vendor = rcToVendorMap.get(lp.rate_card_id);
        if (!vendor) continue;
        if (!vendorsByValue.has(val)) vendorsByValue.set(val, new Set());
        vendorsByValue.get(val)!.add(vendor);
      }
      const comparable = new Set<string>();
      for (const [val, vendors] of vendorsByValue) {
        if (vendors.size >= 2) comparable.add(val);
      }
      return comparable;
    }

    const comparableOrigins = vendorsForValue(lp => lp.origin_location_code || lp.port_of_loading_code);
    const comparableDestinations = vendorsForValue(lp => lp.delivery_location_code || lp.port_of_discharge_code);
    const comparablePOL = vendorsForValue(lp => lp.port_of_loading_code);
    const comparablePOD = vendorsForValue(lp => lp.port_of_discharge_code);

    function vendorsForId(field: 'transport_mode_id' | 'container_type_id' | 'container_size_id' | 'service_type_id'): Set<string> {
      return vendorsForValue(lp => lp[field]);
    }
    const comparableTransportModes = vendorsForId('transport_mode_id');
    const comparableContainerTypes = vendorsForId('container_type_id');
    const comparableContainerSizes = vendorsForId('container_size_id');
    const comparableServiceTypes = vendorsForId('service_type_id');

    const filteredOrigins = origins.filter(o => comparableOrigins.has(o));
    const filteredDestinations = destinations.filter(d => comparableDestinations.has(d));

    return {
      origins: filteredOrigins,
      portsOfLoading: portsOfLoading.filter(p => comparablePOL.has(p)),
      portsOfDischarge: portsOfDischarge.filter(p => comparablePOD.has(p)),
      destinations: filteredDestinations,
      transportModes: (transportModes.data || [])
        .filter(tm => comparableTransportModes.has(tm.id))
        .map(tm => ({ id: tm.id, name: tm.transport_mode })),
      containerTypes: (containerTypes.data || [])
        .filter(ct => comparableContainerTypes.has(ct.id))
        .map(ct => ({ id: ct.id, name: ct.container_type })),
      containerSizes: (containerSizes.data || [])
        .filter(cs => comparableContainerSizes.has(cs.id))
        .map(cs => ({ id: cs.id, name: cs.size_code })),
      serviceTypes: (serviceTypes.data || [])
        .filter(st => comparableServiceTypes.has(st.id))
        .map(st => ({ id: st.id, name: st.service_type })),
      lsps: Array.from(lspMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
    };

  } catch (error) {
    console.error('[getFilterOptions] failed:', {
      ...describeError(error),
      pgError: (error as { pgError?: unknown }).pgError,
    });
    return {
      origins: [],
      portsOfLoading: [],
      portsOfDischarge: [],
      destinations: [],
      transportModes: [],
      containerTypes: [],
      containerSizes: [],
      serviceTypes: [],
      lsps: [],
    };
  }
}

export interface SelectableRateCard {
  id: string;
  rate_card_name: string;
  vendor_account_id: string | null;
  vendor_name: string | null;
  approval_status: string;
  effective_from: string | null;
  effective_to: string | null;
  lane_pair_count: number;
}

export async function getSelectableRateCards(
  accountId: string,
): Promise<SelectableRateCard[]> {
  const client = getSupabaseServerClient();

  try {
    const allIds = await getAccessibleRateCardIds(accountId);

    if (allIds.length === 0) return [];

    // Chunked + paged: a large accessible set (hundreds of cards) made a single
    // `.in('id', allIds)` overflow the request URL and return nothing, so the
    // card selector rendered empty. Sort by vendor_name in JS after merging.
    const selectableToday = new Date().toISOString().split('T')[0];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rateCards = (await fetchByIdsChunkedPaged<any>(
      allIds,
      (idChunk) =>
        client
          .from('rate_cards')
          .select('id, rate_card_name, vendor_account_id, vendor_name, approval_status, effective_from, effective_to')
          .in('id', idChunk)
          .in('approval_status', ['submitted', 'pending_approval', 'approved'])
          .or(`effective_to.gte.${selectableToday},effective_to.is.null`)
          .order('id', { ascending: true }),
    )).sort((a, b) => (a.vendor_name ?? '').localeCompare(b.vendor_name ?? ''));

    if (rateCards.length === 0) return [];

    // Get vendor names for cards that have vendor_account_id but no vendor_name
    const vendorIds = [...new Set(rateCards.map(rc => rc.vendor_account_id).filter(Boolean))];
    const { data: vendors } = await client
      .from('accounts')
      .select('id, name')
      .in('id', vendorIds as string[]);

    const vendorMap = new Map(vendors?.map(v => [v.id, v.name]) || []);

    // Get lane pair counts (chunked + paged so many cards / >1000 lane pairs
    // are not truncated).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const lanePairCounts = await fetchByIdsChunkedPaged<any>(
      rateCards.map(rc => rc.id),
      (idChunk) =>
        client
          .from('rate_card_lane_pairs')
          .select('id, rate_card_id')
          .in('rate_card_id', idChunk)
          .order('id', { ascending: true }),
    );

    const countMap = new Map<string, number>();
    lanePairCounts?.forEach(lp => {
      countMap.set(lp.rate_card_id, (countMap.get(lp.rate_card_id) || 0) + 1);
    });

    return rateCards.map(rc => ({
      id: rc.id,
      rate_card_name: rc.rate_card_name ?? 'Rate Card',
      vendor_account_id: rc.vendor_account_id,
      vendor_name: rc.vendor_name || vendorMap.get(rc.vendor_account_id ?? '') || 'Unknown',
      approval_status: rc.approval_status ?? 'submitted',
      effective_from: rc.effective_from,
      effective_to: rc.effective_to,
      lane_pair_count: countMap.get(rc.id) || 0,
    }));
  } catch (error) {
    console.error('[getSelectableRateCards] failed — card selector will be empty:', {
      ...describeError(error),
      pgError: (error as { pgError?: unknown }).pgError,
    });
    return [];
  }
}

export async function getFilteredLanePairs(
  accountId: string,
  filters: Record<string, string>,
  selectedRateCardIds?: string[]
): Promise<FilteredLanePair[]> {
  // TRZ-314: a server action any browser can call. Signed in and a member of the account, before ExchangeRateService
  // may refresh the shared exchange_rates cache through the service-role client; the cards are read through the
  // caller's own session.
  await assertAccountAccess(accountId);

  const client = getSupabaseServerClient();

  try {
    let allRateCardIds = await getAccessibleRateCardIds(accountId);

    // Apply LSP filter if provided
    if (filters.lsp && allRateCardIds.length > 0) {
      const { data: lspFiltered } = await client
        .from('rate_cards')
        .select('id')
        .in('id', allRateCardIds)
        .eq('vendor_account_id', filters.lsp);

      allRateCardIds = lspFiltered?.map(rc => rc.id) || [];
    }

    // If specific rate cards are selected, filter to only those
    if (selectedRateCardIds && selectedRateCardIds.length > 0) {
      allRateCardIds = allRateCardIds.filter(id => selectedRateCardIds.includes(id));
    }

    if (allRateCardIds.length === 0) {
      return [];
    }

    // Apply the active location/transport/container filters to a lane-pairs
    // query. Extracted so the chunked+paged fetch below can re-apply them to
    // every id chunk (the query is otherwise the same each call).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const applyLaneFilters = (q: any) => {
      // Location filters - check both location codes and port codes
      if (filters.origin) {
        q = q.or(`origin_location_code.eq.${filterValue(filters.origin)},port_of_loading_code.eq.${filterValue(filters.origin)}`);
      }
      if (filters.portOfLoading) {
        q = q.eq('port_of_loading_code', filters.portOfLoading);
      }
      if (filters.portOfDischarge) {
        q = q.eq('port_of_discharge_code', filters.portOfDischarge);
      }
      if (filters.destination) {
        q = q.or(`delivery_location_code.eq.${filterValue(filters.destination)},port_of_discharge_code.eq.${filterValue(filters.destination)}`);
      }
      // Transport and container filters
      if (filters.transportMode) {
        q = q.eq('transport_mode_id', filters.transportMode);
      }
      if (filters.containerType) {
        q = q.eq('container_type_id', filters.containerType);
      }
      if (filters.containerSize) {
        q = q.eq('container_size_id', filters.containerSize);
      }
      if (filters.serviceType) {
        q = q.eq('service_type_id', filters.serviceType);
      }
      return q;
    };

    // Chunked + paged so an account with many lane pairs is never silently
    // truncated at the 1000-row cap (which dropped whole lanes from the
    // comparison). Errors bubble to the outer try/catch, which returns [].
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const lanePairs = await fetchByIdsChunkedPaged<any>(
      allRateCardIds,
      (idChunk) =>
        applyLaneFilters(
          client
            .from('rate_card_lane_pairs')
            .select(`
        id,
        rate_card_id,
        origin_location_code,
        port_of_loading_code,
        port_of_discharge_code,
        delivery_location_code,
        transport_mode_id,
        container_type_id,
        container_size_id,
        service_type_id
      `)
            .in('rate_card_id', idChunk),
        )
          .order('id', { ascending: true }),
      { label: 'filtered-lane-pairs' },
    );

    if (lanePairs.length === 0) {
      return [];
    }

    // Get rate cards separately (exclude rejected)
    const rateCardIds = [...new Set(lanePairs.map(lp => lp.rate_card_id))];
    const { data: rateCards, error: rateCardsError } = await client
      .from('rate_cards')
      .select('id, rate_card_id, rate_card_name, base_currency, vendor_account_id, vendor_name, approval_status')
      .in('id', rateCardIds)
      .in('approval_status', ['submitted', 'pending_approval', 'approved'])
      .or(`effective_to.gte.${new Date().toISOString().split('T')[0]},effective_to.is.null`);

    if (rateCardsError) {
      console.error('[getFilteredLanePairs] Error fetching rate cards:', rateCardsError);
      return [];
    }
    
    const rateCardMap = new Map(rateCards?.map(rc => [rc.id, rc]) || []);

    // Get vendor accounts - use vendor_name from rate_cards as fallback
    const vendorIds = [...new Set(rateCards?.map(rc => rc.vendor_account_id).filter((id): id is string => Boolean(id)) || [])];

    const { data: vendors, error: vendorsError } = await client
      .from('accounts')
      .select('id, name, picture_url')
      .in('id', vendorIds);
    
    // Create vendor map - if we can't access vendor accounts, use vendor_name from rate_cards
    const vendorMap = new Map();
    
    // First add any vendors we could fetch
    vendors?.forEach(v => {
      vendorMap.set(v.id, v);
    });
    
    // Then add vendor info from rate cards for any we couldn't fetch
    rateCards?.forEach(rc => {
      if (rc.vendor_account_id && !vendorMap.has(rc.vendor_account_id) && rc.vendor_name) {
        vendorMap.set(rc.vendor_account_id, {
          id: rc.vendor_account_id,
          name: rc.vendor_name,
          picture_url: null
        });
      }
    });
    
    // Get reference data for display
    const transportModeIds = [...new Set(lanePairs.map(lp => lp.transport_mode_id).filter((id): id is string => Boolean(id)))];
    const containerTypeIds = [...new Set(lanePairs.map(lp => lp.container_type_id).filter((id): id is string => Boolean(id)))];
    const containerSizeIds = [...new Set(lanePairs.map(lp => lp.container_size_id).filter((id): id is string => Boolean(id)))];
    const serviceTypeIds = [...new Set(lanePairs.map(lp => lp.service_type_id).filter((id): id is string => Boolean(id)))];
    
    const [transportModes, containerTypes, containerSizes, serviceTypes] = await Promise.all([
      transportModeIds.length > 0
        ? client.from('transport_modes').select('id, transport_mode').in('id', transportModeIds)
        : { data: [] },
      containerTypeIds.length > 0
        ? client.from('container_types').select('id, container_type').in('id', containerTypeIds)
        : { data: [] },
      containerSizeIds.length > 0
        ? client.from('container_sizes').select('id, size_code').in('id', containerSizeIds)
        : { data: [] },
      serviceTypeIds.length > 0
        ? client.from('service_types').select('id, service_type').in('id', serviceTypeIds)
        : { data: [] },
    ]);

    // Fetch charges chunked + paged so a big rate card (>1000 charges) is never
    // truncated at the row cap, which previously dropped its lanes' prices.
    const allLanePairIds = lanePairs.map((lp) => lp.id);
    const charges = {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      data: await fetchByIdsChunkedPaged<any>(
        allLanePairIds,
        (idChunk) =>
          client
            .from('rate_card_charges')
            .select('id, lane_pair_id, charge_amount, charge_currency, uom, base_currency_amount, exchange_rate_to_base')
            .in('lane_pair_id', idChunk)
            .order('id', { ascending: true }),
        { label: 'filtered-charges', idChunkSize: CHARGES_ID_CHUNK_SIZE },
      ),
    };

    // Create lookup maps
    const transportModeMap = new Map((transportModes.data || []).map(tm => [tm.id, tm]));
    const containerTypeMap = new Map((containerTypes.data || []).map(ct => [ct.id, ct]));
    const containerSizeMap = new Map((containerSizes.data || []).map(cs => [cs.id, cs]));
    const serviceTypeMap = new Map((serviceTypes.data || []).map(st => [st.id, st]));

    // Runtime exchange rate conversion for charges missing base_currency_amount
    const rcBaseCurrencyMap = new Map(rateCards?.map(rc => [rc.id, rc.base_currency || 'AUD']) || []);
    const lpToRcMap = new Map(lanePairs.map(lp => [lp.id, lp.rate_card_id]));

    const currenciesNeedingRates = new Set<string>();
    charges.data?.forEach(charge => {
      if (charge.base_currency_amount == null && charge.charge_currency) {
        const rcId = lpToRcMap.get(charge.lane_pair_id);
        const baseCurrency = rcId ? rcBaseCurrencyMap.get(rcId) : 'AUD';
        if (charge.charge_currency !== baseCurrency) {
          currenciesNeedingRates.add(charge.charge_currency);
        }
        if (baseCurrency && baseCurrency !== 'USD') {
          currenciesNeedingRates.add(baseCurrency);
        }
      }
    });

    const runtimeRates: Record<string, number> = { USD: 1 };
    if (currenciesNeedingRates.size > 0) {
      const currenciesToFetch = Array.from(currenciesNeedingRates);
      const exchangeService = new ExchangeRateService();
      const fetchedRates = await exchangeService.getRates('USD', currenciesToFetch, undefined, accountId);
      Object.assign(runtimeRates, fetchedRates);
    }

    // Repair charges missing a base_currency_amount with a FRESH charge->base
    // cross-rate (same as the rate-card detail page's fillMissingBaseCurrencyAmounts).
    // The stored exchange_rate_to_base is unreliable on some uploads — it can hold
    // a charge->USD rate instead of charge->base — so it is only a last-resort fallback.
    charges.data?.forEach(charge => {
      if (charge.base_currency_amount == null && charge.charge_amount != null) {
        const rcId = lpToRcMap.get(charge.lane_pair_id);
        const baseCurrency = rcId ? (rcBaseCurrencyMap.get(rcId) || 'AUD') : 'AUD';

        if (charge.charge_currency === baseCurrency || !charge.charge_currency) {
          charge.base_currency_amount = charge.charge_amount;
        } else {
          const fromUsdRate = runtimeRates[charge.charge_currency];
          const toUsdRate = runtimeRates[baseCurrency] ?? 1;
          if (fromUsdRate) {
            const crossRate = toUsdRate / fromUsdRate;
            charge.base_currency_amount = Math.round(Number(charge.charge_amount) * crossRate * 100) / 100;
            charge.exchange_rate_to_base = crossRate;
          } else if (charge.exchange_rate_to_base && charge.exchange_rate_to_base !== 1) {
            // Last resort only: stored rate (may be charge->USD, not charge->base).
            charge.base_currency_amount = Math.round(Number(charge.charge_amount) * charge.exchange_rate_to_base * 100) / 100;
          } else {
            charge.base_currency_amount = charge.charge_amount;
          }
        }
      }
    });

    // Group charges by lane pair
    const chargesMap = new Map<string, any[]>();
    charges.data?.forEach(charge => {
      if (!chargesMap.has(charge.lane_pair_id)) {
        chargesMap.set(charge.lane_pair_id, []);
      }
      chargesMap.get(charge.lane_pair_id)!.push(charge);
    });

    // Group by unique lane combination
    const laneMap = new Map<string, FilteredLanePair>();
    
    lanePairs.forEach(lp => {
      // Get rate card
      const rateCard = rateCardMap.get(lp.rate_card_id);
      if (!rateCard) {
        return;
      }

      // Get vendor account - use fallback if not accessible via RLS
      const vendorAccount = vendorMap.get(rateCard.vendor_account_id) || {
        id: rateCard.vendor_account_id || 'unknown',
        name: rateCard.vendor_name || rateCard.rate_card_name || 'Unknown Vendor',
        picture_url: null,
      };

      // Determine origin and destination from available fields
      const origin = lp.origin_location_code || lp.port_of_loading_code;
      const destination = lp.delivery_location_code || lp.port_of_discharge_code;

      // Skip lanes without any origin or destination
      if (!origin || !destination) {
        return;
      }
      
      // Create unique key for the lane
      const laneKey = [
        origin,
        lp.port_of_loading_code || '',
        lp.port_of_discharge_code || '',
        destination,
        lp.transport_mode_id || '',
        lp.container_type_id || '',
        lp.container_size_id || '',
        lp.service_type_id || '',
      ].join('-');
      
      // Get or create lane
      let lane = laneMap.get(laneKey);
      if (!lane) {
        const transportMode = lp.transport_mode_id ? transportModeMap.get(lp.transport_mode_id) : undefined;
        const containerType = lp.container_type_id ? containerTypeMap.get(lp.container_type_id) : undefined;
        const containerSize = lp.container_size_id ? containerSizeMap.get(lp.container_size_id) : undefined;
        const serviceType = lp.service_type_id ? serviceTypeMap.get(lp.service_type_id) : undefined;
        
        lane = {
          id: laneKey,
          origin: origin,
          portOfLoading: lp.port_of_loading_code,
          portOfDischarge: lp.port_of_discharge_code,
          destination: destination,
          transportMode: transportMode ? {
            id: transportMode.id,
            name: transportMode.transport_mode,
          } : undefined,
          containerType: containerType ? {
            id: containerType.id,
            name: containerType.container_type,
          } : undefined,
          containerSize: containerSize ? {
            id: containerSize.id,
            name: containerSize.size_code,
          } : undefined,
          serviceType: serviceType ? {
            id: serviceType.id,
            name: serviceType.service_type,
          } : undefined,
          rateCards: [],
        };
        laneMap.set(laneKey, lane);
      }
      
      // Add rate card to lane (skip zero-value entries — no real charges)
      const laneCharges = chargesMap.get(lp.id) || [];
      const totalCharge = laneCharges.reduce((sum, c) => sum + Number(c.base_currency_amount ?? c.charge_amount ?? 0), 0);

      if (totalCharge <= 0) return;

      lane.rateCards.push({
        id: rateCard.id,
        rate_card_id: rateCard.rate_card_id,
        rate_card_name: rateCard.rate_card_name ?? '',
        lanePairId: lp.id,
        lsp: {
          id: vendorAccount.id,
          name: vendorAccount.name,
          logo: vendorAccount.picture_url || undefined,
        },
        totalCharge,
        currency: rateCard.base_currency ?? '',
        chargeCount: laneCharges.length,
        approvalStatus: rateCard.approval_status ?? undefined,
        charges: laneCharges.map((c) => ({
          charge_amount: Number(c.charge_amount ?? 0),
          charge_currency: c.charge_currency ?? null,
          base_currency_amount:
            c.base_currency_amount != null ? Number(c.base_currency_amount) : null,
          exchange_rate_to_base:
            c.exchange_rate_to_base != null ? Number(c.exchange_rate_to_base) : null,
          uom: c.uom ?? null,
        })),
      });
    });

    // Label variants when same vendor appears multiple times on a lane
    laneMap.forEach(lane => {
      const vendorCounts = new Map<string, number>();
      lane.rateCards.forEach(rc => {
        const key = `${rc.lsp.id}-${rc.id}`;
        vendorCounts.set(key, (vendorCounts.get(key) || 0) + 1);
      });
      // Only label if there are duplicates
      const vendorIndex = new Map<string, number>();
      lane.rateCards.forEach(rc => {
        const key = `${rc.lsp.id}-${rc.id}`;
        if ((vendorCounts.get(key) || 0) > 1) {
          const idx = (vendorIndex.get(key) || 0) + 1;
          vendorIndex.set(key, idx);
          rc.variant = idx;
        }
      });
    });

    // Dedup duplicate lane pairs from the same rate card (e.g. CSV with repeated rows)
    // Key by rate_card_id so different rate cards from the same vendor both survive
    laneMap.forEach(lane => {
      const bestPerRateCard = new Map<string, (typeof lane.rateCards)[0]>();
      for (const rc of lane.rateCards) {
        const existing = bestPerRateCard.get(rc.id);
        if (!existing || rc.totalCharge < existing.totalCharge) {
          bestPerRateCard.set(rc.id, rc);
        }
      }
      lane.rateCards = Array.from(bestPerRateCard.values());
    });

    // Convert to array and separate comparable vs non-comparable lanes
    const allLanes = Array.from(laneMap.values())
      .sort((a, b) => {
        // Sort by origin, then destination
        const aOrigin = a.origin || '';
        const bOrigin = b.origin || '';
        const aDestination = a.destination || '';
        const bDestination = b.destination || '';
        
        const originCompare = aOrigin.localeCompare(bOrigin);
        if (originCompare !== 0) return originCompare;
        return aDestination.localeCompare(bDestination);
      });
    
    // Sort rate cards within each lane by total charge
    allLanes.forEach(lane => {
      lane.rateCards.sort((a, b) => a.totalCharge - b.totalCharge);
    });

    return allLanes;

  } catch (error) {
    console.error('[getFilteredLanePairs] failed — comparison returned empty:', {
      ...describeError(error),
      pgError: (error as { pgError?: unknown }).pgError,
      label: (error as { label?: string }).label,
      selectedRateCardCount: selectedRateCardIds?.length,
      accountId,
    });
    return [];
  }
}
