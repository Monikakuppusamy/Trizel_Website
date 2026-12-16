'use server';

import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import {
  getShipmentListData,
  type ShipmentListFilters,
  type ShipmentListData,
} from './shipment-queries';
import { createShipment, updateShipment } from './shipment-mutations';
import {
  globalHierarchySearch,
  type HierarchySearchResult,
} from './hierarchy-search';

// ----------------------------------------------------------------
// Zod schema — mirrors ShipmentListFilters + accountId for access check
// ----------------------------------------------------------------

const ShipmentListFiltersSchema = z.object({
  accountId: z.string().uuid(),
  tab: z
    .enum(['all', 'at_risk', 'origin', 'in_transit', 'final_mile', 'delayed', 'delivered'])
    .default('all'),
  search: z.string().default(''),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(100).default(50),
  destinationFilter: z.string().optional(),
  lspFilter: z.string().uuid().nullable().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  sortBy: z.enum(['eta', 'etd', 'at_risk']).nullable().optional(),
  sortDirection: z.enum(['asc', 'desc']).nullable().optional(),
});

// ----------------------------------------------------------------
// Server action
// ----------------------------------------------------------------

/**
 * fetchShipmentsAction — client-side server action for the shipment list page.
 *
 * Called when the user changes tabs, types in search, or adjusts filters.
 * Wraps getShipmentListData with:
 *   - auth enforcement via enhanceAction (auth: true)
 *   - Zod validation of all filter inputs
 *   - Fail-fast account access check before the heavier query
 *
 * RLS on the shipments table provides the final enforcement layer.
 */
export const fetchShipmentsAction = enhanceAction(
  async function (data): Promise<ShipmentListData> {
    const { accountId, ...filters } = data;

    // Fail fast: verify the calling user has access to the account.
    // RLS will also enforce this at the query level, but this provides
    // a clear error message before running the heavier shipment queries.
    const client = getSupabaseServerClient();
    const { data: account, error: accountError } = await client
      .from('accounts')
      .select('id')
      .eq('id', accountId)
      .single();

    if (accountError || !account) {
      throw new Error('Account not found or access denied');
    }

    return getShipmentListData(accountId, filters as ShipmentListFilters);
  },
  {
    auth: true,
    schema: ShipmentListFiltersSchema,
  },
);

// ----------------------------------------------------------------
// Hierarchy search schema & action
// ----------------------------------------------------------------

const HierarchySearchSchema = z.object({
  query: z.string().min(2).max(100),
  accountId: z.string().uuid(),
  accountSlug: z.string().min(1),
});

/**
 * hierarchySearchAction — client-side server action for global hierarchy search.
 *
 * Called when the user types in the global search bar (2+ characters).
 * Wraps globalHierarchySearch with auth enforcement and account access check.
 */
export const hierarchySearchAction = enhanceAction(
  async function (data): Promise<HierarchySearchResult[]> {
    const client = getSupabaseServerClient();
    const { data: account, error: accountError } = await client
      .from('accounts')
      .select('id')
      .eq('id', data.accountId)
      .single();

    if (accountError || !account) {
      throw new Error('Account not found or access denied');
    }

    return globalHierarchySearch(data.query, data.accountId, data.accountSlug);
  },
  {
    auth: true,
    schema: HierarchySearchSchema,
  },
);

// ----------------------------------------------------------------
// Create / Update schemas
// ----------------------------------------------------------------

const CreateShipmentSchema = z.object({
  accountId: z.string().uuid(),
  poNumber: z
    .string()
    .min(1, 'PO number is required')
    .max(50, 'PO number must be 50 characters or less'),
  orderPlacementDate: z.string().min(1, 'Order placement date is required'),
  originLocation: z.string().max(255).optional(),
  destinationLocation: z.string().max(255).optional(),
  // Port codes from the searchable picker (resolved to name + code server-side).
  originLocationCode: z.string().max(20).optional(),
  destinationLocationCode: z.string().max(20).optional(),
  notes: z.string().optional(),
  // Phase 26: When user selects a PO from autocomplete, its ID is passed here
  // to create a po_shipment_links junction record automatically (D-09).
  purchaseOrderId: z.string().uuid().optional(),
  // Model 2: optionally share the new shipment with a counterparty (LSP/customer)
  // at creation time by linking the vendor relationship.
  vendorRelationshipId: z.string().uuid().optional(),
});

