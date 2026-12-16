import 'server-only';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

export interface ContainerParentShipment {
  id: string;
  shipment_number: string | null;
  po_number: string | null;
  status: string;
  phase: string;
  destination_location: string | null;
  customs_clearance_date: string | null;
  target_delivery_date: string | null;
  actual_delivery_date: string | null;
  empty_return_date: string | null;
}

export interface ContainerParentMbl {
  id: string;
  mbl_number: string;
  carrier: string | null;
  vessel: string | null;
  voyage: string | null;
  route: string | null;
  etd: string | null;
  atd: string | null;
  eta: string | null;
  ata: string | null;
  status: string;
}

export interface ContainerDetail {
  id: string;
  container_number: string;
  container_type: string | null;
  seal_number: string | null;
  shipment_id: string;
  account_id: string;
  // Physical milestones
  empty_pickup_date: string | null;
  container_loading_date: string | null;
  gate_in_date: string | null;
  // Parent hierarchy
  parent_shipment: ContainerParentShipment;
  parent_mbl: ContainerParentMbl | null;
  created_at: string;
}

// ----------------------------------------------------------------
// Query functions
// ----------------------------------------------------------------

/**
 * Fetch full container detail with parent shipment and MBL hierarchy traversal.
 * Throws if the container is not found or does not belong to the account.
 */
export async function getContainerDetail(
  containerId: string,
  accountId: string,
): Promise<ContainerDetail> {
  const client = getSupabaseServerClient();

  // Fetch container row
  const { data: container, error: containerError } = await client
    .from('shipment_containers')
    .select(
      'id, container_number, container_type, seal_number, shipment_id, account_id, empty_pickup_date, container_loading_date, gate_in_date, created_at',
    )
    .eq('id', containerId)
    // RLS party policy enforces access (shipper or linked LSP) — Model 2
    .single();

  if (containerError || !container) {
    throw new Error(`Container not found: ${containerId}`);
  }

  // Fetch parent shipment
  const { data: shipment, error: shipmentError } = await client
    .from('shipments')
    .select('id, shipment_number, po_number, status, phase, master_bill_id, destination_location, customs_clearance_date, target_delivery_date, actual_delivery_date, empty_return_date')
    .eq('id', container.shipment_id)
    .single();

  if (shipmentError || !shipment) {
    throw new Error(
      `Parent shipment not found for container: ${containerId}`,
    );
  }

  // Conditionally fetch parent MBL if shipment is linked to one
  let parent_mbl: ContainerParentMbl | null = null;

  if (shipment.master_bill_id) {
    const { data: mbl } = await client
      .from('master_bills')
      .select(
        'id, mbl_number, carrier, vessel, voyage, route, etd, atd, eta, ata, status',
      )
      .eq('id', shipment.master_bill_id)
      .single();

    if (mbl) {
      parent_mbl = {
        id: mbl.id,
        mbl_number: mbl.mbl_number,
        carrier: mbl.carrier,
        vessel: mbl.vessel,
        voyage: mbl.voyage,
        route: mbl.route,
        etd: mbl.etd,
        atd: mbl.atd,
        eta: mbl.eta,
        ata: mbl.ata,
        status: mbl.status,
      };
    }
  }

  return {
    id: container.id,
    container_number: container.container_number,
    container_type: container.container_type ?? null,
    seal_number: container.seal_number ?? null,
    shipment_id: container.shipment_id,
    account_id: container.account_id,
    empty_pickup_date: container.empty_pickup_date ?? null,
    container_loading_date: container.container_loading_date ?? null,
    gate_in_date: container.gate_in_date ?? null,
    parent_shipment: {
      id: shipment.id,
      shipment_number: shipment.shipment_number,
      po_number: shipment.po_number,
      status: shipment.status,
      phase: shipment.phase,
      destination_location: shipment.destination_location ?? null,
      customs_clearance_date: shipment.customs_clearance_date ?? null,
      target_delivery_date: shipment.target_delivery_date ?? null,
      actual_delivery_date: shipment.actual_delivery_date ?? null,
      empty_return_date: shipment.empty_return_date ?? null,
    },
    parent_mbl,
    created_at: container.created_at ?? '',
  };
}
