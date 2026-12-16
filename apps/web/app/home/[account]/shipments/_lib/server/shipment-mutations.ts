import 'server-only';

import { SupabaseClient } from '@supabase/supabase-js';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { Database } from '~/lib/database.types';

import { recalculateShipmentRisk } from './risk-engine';
import { resolveLocationByCode } from './shipment-location';

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

export interface CreateShipmentInput {
  accountId: string;
  poNumber: string;
  orderPlacementDate: string; // ISO date string (YYYY-MM-DD)
  originLocation?: string;
  destinationLocation?: string;
  // Port CODES from the searchable picker; resolved to the canonical name + code.
  originLocationCode?: string;
  destinationLocationCode?: string;
  notes?: string;
  // Model 2: optionally share with a counterparty (LSP/customer) at creation.
  vendorRelationshipId?: string;
}

export interface UpdateShipmentInput {
  shipmentId: string;
  accountId: string;
  originLocation?: string;
  destinationLocation?: string;
  // Port CODES from the searchable picker; resolved to the canonical name + code.
  originLocationCode?: string;
  destinationLocationCode?: string;
  notes?: string;
  status?:
    | 'created'
    | 'booked'
    | 'in_transit'
    | 'arrived'
    | 'customs'
    | 'delivered'
    | 'completed';
}

export interface CreateShipmentResult {
  id: string;
  po_number: string | null;
}

// ----------------------------------------------------------------
// Business Rule Validation
// ----------------------------------------------------------------

/**
 * BR-01: Order placement date must not be in the future.
 * Compares against today (server time, date-only — no timezone edge case).
 */
export function validateOrderPlacementDate(dateStr: string): string | null {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const orderDate = new Date(dateStr + 'T00:00:00');
  if (orderDate > today) {
    return 'Order placement date cannot be in the future';
  }
  return null;
}

/**
 * BR-11: Duplicate PO number per account is rejected.
 * Checks the shipments table for an existing row with the same (account_id, po_number).
 * The DB has a UNIQUE(account_id, po_number) constraint as a safety net,
 * but we check beforehand to return a friendly error message.
 */
export async function checkDuplicatePo(
  accountId: string,
  poNumber: string,
): Promise<string | null> {
  const client = getSupabaseServerClient();
  const { data, error } = await client
    .from('shipments')
    .select('id')
    .eq('account_id', accountId)
    .eq('po_number', poNumber)
    .maybeSingle();

  if (error) {
    throw new Error('Failed to check for duplicate PO number');
  }

  if (data) {
    return `PO number "${poNumber}" already exists for this account`;
  }

  return null;
}

// ----------------------------------------------------------------
// Mutations
// ----------------------------------------------------------------

/**
 * Resolve an origin/destination port for storage. When a picker code is given,
 * look it up in public.locations and return the canonical {code, name}; if the
 * code can't be resolved it is kept as-is with the provided name as fallback.
 * When no code is given, the free-text name (if any) is kept with a null code.
 */
async function resolvePort(
  client: SupabaseClient<Database>,
  code: string | null | undefined,
  name: string | null | undefined,
): Promise<{ code: string | null; name: string | null }> {
  if (code !== undefined && code !== null && code !== '') {
    const loc = await resolveLocationByCode(client, code);
    if (loc) return { code: loc.code, name: loc.name };
    return { code, name: name || code };
  }
  return { code: null, name: name || null };
}

/**
 * Create a new shipment with business rule validation.
 * - Validates order placement date is not in the future (BR-01)
 * - Checks for duplicate PO number per account (BR-11)
 * - Inserts into shipments table with status='created', phase='origin'
 */
export async function createShipment(
  input: CreateShipmentInput,
  userId: string,
): Promise<CreateShipmentResult> {
  // BR-01: Future date validation
  const dateError = validateOrderPlacementDate(input.orderPlacementDate);
  if (dateError) {
    throw new Error(dateError);
  }

  // NOTE: BR-11 (duplicate PO check) removed in Phase 26 (D-04).
  // The UNIQUE(account_id, po_number) constraint on shipments was dropped.
  // One PO number can now appear on multiple shipments (split-container scenario).
  // PO linkage is managed via the po_shipment_links junction table instead.

  const client = getSupabaseServerClient();

  // Resolve picker codes to the canonical {code, name} pair (denormalized store).
  const origin = await resolvePort(
    client,
    input.originLocationCode,
    input.originLocation,
  );
  const destination = await resolvePort(
    client,
    input.destinationLocationCode,
    input.destinationLocation,
  );

  const { data, error } = await client
    .from('shipments')
    .insert({
      account_id: input.accountId,
      po_number: input.poNumber,
      order_placement_date: input.orderPlacementDate,
      origin_location: origin.name,
      origin_location_code: origin.code,
      destination_location: destination.name,
      destination_location_code: destination.code,
      notes: input.notes || null,
      vendor_relationship_id: input.vendorRelationshipId || null,
      status: 'created',
      phase: 'origin',
      is_at_risk: false,
      created_by: userId,
      updated_by: userId,
    })
    .select('id, po_number')
    .single();

  if (error) {
    console.error('Error creating shipment:', error);
    throw new Error('Failed to create shipment');
  }

  // BR-03/BR-05/BR-06: Auto-calculate target delivery date and risk flags
  const riskClient = getSupabaseServerClient();
  await recalculateShipmentRisk(riskClient, data.id, input.accountId);

  return { id: data.id, po_number: data.po_number };
}

/**
 * Update editable fields on an existing shipment.
 * CORE-05: Edit shipment fields (destination, notes, status).
 */
export async function updateShipment(
  input: UpdateShipmentInput,
  userId: string,
): Promise<void> {
  const client = getSupabaseServerClient();

  const updates: Record<string, unknown> = {
    updated_by: userId,
  };

  // Origin/destination: prefer the picker code (resolved to canonical code +
  // name); fall back to free-text name when only a name is provided.
  if (input.originLocationCode !== undefined) {
    const r = await resolvePort(client, input.originLocationCode, input.originLocation);
    updates.origin_location_code = r.code;
    updates.origin_location = r.name;
  } else if (input.originLocation !== undefined) {
    updates.origin_location = input.originLocation || null;
  }
  if (input.destinationLocationCode !== undefined) {
    const r = await resolvePort(
      client,
      input.destinationLocationCode,
      input.destinationLocation,
    );
    updates.destination_location_code = r.code;
    updates.destination_location = r.name;
  } else if (input.destinationLocation !== undefined) {
    updates.destination_location = input.destinationLocation || null;
  }
  if (input.notes !== undefined) {
    updates.notes = input.notes || null;
  }
  if (input.status !== undefined) {
    updates.status = input.status;
  }

  const { error } = await client
    .from('shipments')
    .update(updates)
    .eq('id', input.shipmentId)
    .eq('account_id', input.accountId);

  if (error) {
    console.error('Error updating shipment:', error);
    throw new Error('Failed to update shipment');
  }
}