const UpdateShipmentSchema = z.object({
  shipmentId: z.string().uuid(),
  accountId: z.string().uuid(),
  originLocation: z.string().max(255).optional(),
  destinationLocation: z.string().max(255).optional(),
  originLocationCode: z.string().max(20).optional(),
  destinationLocationCode: z.string().max(20).optional(),
  notes: z.string().optional(),
  status: z
    .enum([
      'created',
      'booked',
      'in_transit',
      'arrived',
      'customs',
      'delivered',
      'completed',
    ])
    .optional(),
});

// ----------------------------------------------------------------
// Mutation server actions
// ----------------------------------------------------------------

/**
 * createShipmentAction — creates a new shipment with business rule validation.
 *
 * Business rules enforced:
 *   - BR-01: Order placement date must not be in the future
 *   - BR-11: Duplicate PO number per account is rejected
 *
 * Returns { id, po_number } on success.
 * Throws descriptive error on validation failure (caught by client form).
 */
export const createShipmentAction = enhanceAction(
  async function (data, user) {
    const {
      accountId,
      poNumber,
      orderPlacementDate,
      originLocation,
      destinationLocation,
      originLocationCode,
      destinationLocationCode,
      notes,
      purchaseOrderId,
      vendorRelationshipId,
    } = data;

    // Verify user has access to this account
    const client = getSupabaseServerClient();
    const { data: account, error: accountError } = await client
      .from('accounts')
      .select('id')
      .eq('id', accountId)
      .single();

    if (accountError || !account) {
      throw new Error('Account not found or access denied');
    }

    const result = await createShipment(
      {
        accountId,
        poNumber,
        orderPlacementDate,
        originLocation,
        destinationLocation,
        originLocationCode,
        destinationLocationCode,
        notes,
        vendorRelationshipId,
      },
      user.id,
    );

    // Phase 26 (D-09): If a PO was selected from autocomplete, create the junction record.
    // Free-text PO number entry does not create a junction record.
    if (purchaseOrderId) {
      const linkClient = getSupabaseServerClient();
      await linkClient
        .from('po_shipment_links')
        .insert({
          account_id: accountId,
          purchase_order_id: purchaseOrderId,
          shipment_id: result.id,
        });
    }

    return result;
  },
  {
    auth: true,
    schema: CreateShipmentSchema,
  },
);

/**
 * updateShipmentAction — updates editable fields on a shipment.
 *
 * Editable fields: destination_location, notes, status.
 * Cross-account (Model 2): either party — the shipment's shipper or its linked
 * LSP — may update. The shipment is loaded by id (RLS party policy), the acting
 * user is authorized as a managing party, and the write targets the shipment's
 * owning account so RLS and history stay consistent.
 */
export const updateShipmentAction = enhanceAction(
  async function (data, user) {
    const {
      shipmentId,
      originLocation,
      destinationLocation,
      originLocationCode,
      destinationLocationCode,
      notes,
      status,
    } = data;

    const client = getSupabaseServerClient();

    // Load the shipment by id — RLS party policy ensures only the shipper or
    // linked LSP can read it.
    const { data: shipment, error: shipmentError } = await client
      .from('shipments')
      .select('id, account_id, vendor_relationship_id')
      .eq('id', shipmentId)
      .single();

    if (shipmentError || !shipment) {
      throw new Error('Shipment not found or access denied');
    }

    const ownerAccountId = shipment.account_id as string;

    // Authorize the acting user as a managing party AND reject voided (cancelled)
    // shipments — they are read-only for everyone (Section 6). Defence-in-depth:
    // the BEFORE UPDATE trigger on shipments also hard-blocks cancelled writes.
    const { data: canManage } = await client.rpc('is_shipment_manageable', {
      p_shipment_id: shipmentId,
    });

    if (!canManage) {
      throw new Error(
        'You do not have permission to update this shipment, or it has been cancelled',
      );
    }

    await updateShipment(
      {
        shipmentId,
        accountId: ownerAccountId,
        originLocation,
        destinationLocation,
        originLocationCode,
        destinationLocationCode,
        notes,
        status,
      },
      user.id,
    );

    return { success: true };
  },
  {
    auth: true,
    schema: UpdateShipmentSchema,
  },
);
