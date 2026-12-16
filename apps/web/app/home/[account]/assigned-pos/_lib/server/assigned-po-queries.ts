import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

import type { PoAssignmentStatus } from '../../../purchase-orders/_lib/server/po-assignment-schemas';

/**
 * Queries for the LSP-facing "Assigned POs" screens.
 *
 * Reads are performed with the admin client AFTER verifying the caller is a
 * member of the LSP account, so the LSP can always see the lane/rate-card it was
 * assigned regardless of cross-account ownership of those rows. Membership is
 * the authorization gate (mirrors the validated admin-client pattern used by the
 * invitation flows).
 */

export interface AssignedPoListItem {
  assignment_id: string;
  status: PoAssignmentStatus;
  assigned_at: string;
  responded_at: string | null;
  purchase_order_id: string;
  po_number: string;
  store_name: string | null;
  country: string | null;
  shipper_account_id: string;
  shipper_name: string | null;
  lane_label: string | null;
  carrier_name: string | null;
  transit_time_days: number | null;
  total_charge: number | null;
  currency: string | null;
}

export interface AssignedPoDetail extends AssignedPoListItem {
  decline_reason: string | null;
  rate_card_name: string | null;
  origin_label: string | null;
  destination_label: string | null;
  service_scope: string | null;
  transport_mode: string | null;
  container_size: string | null;
  charges: Array<{
    name: string;
    amount: number;
    currency: string | null;
    segment: string | null;
  }>;
  line_items: Array<{
    id: string;
    description: string | null;
    supplier_item_no: string | null;
    qty: number | null;
    supplier: string | null;
    total_price: number | null;
  }>;
  linked_shipment: {
    id: string;
    shipment_number: string | null;
    status: string;
  } | null;
}

async function assertLspMember(
  lspAccountId: string,
): Promise<boolean> {
  const client = getSupabaseServerClient();
  const { data } = await client.rpc('has_role_on_account', {
    account_id: lspAccountId,
  });
  return Boolean(data);
}

function buildLabel(
  code: string | null,
  loc?: { description: string | null; city_name: string | null } | null,
  countryName?: string | null,
): string | null {
  if (!code) return null;
  const place = loc?.description ?? loc?.city_name;
  if (place && countryName) return `${code} · ${place}, ${countryName}`;
  if (place) return `${code} · ${place}`;
  return code;
}

