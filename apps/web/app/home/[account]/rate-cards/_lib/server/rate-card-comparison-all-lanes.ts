'use server';

import { filterUuid } from '~/lib/postgrest-filter';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { ExchangeRateService } from './exchange-rate-service';
import {
  getComparisonCurrencyData,
  type ComparisonCurrencyOption,
} from './comparison-currency';
import { LaneComparison } from './rate-card-comparison';
import { fetchByIdsChunkedPaged, describeError, CHARGES_ID_CHUNK_SIZE } from './comparison-fetch';
import { assertAccountAccess } from '~/lib/server/assert-access';

export interface ExchangeRateInfo {
  from_currency: string;
  to_currency: string;
  rate: number;
}

export interface RateCardWithAllLanes {
  comparableLanes: LaneComparison[];
  referenceOnlyLanes: LaneComparison[];
  totalLanes: number;
  totalRateCards: number;
  exchangeRates: ExchangeRateInfo[];
  baseCurrency: string;
  /** Currency master list for the comparison-currency selector. */
  currencies: ComparisonCurrencyOption[];
  /** USD-pivot rate map ("1 USD = usdRates[code]"); drives client-side conversion. */
  usdRates: Record<string, number>;
  /** Default comparison currency (platform/account base). */
  accountBaseCurrency: string;
}

/**
 * Get all rate cards including reference-only lanes (single rate card per lane)
 * This is an enhanced version that shows both comparable and non-comparable lanes
 */
