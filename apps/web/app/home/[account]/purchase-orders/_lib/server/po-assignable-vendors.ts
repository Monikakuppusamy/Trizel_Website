import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

import type { MatchedLaneOption } from './po-assignment-queries';
import type { PoAssignmentStatus } from './po-assignment-schemas';
import { buildLocationLabel, resolveCountryCodes, routeKey } from './po-route-utils';

/**
 * Per-PO assignability info for the Purchase Orders LIST page.
 * Computed in one batched pass (~5 queries) for ALL POs of an account.
 */
export interface PoAssignableInfo {
  po_id: string;
  origin_country_code: string | null;
  destination_country_code: string | null;
  route_key: string;
  route_label: string | null;
  assignment_status: PoAssignmentStatus | null;
  assigned_lsp_name: string | null;
  options: MatchedLaneOption[];
  best_total: number | null;
  best_currency: string | null;
  fastest_transit: number | null;
}

export type AssignableVendorsMap = Record<string, PoAssignableInfo>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export async function getAssignableVendorsForPos(
  accountId: string,
): Promise<AssignableVendorsMap> {
  // Authorize via RLS membership, then read with admin (shipper doesn't own the
  // vendor rate_cards rows under RLS — same pattern as the single-PO matcher).
  const rls = getSupabaseServerClient();
  const { data: canAccess } = await rls.rpc('has_role_on_account', {
    account_id: accountId,
  });
  if (!canAccess) return {};

  const db = getSupabaseServerAdminClient() as Db;
  const today = new Date().toISOString().split('T')[0];

  const [posRes, cardsRes, countriesRes, assignmentsRes] = await Promise.all([
    db.from('purchase_orders').select('id, country, po_type').eq('account_id', accountId),
    db
      .from('rate_cards')
      .select('id, rate_card_name, base_currency, vendor_account_id, vendor_relationship_id, carrier_id, effective_to')
      .eq('account_id', accountId)
      .not('vendor_relationship_id', 'is', null)
      .eq('approval_status', 'approved')
      .eq('is_latest_version', true)
      .eq('is_active', true)
      .or(`effective_to.gte.${today},effective_to.is.null`),
    db.from('countries').select('id, country_code, country_name'),
    db
      .from('po_lsp_assignments')
      .select('purchase_order_id, status, lsp_account_id')
      .eq('shipper_account_id', accountId)
      .in('status', ['pending', 'accepted']),
  ]);

  const pos = (posRes.data ?? []) as Array<{ id: string; country: string | null; po_type: string }>;
  const cards = (cardsRes.data ?? []) as Array<Record<string, any>>;
  const countries = (countriesRes.data ?? []) as Array<{ id: string; country_code: string; country_name: string }>;
  const assignments = (assignmentsRes.data ?? []) as Array<{ purchase_order_id: string; status: PoAssignmentStatus; lsp_account_id: string }>;

  const countryById = new Map(countries.map((c) => [c.id, c]));
  const assignmentByPo = new Map(assignments.map((a) => [a.purchase_order_id, a]));

  // Resolve the assigned LSP's display name (so the list can show "to whom").
  const lspIds = [...new Set(assignments.map((a) => a.lsp_account_id))];
  const { data: lspAccts } = lspIds.length
    ? await db.from('accounts').select('id, name').in('id', lspIds)
    : { data: [] };
  const lspNameById = new Map<string, string>(
    (lspAccts ?? []).map((a: any) => [a.id, a.name]),
  );

  // Build vendor lane options grouped by destination country code.
  const optionsByDest = new Map<string, MatchedLaneOption[]>();

  if (cards.length > 0) {
    const cardIds = cards.map((c) => c.id);
    const { data: lanesRaw } = await db
      .from('rate_card_lane_pairs')
      .select('id, rate_card_id, service_scope, origin_location_code, port_of_loading_code, port_of_discharge_code, delivery_location_code, carrier_id, transit_time_days, transport_mode_id, container_size_id, is_active')
      .in('rate_card_id', cardIds);

    const lanes = (lanesRaw ?? []).filter((l: any) => l.is_active !== false) as Array<Record<string, any>>;
    const laneIds = lanes.map((l) => l.id);

    const codes = new Set<string>();
    lanes.forEach((lp) => {
      const o = lp.origin_location_code ?? lp.port_of_loading_code;
      const d = lp.delivery_location_code ?? lp.port_of_discharge_code;
      if (o) codes.add(o);
      if (d) codes.add(d);
    });
    const vendorIds = [...new Set(cards.map((c) => c.vendor_account_id).filter(Boolean))];
    const carrierIds = [...new Set([...cards.map((c) => c.carrier_id), ...lanes.map((l) => l.carrier_id)].filter(Boolean))];

    const [locsRes, vendorsRes, carriersRes, modesRes, sizesRes, chargeBatches] = await Promise.all([
      codes.size ? db.from('locations').select('location_code, description, city_name, country_id').in('location_code', [...codes]) : Promise.resolve({ data: [] }),
      vendorIds.length ? db.from('accounts').select('id, name, picture_url').in('id', vendorIds) : Promise.resolve({ data: [] }),
      carrierIds.length ? db.from('carriers').select('id, carrier_name').in('id', carrierIds) : Promise.resolve({ data: [] }),
      db.from('transport_modes').select('id, transport_mode'),
      db.from('container_sizes').select('id, size_code'),
      laneIds.length
        ? Promise.all(
            chunk(laneIds, 200).map((ids) =>
              db.from('rate_card_charges').select('lane_pair_id, charge_amount, charge_currency, charge_segment, base_currency_amount, charge_description, charge_code:charge_codes(charge_name)').in('lane_pair_id', ids),
            ),
          )
        : Promise.resolve([]),
    ]);

    const locByCode = new Map<string, any>((locsRes.data ?? []).map((l: any) => [l.location_code, l]));
    const vendorById = new Map<string, any>((vendorsRes.data ?? []).map((v: any) => [v.id, v]));
    const carrierById = new Map<string, any>((carriersRes.data ?? []).map((c: any) => [c.id, c.carrier_name]));
    const modeById = new Map<string, any>((modesRes.data ?? []).map((m: any) => [m.id, m.transport_mode]));
    const sizeById = new Map<string, any>((sizesRes.data ?? []).map((s: any) => [s.id, s.size_code]));

    const chargesByLane = new Map<string, any[]>();
    (chargeBatches as any[]).flatMap((r) => r.data ?? []).forEach((ch: any) => {
      if (!chargesByLane.has(ch.lane_pair_id)) chargesByLane.set(ch.lane_pair_id, []);
      chargesByLane.get(ch.lane_pair_id)!.push(ch);
    });

    const cardById = new Map<string, any>(cards.map((c) => [c.id, c]));

    for (const lp of lanes) {
      const card = cardById.get(lp.rate_card_id);
      if (!card) continue;
      const originCode = lp.origin_location_code ?? lp.port_of_loading_code ?? '';
      const destCode = lp.delivery_location_code ?? lp.port_of_discharge_code ?? '';
      if (!originCode || !destCode) continue;

      const oLoc = locByCode.get(originCode);
      const dLoc = locByCode.get(destCode);
      const oCountry = oLoc?.country_id ? countryById.get(oLoc.country_id) : undefined;
      const dCountry = dLoc?.country_id ? countryById.get(dLoc.country_id) : undefined;
      const vendor = card.vendor_account_id ? vendorById.get(card.vendor_account_id) : undefined;
      if (!vendor || !dCountry?.country_code) continue;

      const laneCharges = chargesByLane.get(lp.id) ?? [];
      const total = laneCharges.reduce((s: number, c: any) => s + Number(c.base_currency_amount ?? c.charge_amount ?? 0), 0);
      if (total <= 0) continue;

      const option: MatchedLaneOption = {
        rate_card_id: card.id,
        rate_card_name: card.rate_card_name ?? '',
        lane_pair_id: lp.id,
        lsp_account_id: vendor.id,
        lsp_name: vendor.name,
        lsp_logo: vendor.picture_url,
        vendor_relationship_id: card.vendor_relationship_id,
        carrier_name: (lp.carrier_id ? carrierById.get(lp.carrier_id) : null) ?? (card.carrier_id ? carrierById.get(card.carrier_id) : null) ?? null,
        service_scope: lp.service_scope,
        transport_mode: lp.transport_mode_id ? modeById.get(lp.transport_mode_id) ?? null : null,
        container_size: lp.container_size_id ? sizeById.get(lp.container_size_id) ?? null : null,
        origin_code: originCode,
        origin_label: buildLocationLabel(originCode, oLoc, oCountry?.country_name),
        destination_code: destCode,
        destination_label: buildLocationLabel(destCode, dLoc, dCountry?.country_name),
        origin_country_code: oCountry?.country_code ?? null,
        destination_country_code: dCountry.country_code,
        transit_time_days: lp.transit_time_days,
        total_charge: Math.round(total * 100) / 100,
        currency: card.base_currency ?? '',
        charges: laneCharges.map((c: any) => ({ name: c.charge_code?.charge_name ?? c.charge_description ?? 'Charge', amount: Number(c.base_currency_amount ?? c.charge_amount ?? 0), currency: c.charge_currency, segment: c.charge_segment })),
      };

      if (!optionsByDest.has(dCountry.country_code)) optionsByDest.set(dCountry.country_code, []);
      optionsByDest.get(dCountry.country_code)!.push(option);
    }
  }

  // Assemble per-PO info.
  const map: AssignableVendorsMap = {};
  for (const po of pos) {
    const originCountryCode = po.po_type === 'ex_china' ? 'CN' : null;
    const destCode = resolveCountryCodes(po.country, countries)[0] ?? null;

    let options = destCode ? [...(optionsByDest.get(destCode) ?? [])] : [];
    if (originCountryCode) options = options.filter((o) => o.origin_country_code === originCountryCode);
    options.sort((a, b) => a.total_charge - b.total_charge);

    const assignment = assignmentByPo.get(po.id);
    const fastest = options.reduce<number | null>((min, o) => (o.transit_time_days != null && (min == null || o.transit_time_days < min) ? o.transit_time_days : min), null);

    map[po.id] = {
      po_id: po.id,
      origin_country_code: originCountryCode,
      destination_country_code: destCode,
      route_key: routeKey(originCountryCode, destCode),
      route_label: options[0] ? `${options[0].origin_label.split(' · ')[0]} → ${options[0].destination_label.split(' · ')[0]}` : null,
      assignment_status: assignment?.status ?? null,
      assigned_lsp_name: assignment
        ? (lspNameById.get(assignment.lsp_account_id) ?? null)
        : null,
      options,
      best_total: options[0]?.total_charge ?? null,
      best_currency: options[0]?.currency ?? null,
      fastest_transit: fastest,
    };
  }

  return map;
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}
