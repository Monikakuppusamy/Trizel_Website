import 'server-only';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { Tables } from '@kit/supabase/database';

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

export type ShipmentRow = Tables<'shipments'>;

export interface ContainerItem {
  id: string;
  container_number: string;
  container_type: string | null;
  seal_number: string | null;
  created_at: string;
}

export interface MilestoneItem {
  key: string;
  label: string;
  date: string | null;
  phase: 'origin' | 'in_transit' | 'final_mile';
  status: 'complete' | 'pending';
  inherited: boolean;
}

export interface ShipmentDetail extends ShipmentRow {
  container_count: number;
  milestones: MilestoneItem[];
  vendor_name: string | null;
  // MBL fields (populated when shipment is linked to a Master Bill)
  master_bill_id: string | null;
  mbl_number: string | null;
  mbl_carrier: string | null;
  mbl_vessel: string | null;
  mbl_voyage: string | null;
  // MBL vessel milestone dates (for inheritance)
  mbl_etd: string | null;
  mbl_atd: string | null;
  mbl_eta: string | null;
  mbl_ata: string | null;
}

// ----------------------------------------------------------------
// Milestone configuration (13 milestones in order)
// ----------------------------------------------------------------

export const MILESTONES_CONFIG: Array<{
  key: keyof ShipmentRow;
  label: string;
  phase: 'origin' | 'in_transit' | 'final_mile';
}> = [
  // Origin — 7 milestones
  { key: 'order_placement_date', label: 'Order Placement', phase: 'origin' },
  { key: 'booking_date', label: 'Booking', phase: 'origin' },
  { key: 'empty_pickup_date', label: 'Empty Pickup', phase: 'origin' },
  { key: 'container_loading_date', label: 'Container Loading', phase: 'origin' },
  { key: 'gate_in_date', label: 'Gate-In to Port', phase: 'origin' },
  { key: 'etd', label: 'ETD', phase: 'origin' },
  { key: 'atd', label: 'ATD', phase: 'origin' },
  // In Transit — 2 milestones
  { key: 'eta', label: 'ETA', phase: 'in_transit' },
  { key: 'ata', label: 'ATA', phase: 'in_transit' },
  // Destination — 4 milestones
  { key: 'customs_clearance_date', label: 'Customs Clearance', phase: 'final_mile' },
  { key: 'target_delivery_date', label: 'Target Delivery', phase: 'final_mile' },
  { key: 'actual_delivery_date', label: 'Actual Delivery', phase: 'final_mile' },
  { key: 'empty_return_date', label: 'Empty Return', phase: 'final_mile' },
];

// ----------------------------------------------------------------
// Query functions
// ----------------------------------------------------------------

/**
 * Fetch full shipment detail with container count and milestone data.
 * Throws if the shipment is not found or does not belong to the account.
 */