export async function getAssignedPos(
  lspAccountId: string,
): Promise<AssignedPoListItem[]> {
  if (!(await assertLspMember(lspAccountId))) return [];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = getSupabaseServerAdminClient() as any;

  const { data: assignments, error } = await admin
    .from('po_lsp_assignments')
    .select(
      'id, status, assigned_at, responded_at, purchase_order_id, shipper_account_id, rate_card_id, lane_pair_id',
    )
    .eq('lsp_account_id', lspAccountId)
    .order('assigned_at', { ascending: false });

  if (error || !assignments || assignments.length === 0) return [];

  const poIds = [...new Set(assignments.map((a: { purchase_order_id: string }) => a.purchase_order_id))];
  const shipperIds = [...new Set(assignments.map((a: { shipper_account_id: string }) => a.shipper_account_id))];
  const laneIds = assignments.map((a: { lane_pair_id: string | null }) => a.lane_pair_id).filter(Boolean);
  const cardIds = assignments.map((a: { rate_card_id: string | null }) => a.rate_card_id).filter(Boolean);

  const [posRes, shippersRes, lanesRes, cardsRes] = await Promise.all([
    admin.from('purchase_orders').select('id, po_number, store_name, country').in('id', poIds),
    admin.from('accounts').select('id, name').in('id', shipperIds),
    laneIds.length
      ? admin
          .from('rate_card_lane_pairs')
          .select(
            'id, origin_location_code, port_of_loading_code, port_of_discharge_code, delivery_location_code, carrier_id, transit_time_days',
          )
          .in('id', laneIds)
      : Promise.resolve({ data: [] }),
    cardIds.length
      ? admin.from('rate_cards').select('id, base_currency').in('id', cardIds)
      : Promise.resolve({ data: [] }),
  ]);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const lanes = (lanesRes.data ?? []) as any[];
  const codeSet = new Set<string>();
  lanes.forEach((lp) => {
    const o = lp.origin_location_code ?? lp.port_of_loading_code;
    const d = lp.delivery_location_code ?? lp.port_of_discharge_code;
    if (o) codeSet.add(o);
    if (d) codeSet.add(d);
  });
  const carrierIds = [...new Set(lanes.map((lp) => lp.carrier_id).filter(Boolean))];

  const [locsRes, carriersRes, chargesRes] = await Promise.all([
    codeSet.size
      ? admin.from('locations').select('location_code, description, city_name, country_id').in('location_code', Array.from(codeSet))
      : Promise.resolve({ data: [] }),
    carrierIds.length
      ? admin.from('carriers').select('id, carrier_name').in('id', carrierIds)
      : Promise.resolve({ data: [] }),
    laneIds.length
      ? admin.from('rate_card_charges').select('lane_pair_id, charge_amount, base_currency_amount').in('lane_pair_id', laneIds)
      : Promise.resolve({ data: [] }),
  ]);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const locs = (locsRes.data ?? []) as any[];
  const countryIds = [...new Set(locs.map((l) => l.country_id).filter(Boolean))];
  const { data: countries } = countryIds.length
    ? await admin.from('countries').select('id, country_name').in('id', countryIds)
    : { data: [] };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const countryById = new Map<string, any>((countries ?? []).map((c: any) => [c.id, c.country_name]));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const locByCode = new Map<string, any>(locs.map((l) => [l.location_code, l]));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const poById = new Map<string, any>((posRes.data ?? []).map((p: any) => [p.id, p]));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const shipperById = new Map<string, any>((shippersRes.data ?? []).map((s: any) => [s.id, s.name]));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const laneById = new Map<string, any>(lanes.map((lp) => [lp.id, lp]));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const carrierById = new Map<string, any>((carriersRes.data ?? []).map((c: any) => [c.id, c.carrier_name]));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cardById = new Map<string, any>((cardsRes.data ?? []).map((c: any) => [c.id, c]));

  const totalByLane = new Map<string, number>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ((chargesRes.data ?? []) as any[]).forEach((ch) => {
    const amt = Number(ch.base_currency_amount ?? ch.charge_amount ?? 0);
    totalByLane.set(ch.lane_pair_id, (totalByLane.get(ch.lane_pair_id) ?? 0) + amt);
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return assignments.map((a: any) => {
    const po = poById.get(a.purchase_order_id);
    const lane = a.lane_pair_id ? laneById.get(a.lane_pair_id) : null;
    const card = a.rate_card_id ? cardById.get(a.rate_card_id) : null;

    let laneLabel: string | null = null;
    let carrierName: string | null = null;
    let transit: number | null = null;
    if (lane) {
      const oCode = lane.origin_location_code ?? lane.port_of_loading_code;
      const dCode = lane.delivery_location_code ?? lane.port_of_discharge_code;
      const oLoc = oCode ? locByCode.get(oCode) : null;
      const dLoc = dCode ? locByCode.get(dCode) : null;
      const oLabel = buildLabel(oCode, oLoc, oLoc ? countryById.get(oLoc.country_id) : null);
      const dLabel = buildLabel(dCode, dLoc, dLoc ? countryById.get(dLoc.country_id) : null);
      laneLabel = oLabel && dLabel ? `${oLabel}  →  ${dLabel}` : (oLabel ?? dLabel);
      carrierName = lane.carrier_id ? (carrierById.get(lane.carrier_id) ?? null) : null;
      transit = lane.transit_time_days ?? null;
    }

    return {
      assignment_id: a.id,
      status: a.status,
      assigned_at: a.assigned_at,
      responded_at: a.responded_at,
      purchase_order_id: a.purchase_order_id,
      po_number: po?.po_number ?? '',
      store_name: po?.store_name ?? null,
      country: po?.country ?? null,
      shipper_account_id: a.shipper_account_id,
      shipper_name: shipperById.get(a.shipper_account_id) ?? null,
      lane_label: laneLabel,
      carrier_name: carrierName,
      transit_time_days: transit,
      total_charge: a.lane_pair_id ? (totalByLane.get(a.lane_pair_id) ?? null) : null,
      currency: card?.base_currency ?? null,
    };
  });
}

export async function getAssignedPoDetail(
  assignmentId: string,
  lspAccountId: string,
): Promise<AssignedPoDetail | null> {
  if (!(await assertLspMember(lspAccountId))) return null;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = getSupabaseServerAdminClient() as any;

  const { data: a } = await admin
    .from('po_lsp_assignments')
    .select(
      'id, status, assigned_at, responded_at, decline_reason, purchase_order_id, shipper_account_id, rate_card_id, lane_pair_id',
    )
    .eq('id', assignmentId)
    .eq('lsp_account_id', lspAccountId)
    .maybeSingle();

  if (!a) return null;

  const [poRes, shipperRes, laneRes, cardRes, lineItemsRes, linkRes] = await Promise.all([
    admin.from('purchase_orders').select('id, po_number, store_name, country').eq('id', a.purchase_order_id).maybeSingle(),
    admin.from('accounts').select('name').eq('id', a.shipper_account_id).maybeSingle(),
    a.lane_pair_id
      ? admin
          .from('rate_card_lane_pairs')
          .select(
            'id, service_scope, origin_location_code, port_of_loading_code, port_of_discharge_code, delivery_location_code, carrier_id, transit_time_days, transport_mode_id, container_size_id',
          )
          .eq('id', a.lane_pair_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    a.rate_card_id
      ? admin.from('rate_cards').select('rate_card_name, base_currency').eq('id', a.rate_card_id).maybeSingle()
      : Promise.resolve({ data: null }),
    admin
      .from('purchase_order_line_items')
      .select('id, description, supplier_item_no, qty, supplier, total_price')
      .eq('purchase_order_id', a.purchase_order_id)
      .order('sort_order', { ascending: true }),
    admin
      .from('po_shipment_links')
      .select('shipment_id, shipments!inner(id, shipment_number, status)')
      .eq('purchase_order_id', a.purchase_order_id)
      .limit(1)
      .maybeSingle(),
  ]);

  const lane = laneRes.data;
  const card = cardRes.data;

  let originLabel: string | null = null;
  let destinationLabel: string | null = null;
  let carrierName: string | null = null;
  let transportMode: string | null = null;
  let containerSize: string | null = null;
  let charges: AssignedPoDetail['charges'] = [];

  if (lane) {
    const oCode = lane.origin_location_code ?? lane.port_of_loading_code;
    const dCode = lane.delivery_location_code ?? lane.port_of_discharge_code;
    const codes = [oCode, dCode].filter(Boolean);

    const [locsRes, carrierRes, modeRes, sizeRes, chargesRes] = await Promise.all([
      codes.length
        ? admin.from('locations').select('location_code, description, city_name, country_id').in('location_code', codes)
        : Promise.resolve({ data: [] }),
      lane.carrier_id
        ? admin.from('carriers').select('carrier_name').eq('id', lane.carrier_id).maybeSingle()
        : Promise.resolve({ data: null }),
      lane.transport_mode_id
        ? admin.from('transport_modes').select('transport_mode').eq('id', lane.transport_mode_id).maybeSingle()
        : Promise.resolve({ data: null }),
      lane.container_size_id
        ? admin.from('container_sizes').select('size_code').eq('id', lane.container_size_id).maybeSingle()
        : Promise.resolve({ data: null }),
      admin
        .from('rate_card_charges')
        .select('charge_amount, charge_currency, charge_segment, base_currency_amount, charge_description, charge_code:charge_codes(charge_name)')
        .eq('lane_pair_id', lane.id),
    ]);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const locs = (locsRes.data ?? []) as any[];
    const countryIds = [...new Set(locs.map((l) => l.country_id).filter(Boolean))];
    const { data: countries } = countryIds.length
      ? await admin.from('countries').select('id, country_name').in('id', countryIds)
      : { data: [] };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const countryById = new Map<string, any>((countries ?? []).map((c: any) => [c.id, c.country_name]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const locByCode = new Map<string, any>(locs.map((l) => [l.location_code, l]));

    const oLoc = oCode ? locByCode.get(oCode) : null;
    const dLoc = dCode ? locByCode.get(dCode) : null;
    originLabel = buildLabel(oCode, oLoc, oLoc ? countryById.get(oLoc.country_id) : null);
    destinationLabel = buildLabel(dCode, dLoc, dLoc ? countryById.get(dLoc.country_id) : null);
    carrierName = carrierRes.data?.carrier_name ?? null;
    transportMode = modeRes.data?.transport_mode ?? null;
    containerSize = sizeRes.data?.size_code ?? null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    charges = ((chargesRes.data ?? []) as any[]).map((c) => ({
      name: c.charge_code?.charge_name ?? c.charge_description ?? 'Charge',
      amount: Number(c.base_currency_amount ?? c.charge_amount ?? 0),
      currency: c.charge_currency,
      segment: c.charge_segment,
    }));
  }

  const total = charges.reduce((s, c) => s + c.amount, 0);
  const laneLabel = originLabel && destinationLabel ? `${originLabel}  →  ${destinationLabel}` : (originLabel ?? destinationLabel);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const link = linkRes.data as any;

  return {
    assignment_id: a.id,
    status: a.status,
    assigned_at: a.assigned_at,
    responded_at: a.responded_at,
    decline_reason: a.decline_reason,
    purchase_order_id: a.purchase_order_id,
    po_number: poRes.data?.po_number ?? '',
    store_name: poRes.data?.store_name ?? null,
    country: poRes.data?.country ?? null,
    shipper_account_id: a.shipper_account_id,
    shipper_name: shipperRes.data?.name ?? null,
    lane_label: laneLabel,
    carrier_name: carrierName,
    transit_time_days: lane?.transit_time_days ?? null,
    total_charge: charges.length ? Math.round(total * 100) / 100 : null,
    currency: card?.base_currency ?? null,
    rate_card_name: card?.rate_card_name ?? null,
    origin_label: originLabel,
    destination_label: destinationLabel,
    service_scope: lane?.service_scope ?? null,
    transport_mode: transportMode,
    container_size: containerSize,
    charges,
    line_items: (lineItemsRes.data ?? []) as AssignedPoDetail['line_items'],
    linked_shipment: link?.shipments
      ? {
          id: link.shipments.id,
          shipment_number: link.shipments.shipment_number ?? null,
          status: link.shipments.status,
        }
      : null,
  };
}
