'use server';

import { filterUuid } from '~/lib/postgrest-filter';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { ExchangeRateService } from './exchange-rate-service';
import { fetchByIdsChunkedPaged, describeError, CHARGES_ID_CHUNK_SIZE } from './comparison-fetch';
import { assertAccountAccess } from '~/lib/server/assert-access';

export interface ComparableRateCard {
  rate_card_id: string;
  rate_card_name: string;
  lsp_id: string;
  lsp_name: string;
  lsp_logo?: string;
  base_currency: string;
  effective_from: string;
  effective_to?: string;
  lane_pairs: Array<{
    origin_location_code: string;
    delivery_location_code: string;
    container_type_id?: string;
    container_size_id?: string;
    transport_mode_id?: string;
    service_type_id?: string;
    charges: Array<{
      charge_code_id: string;
      charge_code_name?: string;
      charge_amount: number;
      base_currency_amount?: number | null;
      currency_id: string;
    }>;
  }>;
}

export interface LaneComparison {
  origin_location_code: string;
  delivery_location_code: string;
  container_type_id?: string;
  container_size_id?: string;
  transport_mode_id?: string;
  service_type_id?: string;
  base_currency?: string;
  rate_cards: Array<{
    rate_card_id: string;
    rate_card_name: string;
    lsp_id: string;
    lsp_name: string;
    lsp_logo?: string;
    total_charge: number;
    currency: string;
    carrier_name?: string;
    // Add lane-specific details for this rate card
    container_type?: string;
    container_size?: string;
    transport_mode?: string;
    service_type?: string;
    charges_breakdown: Array<{
      charge_code_id: string;
      charge_code_name?: string;
      charge_amount: number;
      charge_currency?: string;
      charge_segment?: string;
      base_currency_amount?: number | null;
      exchange_rate_to_base?: number | null;
      uom?: string | null;
    }>;
  }>;
}

