'use server';

import { revalidatePath } from 'next/cache';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import {
  LinkShipmentToPoSchema,
  SearchPurchaseOrdersSchema,
  SearchShipmentsForLinkSchema,
  UnlinkShipmentFromPoSchema,
  UpdatePoStatusSchema,
  VALID_STATUS_TRANSITIONS,
} from '../po-schemas';
import {
  searchActivePurchaseOrders,
  searchShipmentsForLink,
} from './po-queries';

// --------------------------------------------------------
// Phase 26: PO-Shipment Linkage server actions
// --------------------------------------------------------

/**
 * searchPurchaseOrdersAction — autocomplete search for active POs.
 * Called from the create-shipment dialog combobox (D-05, D-06).
 */
export const searchPurchaseOrdersAction = enhanceAction(
  async function (data) {
    return searchActivePurchaseOrders(data.accountId, data.query);
  },
  {
    auth: true,
    schema: SearchPurchaseOrdersSchema,
  },
);

/**
 * linkShipmentToPo — creates a po_shipment_links record joining a PO and a shipment.
 * Used when a user manually links a shipment from the PO detail page (D-12).
 */
export const linkShipmentToPo = enhanceAction(
  async function (data) {
    const client = getSupabaseServerClient();

    const { data: inserted, error } = await client
      .from('po_shipment_links')
      .insert({
        account_id: data.accountId,
        purchase_order_id: data.purchaseOrderId,
        shipment_id: data.shipmentId,
      })
      .select('id')
      .single();

    if (error) throw error;
    if (!inserted) throw new Error('Failed to insert link');

    revalidatePath('/home/[account]/purchase-orders');

    return { success: true, data: { id: inserted.id } };
  },
  {
    auth: true,
    schema: LinkShipmentToPoSchema,
  },
);

/**
 * unlinkShipmentFromPo — removes a po_shipment_links record by link ID.
 * Used when a user unlinks a shipment from the PO detail page (D-13).
 */
export const unlinkShipmentFromPo = enhanceAction(
  async function (data) {
    const client = getSupabaseServerClient();

    const { error } = await client
      .from('po_shipment_links')
      .delete()
      .eq('id', data.linkId)
      .eq('account_id', data.accountId);

    if (error) throw error;

    revalidatePath('/home/[account]/purchase-orders');

    return { success: true };
  },
  {
    auth: true,
    schema: UnlinkShipmentFromPoSchema,
  },
);

/**
 * searchShipmentsForLinkAction — search existing shipments to link to a PO.
 * Used in the manual link flow on the PO detail page (D-12).
 */
export const searchShipmentsForLinkAction = enhanceAction(
  async function (data) {
    return searchShipmentsForLink(data.accountId, data.query, data.excludePoId);
  },
  {
    auth: true,
    schema: SearchShipmentsForLinkSchema,
  },
);

// --------------------------------------------------------
// Phase 27: PO Status Management server actions
// --------------------------------------------------------

/**
 * updatePoStatusAction — validates and applies a PO status transition,
 * then writes an audit log entry.
 *
 * Valid transitions:
 *   draft -> active (legacy — multi-PO upload now creates POs directly in active status)
 *   active -> shipped | closed
 *   shipped -> closed
 *   closed -> (none — terminal state)
 */
export const updatePoStatusAction = enhanceAction(
  async function (data, user) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const client = getSupabaseServerClient() as any;

    // 1. Fetch current PO status
    const { data: po, error: poError } = await client
      .from('purchase_orders')
      .select('id, status')
      .eq('id', data.purchaseOrderId)
      .eq('account_id', data.accountId)
      .single();

    if (poError || !po) throw new Error('Purchase order not found');

    // 2. Validate transition using VALID_STATUS_TRANSITIONS
    const currentStatus = po.status as string;
    const validNextStatuses = VALID_STATUS_TRANSITIONS[currentStatus] ?? [];
    if (!validNextStatuses.includes(data.newStatus)) {
      throw new Error(
        `Invalid status transition: ${currentStatus} -> ${data.newStatus}`,
      );
    }

    // 3. Update status
    const { error: updateError } = await client
      .from('purchase_orders')
      .update({ status: data.newStatus })
      .eq('id', data.purchaseOrderId)
      .eq('account_id', data.accountId);

    if (updateError) throw updateError;

    // 4. Write audit log entry (non-fatal — log error but don't fail the action)
    const { error: auditError } = await client
      .from('po_audit_log')
      .insert({
        account_id: data.accountId,
        purchase_order_id: data.purchaseOrderId,
        field_name: 'status',
        old_value: currentStatus,
        new_value: data.newStatus,
        changed_by: user.id,
        change_source: 'user',
      });

    if (auditError) {
      // Audit log failure should not roll back the status update
      console.error('[updatePoStatusAction] Failed to write audit log entry:', auditError);
    }

    // 5. Revalidate the PO list and detail pages
    revalidatePath('/home/[account]/purchase-orders');

    return { success: true };
  },
  {
    auth: true,
    schema: UpdatePoStatusSchema,
  },
);
