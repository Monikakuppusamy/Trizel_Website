'use server';

import 'server-only';

import { revalidatePath } from 'next/cache';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

import { describeError } from '../po-error';
import { isPoAutoAcceptEnabled } from './po-assignment-settings';
import {
  AssignPoToLspSchema,
  CancelPoAssignmentSchema,
} from './po-assignment-schemas';

/**
 * assignPoToLspAction — the shipper assigns a PO to an LSP for a chosen lane.
 * RLS additionally enforces that the caller can manage POs on the shipper account.
 */
export const assignPoToLspAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const adminClient = getSupabaseServerAdminClient();
    const logger = await getLogger();
    const ctx = {
      name: 'po.assignment.assign',
      purchaseOrderId: data.purchaseOrderId,
      lspAccountId: data.lspAccountId,
      userId: user.id,
    };

    try {
      // Permission: shipper must be able to manage POs on this account
      const { data: canManage } = await client.rpc('has_permission', {
        user_id: user.id,
        account_id: data.accountId,
        permission_name: 'purchase_orders.manage',
      });

      if (!canManage) {
        return {
          success: false,
          error: 'You do not have permission to assign purchase orders.',
        };
      }

      // Guard: confirm the PO belongs to this shipper account
      const { data: po } = await client
        .from('purchase_orders')
        .select('id, po_number')
        .eq('id', data.purchaseOrderId)
        .eq('account_id', data.accountId)
        .maybeSingle();

      if (!po) {
        return { success: false, error: 'Purchase order not found.' };
      }

      // Guard: only one active (pending/accepted) assignment per PO
      const { data: existing } = await client
        .from('po_lsp_assignments')
        .select('id, status')
        .eq('purchase_order_id', data.purchaseOrderId)
        .in('status', ['pending', 'accepted'])
        .maybeSingle();

      if (existing) {
        return {
          success: false,
          error:
            'This purchase order already has an active assignment. Cancel it before reassigning.',
        };
      }

      // PO module config: when auto-accept is enabled, the assignment is created
      // already 'accepted' (no LSP action needed). No shipment is auto-created in
      // this path — shipment auto-generation is tied to the LSP-accept step.
      const autoAccept = await isPoAutoAcceptEnabled();

      const { data: inserted, error } = await client
        .from('po_lsp_assignments')
        .insert({
          purchase_order_id: data.purchaseOrderId,
          shipper_account_id: data.accountId,
          lsp_account_id: data.lspAccountId,
          vendor_relationship_id: data.vendorRelationshipId ?? null,
          rate_card_id: data.rateCardId ?? null,
          lane_pair_id: data.lanePairId ?? null,
          notes: data.notes ?? null,
          assigned_by: user.id,
          status: autoAccept ? 'accepted' : 'pending',
          responded_by: autoAccept ? user.id : null,
          responded_at: autoAccept ? new Date().toISOString() : null,
        })
        .select('id')
        .single();

      if (error) throw error;

      // Notify the LSP account (non-fatal)
      try {
        const { data: lspAccount } = await client
          .from('accounts')
          .select('slug')
          .eq('id', data.lspAccountId)
          .maybeSingle();

        await adminClient.from('notifications').insert({
          account_id: data.lspAccountId,
          type: 'info',
          body: `You have been assigned purchase order ${po.po_number}`,
          link: lspAccount?.slug
            ? `/home/${lspAccount.slug}/assigned-pos`
            : null,
        });
      } catch (notifyError) {
        logger.warn({ ...ctx, error: notifyError }, 'Failed to notify LSP');
      }

      revalidatePath('/home/[account]/purchase-orders', 'page');

      return { success: true, data: { id: inserted.id } };
    } catch (error) {
      logger.error({ ...ctx, error: describeError(error) }, 'Failed to assign PO to LSP');
      return {
        success: false,
        error: 'Failed to assign purchase order.',
      };
    }
  },
  {
    auth: true,
    schema: AssignPoToLspSchema,
  },
);