export async function getShipmentDetail(
  shipmentId: string,
  accountId: string,
): Promise<ShipmentDetail> {
  const client = getSupabaseServerClient();

  // Run shipment fetch and container count in parallel
  const [shipmentResult, containerResult] = await Promise.all([
    client
      .from('shipments')
      .select('*')
      // Load by id only — the shipments RLS party policy ensures only the
      // shipment's shipper or linked LSP can read it (cross-account, Model 2).
      .eq('id', shipmentId)
      .single(),
    client
      .from('shipment_containers')
      .select('*', { count: 'exact', head: true })
      .eq('shipment_id', shipmentId),
  ]);

  if (shipmentResult.error || !shipmentResult.data) {
    throw new Error(`Shipment not found: ${shipmentId}`);
  }

  const shipment = shipmentResult.data;
  let container_count = containerResult.count ?? 0;

  // Bug fix: a shipment with a denormalized container_number but no child
  // container rows still represents one container — keep the detail header
  // consistent with the dashboard (which reads shipments.container_number).
  if (container_count === 0 && shipment.container_number) {
    container_count = 1;
  }

  // Fetch MBL data if this shipment is linked to a Master Bill
  let mblData: {
    master_bill_id: string | null;
    mbl_number: string | null;
    mbl_carrier: string | null;
    mbl_vessel: string | null;
    mbl_voyage: string | null;
    mbl_etd: string | null;
    mbl_atd: string | null;
    mbl_eta: string | null;
    mbl_ata: string | null;
  } = {
    master_bill_id: shipment.master_bill_id ?? null,
    mbl_number: null,
    mbl_carrier: null,
    mbl_vessel: null,
    mbl_voyage: null,
    mbl_etd: null,
    mbl_atd: null,
    mbl_eta: null,
    mbl_ata: null,
  };

  if (shipment.master_bill_id) {
    const { data: mbl } = await client
      .from('master_bills')
      .select('mbl_number, carrier, vessel, voyage, etd, atd, eta, ata')
      .eq('id', shipment.master_bill_id)
      .single();

    if (mbl) {
      mblData = {
        master_bill_id: shipment.master_bill_id,
        mbl_number: mbl.mbl_number,
        mbl_carrier: mbl.carrier,
        mbl_vessel: mbl.vessel,
        mbl_voyage: mbl.voyage,
        mbl_etd: mbl.etd,
        mbl_atd: mbl.atd,
        mbl_eta: mbl.eta,
        mbl_ata: mbl.ata,
      };
    }
  }

  // Map the 13 milestone date fields into MilestoneItem[]
  const milestones: MilestoneItem[] = MILESTONES_CONFIG.map((config) => {
    const rawValue = shipment[config.key];
    let date = typeof rawValue === 'string' ? rawValue : null;
    let inherited = false;

    // When linked to an MBL, In Transit milestones (ETA/ATA) are owned by
    // the MBL level — use MBL dates if available, mark as inherited either way
    // so the pencil edit icon is hidden regardless of whether dates exist
    if (mblData.master_bill_id) {
      if (config.key === 'eta') {
        if (mblData.mbl_eta) {
          date = mblData.mbl_eta;
        }
        inherited = true;
      } else if (config.key === 'ata') {
        if (mblData.mbl_ata) {
          date = mblData.mbl_ata;
        }
        inherited = true;
      }
    }

    return {
      key: config.key as string,
      label: config.label,
      date,
      phase: config.phase,
      status: date !== null ? 'complete' : 'pending',
      inherited,
    };
  });

  return {
    ...shipment,
    container_count,
    milestones,
    vendor_name: null, // vendor_relationships join deferred to a later plan
    ...mblData,
  };
}

/**
 * Fetch all containers for a shipment (read-only).
 * Returns an empty array if the shipment has no containers.
 */
export async function getShipmentContainers(
  shipmentId: string,
  accountId: string,
): Promise<ContainerItem[]> {
  const client = getSupabaseServerClient();

  const { data, error } = await client
    .from('shipment_containers')
    .select('id, container_number, container_type, seal_number, created_at')
    .eq('shipment_id', shipmentId)
    // account scoping handled by the shipment_containers RLS party policy (Model 2)
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(`Failed to fetch containers: ${error.message}`);
  }

  const containers = (data ?? []).map((row) => ({
    id: row.id,
    container_number: row.container_number,
    container_type: row.container_type ?? null,
    seal_number: row.seal_number ?? null,
    created_at: row.created_at ?? '',
  }));

  if (containers.length > 0) {
    return containers;
  }

  // Bug fix: some shipments carry a denormalized `container_number` on the
  // shipments row (what the dashboard list shows) but have no rows in the
  // `shipment_containers` child table. Without this fallback the detail page
  // shows "No containers" even though the list shows a container. Surface the
  // shipment's own container_number so both views are consistent.
  // (Synthetic id — ContainerSection is read-only display only.)
  const { data: shipment } = await client
    .from('shipments')
    .select('container_number')
    .eq('id', shipmentId)
    .single();

  if (shipment?.container_number) {
    return [
      {
        id: `legacy-${shipmentId}`,
        container_number: shipment.container_number,
        container_type: null,
        seal_number: null,
        created_at: '',
      },
    ];
  }

  return containers;
}
