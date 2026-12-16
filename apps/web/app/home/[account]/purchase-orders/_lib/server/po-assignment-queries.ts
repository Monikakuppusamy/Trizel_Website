import { filterContains, filterValue } from '~/lib/postgrest-filter';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

import type { PoAssignmentStatus } from './po-assignment-schemas';

/**
 * Queries powering the PO -> LSP assignment screens.
 *
 * Matching strategy (see feature design): the PO carries no UNLOCODE ports, only
 * a destination `country` (free text) and `po_type` (ex_china => origin China).
 * We therefore match candidate vendor lanes by ORIGIN COUNTRY + DESTINATION
 * COUNTRY, and surface every matching lane (code + human-readable name) so the
 * shipper can confirm the exact lane and compare transit time / rates / charges.
 */

// Common aliases seen in Lovisa PO `country` free-text -> ISO-3166 alpha-2.
const COUNTRY_ALIASES: Record<string, string> = {
  USA: 'US',
  UK: 'GB',
  UAE: 'AE',
  AU: 'AU',
};

export interface MatchedLaneOption {
  rate_card_id: string;
  rate_card_name: string;
  lane_pair_id: string;
  lsp_account_id: string;
  lsp_name: string;
  lsp_logo?: string | null;
  vendor_relationship_id: string | null;
  carrier_name?: string | null;
  service_scope?: string | null;
  transport_mode?: string | null;
  container_size?: string | null;
  origin_code: string;
  origin_label: string;
  destination_code: string;
  destination_label: string;
  origin_country_code?: string | null;
  destination_country_code?: string | null;
  transit_time_days: number | null;
  total_charge: number;
  currency: string;
  charges: Array<{
    name: string;
    amount: number;
    currency: string | null;
    segment?: string | null;
  }>;
}

export interface VendorMatchGroup {
  lsp_account_id: string;
  lsp_name: string;
  lsp_logo?: string | null;
  best_total: number;
  fastest_transit: number | null;
  options: MatchedLaneOption[];
}

export interface PoMatchResult {
  po: {
    id: string;
    po_number: string;
    store_name: string | null;
    country: string | null;
    po_type: 'ex_china' | 'local_pick';
    status: string;
  };
  derived: {
    originCountryCode: string | null;
    destinationCountryCodes: string[];
    destinationResolved: boolean;
  };
  groups: VendorMatchGroup[];
  currentAssignment: PoAssignmentSummary | null;
}

export interface PoAssignmentSummary {
  id: string;
  status: PoAssignmentStatus;
  lsp_account_id: string;
  lsp_name: string | null;
  rate_card_id: string | null;
  lane_pair_id: string | null;
  vendor_relationship_id: string | null;
  assigned_at: string;
  responded_at: string | null;
  decline_reason: string | null;
}

/** Resolve a free-text PO country to candidate country UUIDs. */
async function resolveCountryIds(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any,
  rawCountry: string | null,
): Promise<{ ids: string[]; codes: string[]; resolved: boolean }> {
  if (!rawCountry) return { ids: [], codes: [], resolved: false };

  const raw = rawCountry.trim();
  const alias = COUNTRY_ALIASES[raw.toUpperCase()];
  const codeGuess = alias ?? (raw.length === 2 ? raw.toUpperCase() : null);

  const { data } = await client
    .from('countries')
    .select('id, country_code, country_name')
    .or(
      [
        codeGuess ? `country_code.eq.${filterValue(codeGuess)}` : null,
        `country_name.ilike.${filterContains(raw)}`,
      ]
        .filter(Boolean)
        .join(','),
    );

  const rows = (data ?? []) as Array<{
    id: string;
    country_code: string;
    country_name: string;
  }>;

  return {
    ids: rows.map((r) => r.id),
    codes: rows.map((r) => r.country_code),
    resolved: rows.length > 0,
  };
}

/**
 * getMatchingVendorLanesForPo
 * Returns vendor (LSP) lane options whose approved rate cards cover the PO's
 * origin/destination country, grouped by vendor and sorted cheapest-first.
 */