export async function getAllRateCardsWithLanes(
  accountId: string,
  selectedRateCardIds?: string[],
  selectedLaneIds?: string[]
): Promise<RateCardWithAllLanes> {
  // TRZ-314: a server action any browser can call. Signed in and a member of the account, before ExchangeRateService
  // may refresh the shared exchange_rates cache through the service-role client; the cards are read through the
  // caller's own session.
  await assertAccountAccess(accountId);

  const client = getSupabaseServerClient();

  try {
    // Currency master + USD-pivot rates for the comparison-currency selector/conversion.
    const currencyData = await getComparisonCurrencyData(accountId);

    // Get user's accounts
    const { data: { user } } = await client.auth.getUser();
    const { data: personalAccount } = await client
      .from('accounts')
      .select('id')
      .eq('primary_owner_user_id', user?.id || '')
      .eq('is_personal_account', true)
      .single();
    
    // Get assigned rate cards (LSP-submitted cards assigned to this customer)
    const { data: allAssignments } = await client
      .from('rate_card_customer_assignments')
      .select('rate_card_id')
      .or(`customer_account_id.eq.${filterUuid(accountId)}${personalAccount ? `,customer_account_id.eq.${personalAccount.id}` : ''}`)
      .eq('is_active', true);

    const assignedIds = allAssignments?.map(a => a.rate_card_id) || [];

    // Also include vendor-uploaded rate cards that belong to this account
    const { data: vendorRateCards } = await client
      .from('rate_cards')
      .select('id')
      .eq('account_id', accountId)
      .not('vendor_relationship_id', 'is', null)
      .in('approval_status', ['submitted', 'pending_approval', 'approved']);

    const vendorUploadedIds = vendorRateCards?.map(rc => rc.id) || [];
    const allAssignedIds = [...new Set([...assignedIds, ...vendorUploadedIds])];

    if (allAssignedIds.length === 0) {
      return {
        comparableLanes: [],
        referenceOnlyLanes: [],
        totalLanes: 0,
        totalRateCards: 0,
        exchangeRates: [],
        baseCurrency: currencyData.accountBaseCurrency,
        currencies: currencyData.currencies,
        usdRates: currencyData.usdRates,
        accountBaseCurrency: currencyData.accountBaseCurrency,
      };
    }

    // Use all assigned IDs for querying
    const idsToQuery = selectedRateCardIds && selectedRateCardIds.length > 0
      ? allAssignedIds.filter(id => selectedRateCardIds.includes(id))
      : allAssignedIds;
    
    // Get rate cards with their lane pairs and charges
    const { data: rateCards, error: rateCardsError } = await client
      .from('rate_cards')
      .select(`
        id,
        rate_card_id,
        rate_card_name,
        base_currency,
        effective_from,
        effective_to,
        vendor_account_id
      `)
      .in('id', idsToQuery)
      .in('approval_status', ['submitted', 'pending_approval', 'approved'])
      .or(`effective_to.gte.${new Date().toISOString().split('T')[0]},effective_to.is.null`);

    if (!rateCards || rateCards.length === 0) {
      return {
        comparableLanes: [],
        referenceOnlyLanes: [],
        totalLanes: 0,
        totalRateCards: 0,
        exchangeRates: [],
        baseCurrency: currencyData.accountBaseCurrency,
        currencies: currencyData.currencies,
        usdRates: currencyData.usdRates,
        accountBaseCurrency: currencyData.accountBaseCurrency,
      };
    }

    // Get vendor accounts separately
    const vendorIds = [...new Set(rateCards.map(rc => rc.vendor_account_id).filter((id): id is string => Boolean(id)))];
    const { data: vendors } = await client
      .from('accounts')
      .select('id, name, picture_url')
      .in('id', vendorIds);
    
    const vendorMap = new Map(vendors?.map(v => [v.id, v]) || []);
    
    // Get lane pairs separately. Chunked + paged so an account with many lane
    // pairs is never silently truncated at the 1000-row cap (which dropped
    // whole lanes/cards from the comparison).
    const rateCardIds = rateCards.map((rc) => rc.id);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const lanePairs = await fetchByIdsChunkedPaged<any>(
      rateCardIds,
      (idChunk) =>
        client
          .from('rate_card_lane_pairs')
          .select(`
        id,
        rate_card_id,
        origin_location_code,
        port_of_loading_code,
        delivery_location_code,
        port_of_discharge_code,
        container_type_id,
        container_size_id,
        transport_mode_id,
        service_type_id,
        carrier_id,
        container_type:container_types (
          id,
          container_type
        ),
        container_size:container_sizes (
          id,
          size_code
        ),
        transport_mode:transport_modes (
          id,
          transport_mode
        ),
        service_type:service_types (
          id,
          service_type
        ),
        carrier:carriers (
          id,
          carrier_name
        )
      `)
          .in('rate_card_id', idChunk)
          .order('id', { ascending: true }),
      { label: 'all-lanes-lane-pairs' },
    );
    
    // Fetch charges chunked + paged. A single big rate card can exceed 1000
    // charges (the previous per-card batch still truncated those), so we page
    // every chunk until exhausted.
    const allLanePairIds = lanePairs.map((lp) => lp.id);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const charges = await fetchByIdsChunkedPaged<any>(
      allLanePairIds,
      (idChunk) =>
        client
          .from('rate_card_charges')
          .select(`
            id,
            lane_pair_id,
            charge_code_id,
            charge_amount,
            charge_currency,
            charge_segment,
            uom,
            base_currency_amount,
            exchange_rate_to_base,
            charge_code:charge_codes (
              id,
              charge_code,
              charge_name
            )
          `)
          .in('lane_pair_id', idChunk)
          .order('id', { ascending: true }),
      { label: 'all-lanes-charges', idChunkSize: CHARGES_ID_CHUNK_SIZE },
    );

    // Runtime exchange rate conversion for charges missing base_currency_amount
    const rcBaseCurrencyMap = new Map(rateCards.map(rc => [rc.id, rc.base_currency || 'AUD']));
    const lpToRcMap = new Map(lanePairs?.map(lp => [lp.id, lp.rate_card_id]) || []);

    const currenciesNeedingRates = new Set<string>();
    charges?.forEach(charge => {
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
    charges?.forEach(charge => {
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
            charge.base_currency_amount = Math.round(charge.charge_amount * crossRate * 100) / 100;
            charge.exchange_rate_to_base = crossRate;
          } else if (charge.exchange_rate_to_base && charge.exchange_rate_to_base !== 1) {
            // Last resort only: stored rate (may be charge->USD, not charge->base).
            charge.base_currency_amount = Math.round(charge.charge_amount * charge.exchange_rate_to_base * 100) / 100;
          } else {
            charge.base_currency_amount = charge.charge_amount;
          }
        }
      }
    });

    // Collect exchange rates used for display
    const exchangeRatesUsed = new Map<string, ExchangeRateInfo>();
    charges?.forEach(charge => {
      if (charge.charge_currency && charge.exchange_rate_to_base && charge.exchange_rate_to_base !== 1) {
        const rcId = lpToRcMap.get(charge.lane_pair_id);
        const baseCurrency = rcId ? (rcBaseCurrencyMap.get(rcId) || 'AUD') : 'AUD';
        if (charge.charge_currency !== baseCurrency) {
          const key = `${charge.charge_currency}-${baseCurrency}`;
          if (!exchangeRatesUsed.has(key)) {
            exchangeRatesUsed.set(key, {
              from_currency: charge.charge_currency,
              to_currency: baseCurrency,
              rate: Math.round(charge.exchange_rate_to_base * 10000) / 10000,
            });
          }
        }
      }
    });

    // Group charges by lane pair
    const chargesMap = new Map();
    charges?.forEach(charge => {
      if (!chargesMap.has(charge.lane_pair_id)) {
        chargesMap.set(charge.lane_pair_id, []);
      }
      chargesMap.get(charge.lane_pair_id).push(charge);
    });

    // Reconstruct the data structure
    const reconstructedRateCards = rateCards.map(rc => ({
      ...rc,
      vendor_account: rc.vendor_account_id ? vendorMap.get(rc.vendor_account_id) : undefined,
      lane_pairs: lanePairs?.filter(lp => lp.rate_card_id === rc.id).map(lp => ({
        ...lp,
        charges: chargesMap.get(lp.id) || []
      })) || []
    }));
    
    // Helper function to create lane key
    // Lane key format must match rate-comparison-filters.ts createLaneKey
    function createLaneKey(lane: any): string {
      const origin = lane.origin_location_code || lane.port_of_loading_code || '';
      const destination = lane.delivery_location_code || lane.port_of_discharge_code || '';

      return [
        origin,
        lane.port_of_loading_code || '',
        lane.port_of_discharge_code || '',
        destination,
        lane.transport_mode_id || '',
        lane.container_type_id || '',
        lane.container_size_id || '',
        lane.service_type_id || ''
      ].join('-');
    }
    
    // Group by unique lane combinations
    const laneMap = new Map<string, LaneComparison>();
    
    reconstructedRateCards.forEach(rc => {
      if (!rc.vendor_account || !rc.lane_pairs) return;
      
      rc.lane_pairs.forEach(lane => {
        const laneKey = createLaneKey(lane);
        
        // Calculate total charge using base_currency_amount when available for accurate multi-currency comparison
        // Note: PostgreSQL numeric columns may arrive as strings via PostgREST, so explicit Number() is required
        const totalCharge = lane.charges?.reduce((sum: number, charge: any) => {
          const effectiveAmount = Number(charge.base_currency_amount ?? charge.charge_amount ?? 0);
          return sum + effectiveAmount;
        }, 0) || 0;
        
        // Get or create lane comparison
        let laneComparison = laneMap.get(laneKey);
        if (!laneComparison) {
          const origin = lane.origin_location_code || lane.port_of_loading_code || 'N/A';
          const destination = lane.delivery_location_code || lane.port_of_discharge_code || 'N/A';
          
          laneComparison = {
            origin_location_code: origin,
            delivery_location_code: destination,
            container_type_id: lane.container_type_id ?? undefined,
            container_size_id: lane.container_size_id ?? undefined,
            transport_mode_id: lane.transport_mode_id ?? undefined,
            service_type_id: lane.service_type_id ?? undefined,
            rate_cards: []
          };
          laneMap.set(laneKey, laneComparison!);
        }

        // Skip rate cards with zero or negative total — these have no real charges
        // (e.g. seed data with NULL base_currency_amount that couldn't be converted)
        if (totalCharge <= 0) return;

        // Deduplicate: skip if same vendor + same total already exists for this lane
        // This happens when (a) a lane has multiple carriers (e.g. MSCU/HDMU/ZIMU) creating
        // separate lane pairs with identical charges, or (b) a vendor has multiple rate card
        // records (template + customer copy) with the same charges
        const isDuplicate = laneComparison!.rate_cards.some(
          existing => existing.lsp_id === rc.vendor_account?.id
            && Math.abs(existing.total_charge - totalCharge) < 0.01
        );

        if (!isDuplicate) {
          laneComparison!.rate_cards.push({
            rate_card_id: rc.id,
            rate_card_name: rc.rate_card_name ?? '',
            lsp_id: rc.vendor_account?.id ?? '',
            lsp_name: rc.vendor_account?.name ?? '',
            lsp_logo: rc.vendor_account?.picture_url ?? undefined,
            total_charge: totalCharge,
            currency: rc.base_currency ?? '',
            carrier_name: lane.carrier?.carrier_name || undefined,
            container_type: lane.container_type?.container_type,
            container_size: lane.container_size?.size_code,
            transport_mode: lane.transport_mode?.transport_mode,
            service_type: lane.service_type?.service_type,
            charges_breakdown: lane.charges?.map((c: any) => ({
              charge_code_id: c.charge_code_id,
              charge_code_name: c.charge_code?.charge_name,
              charge_amount: c.charge_amount,
              charge_currency: c.charge_currency,
              charge_segment: c.charge_segment,
              base_currency_amount: c.base_currency_amount ?? null,
              exchange_rate_to_base: c.exchange_rate_to_base ?? null,
              uom: c.uom ?? null,
            })) || []
          });
        }
      });
    });
    
    // No vendor dedup — the user selects which rate cards to compare via the
    // RateCardSelector. All selected cards from the same vendor should appear
    // so users can compare different versions, statuses, or carrier options.

    // Filter by selected lane IDs if provided
    if (selectedLaneIds && selectedLaneIds.length > 0) {
      const selectedSet = new Set(selectedLaneIds);
      for (const [key] of laneMap) {
        if (!selectedSet.has(key)) {
          laneMap.delete(key);
        }
      }
    }

    // Convert to array and separate comparable from reference-only
    const allLanes = Array.from(laneMap.values());
    
    // Separate lanes with multiple rate cards (comparable) from single card lanes (reference)
    const comparableLanes = allLanes
      .filter(lane => lane.rate_cards.length > 1)
      .sort((a, b) => {
        const originCompare = a.origin_location_code.localeCompare(b.origin_location_code);
        if (originCompare !== 0) return originCompare;
        return a.delivery_location_code.localeCompare(b.delivery_location_code);
      });
    
    const referenceOnlyLanes = allLanes
      .filter(lane => lane.rate_cards.length === 1)
      .sort((a, b) => {
        const originCompare = a.origin_location_code.localeCompare(b.origin_location_code);
        if (originCompare !== 0) return originCompare;
        return a.delivery_location_code.localeCompare(b.delivery_location_code);
      });
    
    // Sort rate cards within each lane by total charge (lowest first)
    [...comparableLanes, ...referenceOnlyLanes].forEach(lane => {
      lane.rate_cards.sort((a, b) => a.total_charge - b.total_charge);
    });

    const totalRateCards = allLanes.reduce((sum, lane) => sum + lane.rate_cards.length, 0);

    const baseCurrency = rateCards[0]?.base_currency || 'AUD';

    return {
      comparableLanes,
      referenceOnlyLanes,
      totalLanes: allLanes.length,
      totalRateCards,
      exchangeRates: Array.from(exchangeRatesUsed.values()),
      baseCurrency,
      currencies: currencyData.currencies,
      usdRates: currencyData.usdRates,
      accountBaseCurrency: currencyData.accountBaseCurrency,
    };

  } catch (error) {
    console.error('[getAllRateCardsWithLanes] failed:', {
      ...describeError(error),
      pgError: (error as { pgError?: unknown }).pgError,
      label: (error as { label?: string }).label,
    });
    return {
      comparableLanes: [],
      referenceOnlyLanes: [],
      totalLanes: 0,
      totalRateCards: 0,
      exchangeRates: [],
      baseCurrency: 'AUD',
      currencies: [],
      usdRates: { USD: 1 },
      accountBaseCurrency: 'AUD',
    };
  }
}