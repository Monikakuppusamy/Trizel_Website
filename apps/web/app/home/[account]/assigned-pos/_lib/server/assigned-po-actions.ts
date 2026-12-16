'use server';

import 'server-only';

import { revalidatePath } from 'next/cache';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

import { z } from 'zod';

import {
  AcceptPoAssignmentSchema,
  DeclinePoAssignmentSchema,
} from '../../../purchase-orders/_lib/server/po-assignment-schemas';
import { isShipmentAutoGenerateEnabled } from '../../../purchase-orders/_lib/server/po-assignment-settings';
import { getAssignedPoDetail } from './assigned-po-queries';

/**
 * getAssignedPoDetailAction — loads full detail (line items, lane, charges) for a
 * single assigned PO, for the LSP detail dialog.
 */
export const getAssignedPoDetailAction = enhanceAction(
  async function (data) {
    const detail = await getAssignedPoDetail(data.assignmentId, data.accountId);
    if (!detail) {
      return { success: false as const, error: 'Assignment not found.' };
    }
    return { success: true as const, data: detail };
  },
  {
    auth: true,
    schema: z.object({
      accountId: z.string().uuid(),
      assignmentId: z.string().uuid(),
    }),
  },
);

/**
 * acceptPoAssignmentAction — the LSP accepts a PO assigned to them.
 * On accept we auto-create a draft shipment (in the shipper's account, tagged
 * with the chosen vendor relationship) and link it to the PO, so the next step
 * (shipment) starts mostly pre-filled. If a shipment is already linked to the PO
 * we reuse it instead of creating a duplicate.
 */
export const acceptPoAssignmentAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const adminClient = getSupabaseServerAdminClient();
    const logger = await getLogger();
    const ctx = {
      name: 'po.assignment.accept',
      assignmentId: data.assignmentId,
      lspAccountId: data.accountId,
      userId: user.id,
    };

    try {
      // Authorization: caller must be a member of the LSP account
      const { data: isMember } = await client.rpc('has_role_on_account', {
        account_id: data.accountId,
      });
      if (!isMember) {
        return { success: false, error: 'You do not have access to this account.' };
      }

      // Load the assignment (RLS lets the LSP read its own assignments)
      const { data: assignment } = await client
        .from('po_lsp_assignments')
        .select(
          'id, status, shipper_account_id, purchase_order_id, vendor_relationship_id',
        )
        .eq('id', data.assignmentId)
        .eq('lsp_account_id', data.accountId)
        .maybeSingle();

      if (!assignment) {
        return { success: false, error: 'Assignment not found.' };
      }
      if (assignment.status !== 'pending') {
        return {
          success: false,
          error: `This assignment is already ${assignment.status}.`,
        };
      }

      // Mark accepted (RLS update policy allows the LSP)
      const { error: updateError } = await client
        .from('po_lsp_assignments')
        .update({
          status: 'accepted',
          responded_by: user.id,
          responded_at: new Date().toISOString(),
        })
        .eq('id', data.assignmentId)
        .eq('lsp_account_id', data.accountId);

      if (updateError) throw updateError;

      // --- Auto-create / reuse a draft shipment in the shipper account ---
      // Reads/writes on the shipper account use the admin client (the LSP has no
      // RLS rights there); this is gated by the verified assignment above.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const admin = adminClient as any;

      const { data: po } = await admin
        .from('purchase_orders')
        .select('id, po_number, store_name, country')
        .eq('id', assignment.purchase_order_id)
        .maybeSingle();

      let shipmentId: string | null = null;
      let createdShipment = false;

      // Shipment module config: only auto-create the draft shipment when
      // shipment_auto_generate is ON (default). When OFF, accept the PO but skip
      // shipment creation (shipments are created via another flow).
      const shipmentAutoGenerate = await isShipmentAutoGenerateEnabled();

      // One shipment per assignment (Section 6): create a fresh draft shipment on
      // accept, tagged with the accepting LSP's vendor relationship, and record
      // the pointer on the assignment. Re-assignment of the same PO yields a
      // brand-new shipment each time; cancelled shipments are never reused.
      if (shipmentAutoGenerate && po) {
        const { data: shipment, error: shipmentError } = await admin
          .from('shipments')
          .insert({
            account_id: assignment.shipper_account_id,
            po_number: po.po_number,
            shipment_number: `DRAFT-${po.po_number}`, // readable ref until HBL issued
            destination_location: po.store_name ?? po.country ?? null,
            vendor_relationship_id: assignment.vendor_relationship_id ?? null,
            status: 'created',
            phase: 'origin',
            is_at_risk: false,
            notes: `Created from accepted PO assignment ${data.assignmentId}`,
            created_by: user.id,
            updated_by: user.id,
          })
          .select('id')
          .single();

        if (shipmentError) {
          // Don't fail the acceptance if shipment seeding fails — log and continue
          logger.warn({ ...ctx, error: shipmentError }, 'Draft shipment creation failed');
        } else {
          shipmentId = shipment.id;
          createdShipment = true;

          // Record the authoritative one-shipment-per-assignment pointer.
          await admin
            .from('po_lsp_assignments')
            .update({ shipment_id: shipment.id })
            .eq('id', data.assignmentId);

          // Maintain the PO↔shipment junction for the PO detail view.
          await admin.from('po_shipment_links').insert({
            account_id: assignment.shipper_account_id,
            purchase_order_id: assignment.purchase_order_id,
            shipment_id: shipment.id,
            created_by: user.id,
          });
        }
      }

      // Notify the shipper (non-fatal)
      try {
        const [{ data: shipperAccount }, { data: lspAccount }] = await Promise.all([
          admin.from('accounts').select('slug').eq('id', assignment.shipper_account_id).maybeSingle(),
          client.from('accounts').select('name').eq('id', data.accountId).maybeSingle(),
        ]);

        await admin.from('notifications').insert({
          account_id: assignment.shipper_account_id,
          type: 'info',
          body: `${lspAccount?.name ?? 'The LSP'} accepted purchase order ${po?.po_number ?? ''}`,
          link: shipperAccount?.slug
            ? `/home/${shipperAccount.slug}/purchase-orders/${assignment.purchase_order_id}`
            : null,
        });
      } catch (notifyError) {
        logger.warn({ ...ctx, error: notifyError }, 'Failed to notify shipper of acceptance');
      }

      revalidatePath('/home/[account]/assigned-pos', 'page');

      return {
        success: true,
        data: { shipmentId, createdShipment },
      };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Failed to accept PO assignment');
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to accept assignment.',
      };
    }
  },
  {
    auth: true,
    schema: AcceptPoAssignmentSchema,
  },
);