/**
 * cancelPoAssignmentAction — the shipper withdraws a pending/accepted assignment.
 * Re-assignment is allowed afterwards.
 *
 * Cancel-after-accept (Section 6): when an *accepted* assignment is cancelled we
 * void its auto-created shipment (status → 'cancelled', making it read-only for
 * BOTH parties), but only if the shipment has not progressed past 'created' — a
 * started shipment can no longer be cancelled (business rule). The old LSP keeps
 * read-only visibility of the voided shipment (vendor_relationship_id retained).
 */
export const cancelPoAssignmentAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const logger = await getLogger();
    const ctx = {
      name: 'po.assignment.cancel',
      assignmentId: data.assignmentId,
      userId: user.id,
    };

    try {
      // Permission: withdrawing an assignment is the shipper's, so this is the same check assignPoToLspAction makes,
      // on the shipper account the assignment is filtered by below (TRZ-314).
      const { data: canManage } = await client.rpc('has_permission', {
        user_id: user.id,
        account_id: data.accountId,
        permission_name: 'purchase_orders.manage',
      });

      if (!canManage) {
        return {
          success: false,
          error: 'You do not have permission to cancel purchase order assignments.',
        };
      }

      // The service-role client is built only after the gate, and used only for the LSP notification below.
      const adminClient = getSupabaseServerAdminClient();

      const { data: assignment } = await client
        .from('po_lsp_assignments')
        .select('id, lsp_account_id, purchase_order_id, status, shipment_id')
        .eq('id', data.assignmentId)
        .eq('shipper_account_id', data.accountId)
        .maybeSingle();

      if (!assignment) {
        return { success: false, error: 'Assignment not found.' };
      }

      if (!['pending', 'accepted'].includes(assignment.status)) {
        return {
          success: false,
          error: 'Only pending or accepted assignments can be cancelled.',
        };
      }

      // Cancel-after-accept: void the assignment's shipment (if any).
      if (assignment.status === 'accepted' && assignment.shipment_id) {
        const { data: shipment } = await client
          .from('shipments')
          .select('id, status')
          .eq('id', assignment.shipment_id)
          .maybeSingle();

        if (shipment) {
          if (shipment.status === 'cancelled') {
            return {
              success: false,
              error: 'This shipment has already been cancelled.',
            };
          }

          // Block once the shipment has progressed past 'created' (started).
          if (shipment.status !== 'created') {
            return {
              success: false,
              error:
                'This shipment has already started and can no longer be cancelled.',
            };
          }

          const { error: voidError } = await client
            .from('shipments')
            .update({ status: 'cancelled', updated_by: user.id })
            .eq('id', shipment.id)
            // keep vendor_relationship_id so the old LSP retains read-only history
            .eq('status', 'created');

          if (voidError) throw voidError;
        }
      }

      const { error } = await client
        .from('po_lsp_assignments')
        .update({
          status: 'cancelled',
          responded_by: user.id,
          responded_at: new Date().toISOString(),
        })
        .eq('id', data.assignmentId)
        .eq('shipper_account_id', data.accountId);

      if (error) throw error;

      // Notify the LSP (non-fatal)
      try {
        const [{ data: lspAccount }, { data: po }] = await Promise.all([
          client.from('accounts').select('slug').eq('id', assignment.lsp_account_id).maybeSingle(),
          client.from('purchase_orders').select('po_number').eq('id', assignment.purchase_order_id).maybeSingle(),
        ]);

        await adminClient.from('notifications').insert({
          account_id: assignment.lsp_account_id,
          type: 'info',
          body: `Purchase order ${po?.po_number ?? ''} assignment was cancelled`,
          link: lspAccount?.slug ? `/home/${lspAccount.slug}/assigned-pos` : null,
        });
      } catch (notifyError) {
        logger.warn({ ...ctx, error: notifyError }, 'Failed to notify LSP of cancellation');
      }

      revalidatePath('/home/[account]/purchase-orders', 'page');

      return { success: true };
    } catch (error) {
      logger.error({ ...ctx, error: describeError(error) }, 'Failed to cancel PO assignment');
      return {
        success: false,
        error: 'Failed to cancel assignment.',
      };
    }
  },
  {
    auth: true,
    schema: CancelPoAssignmentSchema,
  },
);
