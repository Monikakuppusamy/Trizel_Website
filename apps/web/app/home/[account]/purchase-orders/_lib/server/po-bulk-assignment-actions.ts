'use server';

import 'server-only';

import { revalidatePath } from 'next/cache';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

import { describeError } from '../po-error';
import { isPoAutoAcceptEnabled } from './po-assignment-settings';
import { BulkAssignPosToLspSchema } from './po-assignment-schemas';

/**
 * bulkAssignPosToLspAction — assign many POs (sharing one route) to one LSP lane.
 * Skips POs that are missing or already have an active assignment, and reports
 * what was skipped. Route equality is enforced client-side (selection guard);
 * here we defensively skip anything not owned by the account.
 */
export const bulkAssignPosToLspAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const adminClient = getSupabaseServerAdminClient();
    const logger = await getLogger();
    const ctx = {
      name: 'po.assignment.bulk',
      accountId: data.accountId,
      lspAccountId: data.lspAccountId,
      count: data.purchaseOrderIds.length,
      userId: user.id,
    };

    try {
      const { data: canManage } = await client.rpc('has_permission', {
        user_id: user.id,
        account_id: data.accountId,
        permission_name: 'purchase_orders.manage',
      });
      if (!canManage) {
        return { success: false, error: 'You do not have permission to assign purchase orders.' };
      }

      // POs that actually belong to this shipper account
      const { data: pos } = await client
        .from('purchase_orders')
        .select('id, po_number')
        .eq('account_id', data.accountId)
        .in('id', data.purchaseOrderIds);

      const validIds = new Set((pos ?? []).map((p) => p.id));

      // POs already holding an active assignment
      const { data: existing } = await client
        .from('po_lsp_assignments')
        .select('purchase_order_id')
        .in('purchase_order_id', data.purchaseOrderIds)
        .in('status', ['pending', 'accepted']);

      const blocked = new Set((existing ?? []).map((e) => e.purchase_order_id));

      // PO module config: auto-accept the assignments when enabled (no LSP step,
      // and no auto shipment in this path).
      const autoAccept = await isPoAutoAcceptEnabled();
      const respondedAt = autoAccept ? new Date().toISOString() : null;

      const skipped: Array<{ poId: string; reason: string }> = [];
      const rows = [];

      for (const poId of data.purchaseOrderIds) {
        if (!validIds.has(poId)) {
          skipped.push({ poId, reason: 'not found' });
          continue;
        }
        if (blocked.has(poId)) {
          skipped.push({ poId, reason: 'already assigned' });
          continue;
        }
        rows.push({
          purchase_order_id: poId,
          shipper_account_id: data.accountId,
          lsp_account_id: data.lspAccountId,
          vendor_relationship_id: data.vendorRelationshipId ?? null,
          rate_card_id: data.rateCardId ?? null,
          lane_pair_id: data.lanePairId ?? null,
          assigned_by: user.id,
          status: (autoAccept ? 'accepted' : 'pending') as 'accepted' | 'pending',
          responded_by: autoAccept ? user.id : null,
          responded_at: respondedAt,
        });
      }

      let assigned = 0;
      if (rows.length > 0) {
        const { data: inserted, error } = await client
          .from('po_lsp_assignments')
          .insert(rows)
          .select('id');
        if (error) throw error;
        assigned = inserted?.length ?? 0;
      }

      // One aggregate notification to the LSP (non-fatal)
      if (assigned > 0) {
        try {
          const { data: lspAccount } = await client
            .from('accounts')
            .select('slug')
            .eq('id', data.lspAccountId)
            .maybeSingle();

          await adminClient.from('notifications').insert({
            account_id: data.lspAccountId,
            type: 'info',
            body: `You have been assigned ${assigned} purchase order${assigned === 1 ? '' : 's'}`,
            link: lspAccount?.slug ? `/home/${lspAccount.slug}/assigned-pos` : null,
          });
        } catch (notifyError) {
          logger.warn({ ...ctx, error: notifyError }, 'Failed to notify LSP of bulk assignment');
        }
      }

      revalidatePath('/home/[account]/purchase-orders', 'page');

      return { success: true, data: { assigned, skipped } };
    } catch (error) {
      logger.error({ ...ctx, error: describeError(error) }, 'Failed to bulk-assign POs');
      return {
        success: false,
        error: 'Failed to assign purchase orders.',
      };
    }
  },
  {
    auth: true,
    schema: BulkAssignPosToLspSchema,
  },
);