/**
 * declinePoAssignmentAction — the LSP declines a PO assigned to them.
 * The shipper may then re-assign to a different LSP.
 */
export const declinePoAssignmentAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const adminClient = getSupabaseServerAdminClient();
    const logger = await getLogger();
    const ctx = {
      name: 'po.assignment.decline',
      assignmentId: data.assignmentId,
      lspAccountId: data.accountId,
      userId: user.id,
    };

    try {
      const { data: isMember } = await client.rpc('has_role_on_account', {
        account_id: data.accountId,
      });
      if (!isMember) {
        return { success: false, error: 'You do not have access to this account.' };
      }

      const { data: assignment } = await client
        .from('po_lsp_assignments')
        .select('id, status, shipper_account_id, purchase_order_id')
        .eq('id', data.assignmentId)
        .eq('lsp_account_id', data.accountId)
        .maybeSingle();

      if (!assignment) {
        return { success: false, error: 'Assignment not found.' };
      }
      if (assignment.status !== 'pending') {
        return {
          success: false,
          error: `This assignment is already ${assignment.status}.`,
        };
      }

      const { error: updateError } = await client
        .from('po_lsp_assignments')
        .update({
          status: 'declined',
          decline_reason: data.reason ?? null,
          responded_by: user.id,
          responded_at: new Date().toISOString(),
        })
        .eq('id', data.assignmentId)
        .eq('lsp_account_id', data.accountId);

      if (updateError) throw updateError;

      // Notify the shipper (non-fatal)
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const admin = adminClient as any;
        const [{ data: shipperAccount }, { data: po }, { data: lspAccount }] =
          await Promise.all([
            admin.from('accounts').select('slug').eq('id', assignment.shipper_account_id).maybeSingle(),
            admin.from('purchase_orders').select('po_number').eq('id', assignment.purchase_order_id).maybeSingle(),
            client.from('accounts').select('name').eq('id', data.accountId).maybeSingle(),
          ]);

        await admin.from('notifications').insert({
          account_id: assignment.shipper_account_id,
          type: 'info',
          body: `${lspAccount?.name ?? 'The LSP'} declined purchase order ${po?.po_number ?? ''}`,
          link: shipperAccount?.slug
            ? `/home/${shipperAccount.slug}/purchase-orders/${assignment.purchase_order_id}`
            : null,
        });
      } catch (notifyError) {
        logger.warn({ ...ctx, error: notifyError }, 'Failed to notify shipper of decline');
      }

      revalidatePath('/home/[account]/assigned-pos', 'page');

      return { success: true };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Failed to decline PO assignment');
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to decline assignment.',
      };
    }
  },
  {
    auth: true,
    schema: DeclinePoAssignmentSchema,
  },
);