export async function getMatchingVendorLanesForPo(
  poId: string,
  accountId: string,
): Promise<PoMatchResult> {
  // Authorize: the caller must be a member/owner of the shipper account.
  // Reads below use the admin client so the shipper can see rate cards uploaded
  // against their own vendor relationships — the shipper does not own those
  // rate_cards rows under RLS (the rate_cards_select policy only exposes vendor
  // cards via customer-assignment rows, which need not exist for assignment).
  // This membership gate is the authorization boundary.
  const rls = getSupabaseServerClient();
  const { data: canAccess } = await rls.rpc('has_role_on_account', {
    account_id: accountId,
  });

  if (!canAccess) {
    throw new Error('Not authorized for this account');
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const client = getSupabaseServerAdminClient() as any;

  // 1. Load the PO
  const { data: po, error: poError } = await client
    .from('purchase_orders')
    .select('id, po_number, store_name, country, po_type, status')
    .eq('id', poId)
    .eq('account_id', accountId)
    .single();

  if (poError || !po) throw new Error('Purchase order not found');

  // 2. Derive origin/destination country
  const originCountryCode = po.po_type === 'ex_china' ? 'CN' : null;
  const dest = await resolveCountryIds(client, po.country);

  const currentAssignment = await getPoAssignment(poId, accountId);

  // 3. Approved, latest, active, non-expired rate cards uploaded against a vendor
  //    relationship for this shipper account.
  const today = new Date().toISOString().split('T')[0];
  const { data: rateCards } = await client
    .from('rate_cards')
    .select(
      'id, rate_card_name, base_currency, vendor_account_id, vendor_relationship_id, carrier_id, effective_to',
    )
    .eq('account_id', accountId)
    .not('vendor_relationship_id', 'is', null)
    .eq('approval_status', 'approved')
    .eq('is_latest_version', true)
    .eq('is_active', true)
    .or(`effective_to.gte.${today},effective_to.is.null`);

  const cards = (rateCards ?? []) as Array<{
    id: string;
    rate_card_name: string | null;
    base_currency: string | null;
    vendor_account_id: string | null;
    vendor_relationship_id: string | null;
    carrier_id: string | null;
    effective_to: string | null;
  }>;

  if (cards.length === 0) {
    return {
      po,
      derived: {
        originCountryCode,
        destinationCountryCodes: dest.codes,
        destinationResolved: dest.resolved,
      },
      groups: [],
      currentAssignment,
    };
  }

  const cardIds = cards.map((c) => c.id);

  // 4. Lane pairs for those rate cards
  const { data: lanePairsRaw } = await client
    .from('rate_card_lane_pairs')
    .select(
      'id, rate_card_id, service_scope, origin_location_code, port_of_loading_code, port_of_discharge_code, delivery_location_code, carrier_id, transit_time_days, transport_mode_id, container_size_id, is_active',
    )
    .in('rate_card_id', cardIds);

  const lanePairs = (lanePairsRaw ?? []).filter(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (lp: any) => lp.is_active !== false,
  ) as Array<{
    id: string;
    rate_card_id: string;
    service_scope: string | null;
    origin_location_code: string | null;
    port_of_loading_code: string | null;
    port_of_discharge_code: string | null;
    delivery_location_code: string | null;
    carrier_id: string | null;
    transit_time_days: number | null;
    transport_mode_id: string | null;
    container_size_id: string | null;
  }>;

  if (lanePairs.length === 0) {
    return {
      po,
      derived: {
        originCountryCode,
        destinationCountryCodes: dest.codes,
        destinationResolved: dest.resolved,
      },
      groups: [],
      currentAssignment,
    };
  }

  // 5. Resolve location + lookup metadata in parallel
  const laneCodes = new Set<string>();
  lanePairs.forEach((lp) => {
    const o = lp.origin_location_code ?? lp.port_of_loading_code;
    const d = lp.delivery_location_code ?? lp.port_of_discharge_code;
    if (o) laneCodes.add(o);
    if (d) laneCodes.add(d);
  });

  const vendorIds = [
    ...new Set(cards.map((c) => c.vendor_account_id).filter(Boolean)),
  ] as string[];
  const carrierIds = [
    ...new Set(
      [...cards.map((c) => c.carrier_id), ...lanePairs.map((lp) => lp.carrier_id)].filter(
        Boolean,
      ),
    ),
  ] as string[];
  const transportModeIds = [
    ...new Set(lanePairs.map((lp) => lp.transport_mode_id).filter(Boolean)),
  ] as string[];
  const containerSizeIds = [
    ...new Set(lanePairs.map((lp) => lp.container_size_id).filter(Boolean)),
  ] as string[];

  const [locationsRes, vendorsRes, carriersRes, modesRes, sizesRes, chargesRes] =
    await Promise.all([
      client
        .from('locations')
        .select('location_code, description, city_name, country_id')
        .in('location_code', Array.from(laneCodes)),
      vendorIds.length
        ? client.from('accounts').select('id, name, picture_url').in('id', vendorIds)
        : Promise.resolve({ data: [] }),
      carrierIds.length
        ? client.from('carriers').select('id, carrier_name').in('id', carrierIds)
        : Promise.resolve({ data: [] }),
      transportModeIds.length
        ? client
            .from('transport_modes')
            .select('id, transport_mode')
            .in('id', transportModeIds)
        : Promise.resolve({ data: [] }),
      containerSizeIds.length
        ? client
            .from('container_sizes')
            .select('id, size_code')
            .in('id', containerSizeIds)
        : Promise.resolve({ data: [] }),
      // Charges, batched per rate card to stay under the PostgREST 1000-row cap
      Promise.all(
        chunk(
          lanePairs.map((lp) => lp.id),
          200,
        ).map((ids) =>
          client
            .from('rate_card_charges')
            .select(
              'lane_pair_id, charge_amount, charge_currency, charge_segment, base_currency_amount, charge_description, charge_code:charge_codes(charge_name)',
            )
            .in('lane_pair_id', ids),
        ),
      ),
    ]);

  // Country names for labels
  const locRows = (locationsRes.data ?? []) as Array<{
    location_code: string;
    description: string | null;
    city_name: string | null;
    country_id: string | null;
  }>;
  const countryIds = [
    ...new Set(locRows.map((l) => l.country_id).filter(Boolean)),
  ] as string[];
  const { data: countryRows } = countryIds.length
    ? await client
        .from('countries')
        .select('id, country_code, country_name')
        .in('id', countryIds)
    : { data: [] };

  const countryById = new Map(
    ((countryRows ?? []) as Array<{
      id: string;
      country_code: string;
      country_name: string;
    }>).map((c) => [c.id, c]),
  );
  const locByCode = new Map(locRows.map((l) => [l.location_code, l]));
  const vendorById = new Map(
    ((vendorsRes.data ?? []) as Array<{
      id: string;
      name: string;
      picture_url: string | null;
    }>).map((v) => [v.id, v]),
  );
  const carrierById = new Map(
    ((carriersRes.data ?? []) as Array<{ id: string; carrier_name: string }>).map(
      (c) => [c.id, c.carrier_name],
    ),
  );
  const modeById = new Map(
    ((modesRes.data ?? []) as Array<{ id: string; transport_mode: string }>).map(
      (m) => [m.id, m.transport_mode],
    ),
  );
  const sizeById = new Map(
    ((sizesRes.data ?? []) as Array<{ id: string; size_code: string }>).map((s) => [
      s.id,
      s.size_code,
    ]),
  );

  // Group charges by lane pair
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const chargesFlat = (chargesRes as any[]).flatMap((r) => r.data ?? []);
  const chargesByLane = new Map<string, typeof chargesFlat>();
  chargesFlat.forEach((ch) => {
    if (!chargesByLane.has(ch.lane_pair_id)) chargesByLane.set(ch.lane_pair_id, []);
    chargesByLane.get(ch.lane_pair_id)!.push(ch);
  });

  const cardById = new Map(cards.map((c) => [c.id, c]));

  const destCodeSet = new Set(dest.codes);

  // 6. Build matched lane options with country filtering
  const options: MatchedLaneOption[] = [];

  for (const lp of lanePairs) {
    const card = cardById.get(lp.rate_card_id);
    if (!card) continue;

    const originCode = lp.origin_location_code ?? lp.port_of_loading_code ?? '';
    const destCode = lp.delivery_location_code ?? lp.port_of_discharge_code ?? '';
    if (!originCode || !destCode) continue;

    const originLoc = locByCode.get(originCode);
    const destLoc = locByCode.get(destCode);
    const originCountry = originLoc?.country_id
      ? countryById.get(originLoc.country_id)
      : undefined;
    const destCountry = destLoc?.country_id
      ? countryById.get(destLoc.country_id)
      : undefined;

    // Origin filter: only enforced for ex_china POs (origin known to be China)
    if (originCountryCode && originCountry?.country_code) {
      if (originCountry.country_code !== originCountryCode) continue;
    }
    // Destination filter: enforced only when we resolved the PO country
    if (dest.resolved && destCountry?.country_code) {
      if (!destCodeSet.has(destCountry.country_code)) continue;
    }

    const laneCharges = chargesByLane.get(lp.id) ?? [];
    const totalCharge = laneCharges.reduce(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (sum: number, c: any) =>
        sum + Number(c.base_currency_amount ?? c.charge_amount ?? 0),
      0,
    );
    if (totalCharge <= 0) continue;

    const vendor = card.vendor_account_id
      ? vendorById.get(card.vendor_account_id)
      : undefined;
    if (!vendor) continue;

    const carrierName =
      (lp.carrier_id ? carrierById.get(lp.carrier_id) : undefined) ??
      (card.carrier_id ? carrierById.get(card.carrier_id) : undefined) ??
      null;

    options.push({
      rate_card_id: card.id,
      rate_card_name: card.rate_card_name ?? '',
      lane_pair_id: lp.id,
      lsp_account_id: vendor.id,
      lsp_name: vendor.name,
      lsp_logo: vendor.picture_url,
      vendor_relationship_id: card.vendor_relationship_id,
      carrier_name: carrierName,
      service_scope: lp.service_scope,
      transport_mode: lp.transport_mode_id
        ? modeById.get(lp.transport_mode_id) ?? null
        : null,
      container_size: lp.container_size_id
        ? sizeById.get(lp.container_size_id) ?? null
        : null,
      origin_code: originCode,
      origin_label: buildLocationLabel(originCode, originLoc, originCountry),
      destination_code: destCode,
      destination_label: buildLocationLabel(destCode, destLoc, destCountry),
      origin_country_code: originCountry?.country_code ?? null,
      destination_country_code: destCountry?.country_code ?? null,
      transit_time_days: lp.transit_time_days,
      total_charge: Math.round(totalCharge * 100) / 100,
      currency: card.base_currency ?? '',
      charges: laneCharges.map((c) => ({
        name: c.charge_code?.charge_name ?? c.charge_description ?? 'Charge',
        amount: Number(c.base_currency_amount ?? c.charge_amount ?? 0),
        currency: c.charge_currency,
        segment: c.charge_segment,
      })),
    });
  }

  // 7. Group by vendor (LSP), sort options cheapest-first
  const groupMap = new Map<string, VendorMatchGroup>();
  for (const opt of options) {
    let g = groupMap.get(opt.lsp_account_id);
    if (!g) {
      g = {
        lsp_account_id: opt.lsp_account_id,
        lsp_name: opt.lsp_name,
        lsp_logo: opt.lsp_logo,
        best_total: opt.total_charge,
        fastest_transit: opt.transit_time_days,
        options: [],
      };
      groupMap.set(opt.lsp_account_id, g);
    }
    g.options.push(opt);
    if (opt.total_charge < g.best_total) g.best_total = opt.total_charge;
    if (
      opt.transit_time_days != null &&
      (g.fastest_transit == null || opt.transit_time_days < g.fastest_transit)
    ) {
      g.fastest_transit = opt.transit_time_days;
    }
  }

  const groups = Array.from(groupMap.values()).sort(
    (a, b) => a.best_total - b.best_total,
  );
  groups.forEach((g) =>
    g.options.sort((a, b) => a.total_charge - b.total_charge),
  );

  return {
    po,
    derived: {
      originCountryCode,
      destinationCountryCodes: dest.codes,
      destinationResolved: dest.resolved,
    },
    groups,
    currentAssignment,
  };
}

/** Current (most recent) assignment for a PO, from the shipper's perspective. */
export async function getPoAssignment(
  poId: string,
  accountId: string,
): Promise<PoAssignmentSummary | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const client = getSupabaseServerClient() as any;

  const { data, error } = await client
    .from('po_lsp_assignments')
    .select(
      'id, status, lsp_account_id, rate_card_id, lane_pair_id, vendor_relationship_id, assigned_at, responded_at, decline_reason',
    )
    .eq('purchase_order_id', poId)
    .eq('shipper_account_id', accountId)
    .order('assigned_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;

  const { data: lsp } = await client
    .from('accounts')
    .select('name')
    .eq('id', data.lsp_account_id)
    .maybeSingle();

  return {
    id: data.id,
    status: data.status,
    lsp_account_id: data.lsp_account_id,
    lsp_name: lsp?.name ?? null,
    rate_card_id: data.rate_card_id,
    lane_pair_id: data.lane_pair_id,
    vendor_relationship_id: data.vendor_relationship_id,
    assigned_at: data.assigned_at,
    responded_at: data.responded_at,
    decline_reason: data.decline_reason,
  };
}

function buildLocationLabel(
  code: string,
  loc?: { description: string | null; city_name: string | null },
  country?: { country_name: string },
): string {
  const place = loc?.description ?? loc?.city_name;
  const countryName = country?.country_name;
  if (place && countryName) return `${code} · ${place}, ${countryName}`;
  if (place) return `${code} · ${place}`;
  return code;
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}