// Get rate cards that can be compared (same lanes)
export async function getComparableRateCards(
  accountId: string,
  selectedRateCardIds?: string[]
): Promise<{ lanes: LaneComparison[] }> {
  // TRZ-314: a server action any browser can call. Signed in and a member of the account, before ExchangeRateService
  // may refresh the shared exchange_rates cache through the service-role client; the cards are read through the
  // caller's own session.
  await assertAccountAccess(accountId);

  const client = getSupabaseServerClient();

  try {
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
      return { lanes: [] };
    }

    // If specific rate cards are selected, we'll use them to find lanes
    // But we'll compare against ALL assigned rate cards
    const idsToQuery = selectedRateCardIds && selectedRateCardIds.length > 0
      ? allAssignedIds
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
      return { lanes: [] };
    }

    // Get vendor accounts separately
    const vendorIds = [...new Set(rateCards.map(rc => rc.vendor_account_id).filter((id): id is string => Boolean(id)))];
    const { data: vendors } = await client
      .from('accounts')
      .select('id, name, picture_url')
      .in('id', vendorIds);

    const vendorMap = new Map(vendors?.map(v => [v.id, v]) || []);

    // Get lane pairs separately. Chunked + paged so an account with many lane
    // pairs is never silently truncated at the 1000-row cap.
    const laneRateCardIds = rateCards.map((rc) => rc.id);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const lanePairs = await fetchByIdsChunkedPaged<any>(
      laneRateCardIds,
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
        )
      `)
          .in('rate_card_id', idChunk)
          .order('id', { ascending: true }),
      { label: 'comparable-lane-pairs' },
    );

    // Helper function to create lane key based on populated fields and rate card attributes
    function createLaneKey(lane: any, rateCard: any): string {
      const origin = lane.origin_location_code || lane.port_of_loading_code || '';
      const destination = lane.delivery_location_code || lane.port_of_discharge_code || '';

      // Include container, transport, and service type attributes for precise matching
      // This ensures we only compare like-for-like (e.g., sea vs sea, air vs air, same container types)
      return [
        origin,
        destination,
        lane.container_type_id || '',
        lane.container_size_id || '',
        lane.transport_mode_id || '', // Sea, Air, Rail, Road
        lane.service_type_id || ''    // FCL, LCL, Express, etc.
      ].join('-');
    }

    // Narrow the (expensive, heavily-chunked) charges fetch to only the lane
    // pairs that can possibly survive the "matchesSelected" filter below. When
    // specific cards are selected, only lanes whose key matches one of the
    // SELECTED cards' own lanes ever make it into the output — every other
    // lane's charges are fetched today and then discarded unread. Skipping
    // their fetch entirely doesn't change the result, it just stops paying
    // for data nobody sees. Falls back to the full set when nothing is
    // selected (unchanged "compare everything" behaviour).
    let lanePairIdsForCharges = lanePairs.map((lp) => lp.id);

    if (selectedRateCardIds && selectedRateCardIds.length > 0) {
      const selectedLaneKeysForCharges = new Set(
        lanePairs
          .filter((lp) => selectedRateCardIds.includes(lp.rate_card_id))
          .map((lp) => createLaneKey(lp, null)),
      );

      if (selectedLaneKeysForCharges.size > 0) {
        lanePairIdsForCharges = lanePairs
          .filter((lp) => selectedLaneKeysForCharges.has(createLaneKey(lp, null)))
          .map((lp) => lp.id);
      }
    }

    // Fetch charges chunked + paged. A single big rate card can exceed 1000
    // charges (the previous per-card batch still truncated those), so we page
    // every chunk until exhausted.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const charges = await fetchByIdsChunkedPaged<any>(
      lanePairIdsForCharges,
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
      { label: 'comparable-charges', idChunkSize: CHARGES_ID_CHUNK_SIZE },
    );

    // Runtime exchange rate conversion for charges missing base_currency_amount
    // Build a map of rate_card_id → base_currency for cross-rate computation
    const rcBaseCurrencyMap = new Map(rateCards.map(rc => [rc.id, rc.base_currency || 'AUD']));
    // Build lane_pair_id → rate_card_id map
    const lpToRcMap = new Map(lanePairs?.map(lp => [lp.id, lp.rate_card_id]) || []);

    // Collect unique currencies that need conversion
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

    // Fetch exchange rates if needed (use account custom rates if available)
    const runtimeRates: Record<string, number> = { USD: 1 };
    if (currenciesNeedingRates.size > 0) {
      const currenciesToFetch = Array.from(currenciesNeedingRates);
      const exchangeService = new ExchangeRateService();
      const fetchedRates = await exchangeService.getRates('USD', currenciesToFetch, undefined, accountId);
      Object.assign(runtimeRates, fetchedRates);
    }

    // Apply conversion to charges missing base_currency_amount
    // Repair charges missing a base_currency_amount with a FRESH charge->base
    // cross-rate (same as the rate-card detail page's fillMissingBaseCurrencyAmounts).
    // The stored exchange_rate_to_base is unreliable on some uploads — it can hold
    // a charge->USD rate instead of charge->base — so it is only a last-resort fallback.
    charges?.forEach(charge => {
      if (charge.base_currency_amount == null && charge.charge_amount != null) {
        const rcId = lpToRcMap.get(charge.lane_pair_id);
        const baseCurrency = rcId ? (rcBaseCurrencyMap.get(rcId) || 'AUD') : 'AUD';

        if (charge.charge_currency === baseCurrency || !charge.charge_currency) {
          // Same currency — base amount equals charge amount
          charge.base_currency_amount = charge.charge_amount;
        } else {
          // Fresh charge->base cross-rate first (matches the detail page).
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
            // Can't convert — leave as charge_amount (best effort)
            charge.base_currency_amount = charge.charge_amount;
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

    // If specific rate cards are selected, first find their lanes
    const selectedLaneKeys = new Set<string>();
    if (selectedRateCardIds && selectedRateCardIds.length > 0) {
      // Find lanes from the selected rate cards
      reconstructedRateCards
        .filter(rc => selectedRateCardIds.includes(rc.id))
        .forEach(rc => {
          rc.lane_pairs?.forEach(lane => {
            // Create lane key based on lane type (DTD, PTP, PTD, DTP) and rate card attributes
            const laneKey = createLaneKey(lane, rc);
            selectedLaneKeys.add(laneKey);
          });
        });
    }

    // Determine a common base currency across rate cards (use the first one or 'AUD' as fallback)
    const commonBaseCurrency = rateCards[0]?.base_currency || 'AUD';

    // Group by unique lane combinations
    const laneMap = new Map<string, LaneComparison>();

    reconstructedRateCards.forEach(rc => {
      if (!rc.vendor_account || !rc.lane_pairs) return;

      rc.lane_pairs.forEach(lane => {
        // Create comprehensive lane key that handles all lane types
        const laneKey = createLaneKey(lane, rc);

        // If specific rate cards are selected, check if this lane matches any selected lanes
        if (selectedRateCardIds && selectedRateCardIds.length > 0 && selectedLaneKeys.size > 0) {
          const matchesSelected = selectedLaneKeys.has(laneKey);

          if (!matchesSelected) {
            return;
          }
        }

        // Calculate total charge using base_currency_amount when available for accurate comparison
        // Note: PostgreSQL numeric columns may arrive as strings via PostgREST, so explicit Number() is required
        const totalCharge = lane.charges?.reduce((sum: number, charge: any) => {
          const effectiveAmount = Number(charge.base_currency_amount ?? charge.charge_amount ?? 0);
          return sum + effectiveAmount;
        }, 0) || 0;

        // Get or create lane comparison using comprehensive key
        let laneComparison = laneMap.get(laneKey);
        if (!laneComparison) {
          // Determine display names based on lane type
          const origin = lane.origin_location_code || lane.port_of_loading_code || 'N/A';
          const destination = lane.delivery_location_code || lane.port_of_discharge_code || 'N/A';

          laneComparison = {
            origin_location_code: origin,
            delivery_location_code: destination,
            container_type_id: lane.container_type_id ?? undefined,
            container_size_id: lane.container_size_id ?? undefined,
            transport_mode_id: lane.transport_mode_id ?? undefined,
            service_type_id: lane.service_type_id ?? undefined,
            base_currency: commonBaseCurrency,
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

    // Dedup same vendor with different carriers — keep only lowest-cost carrier per vendor per lane
    laneMap.forEach(lane => {
      const bestPerVendor = new Map<string, (typeof lane.rate_cards)[0]>();
      for (const rc of lane.rate_cards) {
        const existing = bestPerVendor.get(rc.lsp_id);
        if (!existing || rc.total_charge < existing.total_charge) {
          bestPerVendor.set(rc.lsp_id, rc);
        }
      }
      lane.rate_cards = Array.from(bestPerVendor.values());
    });

    // Convert to array and filter to only lanes with multiple rate cards
    // When specific cards are selected, we need at least 2 rate cards to compare
    const comparableLanes = Array.from(laneMap.values())
      .filter(lane => {
        // Always need at least 2 rate cards for comparison
        return lane.rate_cards.length > 1;
      })
      .sort((a, b) => {
        // Sort by origin, then destination
        const originCompare = a.origin_location_code.localeCompare(b.origin_location_code);
        if (originCompare !== 0) return originCompare;
        return a.delivery_location_code.localeCompare(b.delivery_location_code);
      });

    // Sort rate cards within each lane by total charge (lowest first)
    comparableLanes.forEach(lane => {
      lane.rate_cards.sort((a, b) => a.total_charge - b.total_charge);
    });

    return { lanes: comparableLanes };

  } catch (error) {
    console.error('[getComparableRateCards] failed:', {
      ...describeError(error),
      pgError: (error as { pgError?: unknown }).pgError,
      label: (error as { label?: string }).label,
    });
    return { lanes: [] };
  }
}
