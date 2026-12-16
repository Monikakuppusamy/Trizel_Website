import 'server-only';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

export interface HierarchyHbl {
  id: string;
  shipment_number: string | null;
  po_number: string | null;
  status: string;
  is_at_risk: boolean;
  phase: string;
  eta: string | null;
  booking_date: string | null;
  empty_pickup_date: string | null;
  container_loading_date: string | null;
  gate_in_date: string | null;
  etd: string | null;
  atd: string | null;
  container_count: number;
}

export interface HierarchyMbl {
  id: string;
  mbl_number: string;
  carrier: string | null;
  vessel: string | null;
  voyage: string | null;
  route: string | null;
  status: string;
  created_at: string | null;
  linked_hbls: HierarchyHbl[];
}

export interface HierarchyViewData {
  mbls: HierarchyMbl[];
  unlinked_hbls: HierarchyHbl[];
}

// ----------------------------------------------------------------
// Query
// ----------------------------------------------------------------

const HBL_SELECT_FIELDS =
  'id, shipment_number, po_number, status, is_at_risk, phase, eta, booking_date, empty_pickup_date, container_loading_date, gate_in_date, etd, atd, master_bill_id' as const;

/**
 * Fetch hierarchy view data: MBLs with nested HBLs (including milestone dates)
 * and unlinked HBLs, plus container counts per shipment.
 */
export async function getHierarchyViewData(
  accountId: string,
): Promise<HierarchyViewData> {
  const client = getSupabaseServerClient();

  // Parallel queries: MBLs, linked HBLs, unlinked HBLs
  const [mblResult, linkedResult, unlinkedResult] = await Promise.all([
    client
      .from('master_bills')
      .select('id, mbl_number, carrier, vessel, voyage, route, status, created_at')
      .eq('account_id', accountId)
      .order('created_at', { ascending: false }),

    client
      .from('shipments')
      .select(HBL_SELECT_FIELDS)
      .eq('account_id', accountId)
      .not('master_bill_id', 'is', null),

    client
      .from('shipments')
      .select(HBL_SELECT_FIELDS)
      .eq('account_id', accountId)
      .is('master_bill_id', null),
  ]);

  if (mblResult.error) {
    throw new Error(`Failed to fetch master bills: ${mblResult.error.message}`);
  }

  if (linkedResult.error) {
    throw new Error(`Failed to fetch linked shipments: ${linkedResult.error.message}`);
  }

  if (unlinkedResult.error) {
    throw new Error(`Failed to fetch unlinked shipments: ${unlinkedResult.error.message}`);
  }

  const mbls = mblResult.data ?? [];
  const linkedShipments = linkedResult.data ?? [];
  const unlinkedShipments = unlinkedResult.data ?? [];

  // Get all shipment IDs for container count query
  const allShipmentIds = [
    ...linkedShipments.map((s) => s.id),
    ...unlinkedShipments.map((s) => s.id),
  ];

  // Fetch container counts per shipment
  const containerCounts = new Map<string, number>();

  if (allShipmentIds.length > 0) {
    const { data: containers } = await client
      .from('shipment_containers')
      .select('shipment_id')
      .in('shipment_id', allShipmentIds);

    if (containers) {
      for (const c of containers) {
        const current = containerCounts.get(c.shipment_id) ?? 0;
        containerCounts.set(c.shipment_id, current + 1);
      }
    }
  }

  // Helper to map a shipment row to HierarchyHbl
  function toHierarchyHbl(s: (typeof linkedShipments)[number]): HierarchyHbl {
    return {
      id: s.id,
      shipment_number: s.shipment_number,
      po_number: s.po_number,
      status: s.status,
      is_at_risk: s.is_at_risk,
      phase: s.phase,
      eta: s.eta,
      booking_date: s.booking_date,
      empty_pickup_date: s.empty_pickup_date,
      container_loading_date: s.container_loading_date,
      gate_in_date: s.gate_in_date,
      etd: s.etd,
      atd: s.atd,
      container_count: containerCounts.get(s.id) ?? 0,
    };
  }

  // Group linked HBLs by MBL
  const hblsByMbl = new Map<string, HierarchyHbl[]>();
  for (const s of linkedShipments) {
    if (!s.master_bill_id) continue;
    const list = hblsByMbl.get(s.master_bill_id) ?? [];
    list.push(toHierarchyHbl(s));
    hblsByMbl.set(s.master_bill_id, list);
  }

  return {
    mbls: mbls.map((mbl) => ({
      id: mbl.id,
      mbl_number: mbl.mbl_number,
      carrier: mbl.carrier,
      vessel: mbl.vessel,
      voyage: mbl.voyage,
      route: mbl.route,
      status: mbl.status,
      created_at: mbl.created_at,
      linked_hbls: hblsByMbl.get(mbl.id) ?? [],
    })),
    unlinked_hbls: unlinkedShipments.map(toHierarchyHbl),
  };
}
