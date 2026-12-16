'use server';

import 'server-only';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

import {
  getCounterparties,
  getShipmentAssignmentOptions,
} from './shipment-scope';

/**
 * Link (or unlink) an existing shipment to a counterparty so both the shipper
 * and the LSP can collaborate on it (Model 2). Supports the "shipper onboards
 * first, then assigns the LSP" flow.
 */
const AssignCounterpartySchema = z.object({
  accountId: z.string().uuid(),
  shipmentId: z.string().uuid(),
  // null clears the link (back to single-account)
  vendorRelationshipId: z.string().uuid().nullable(),
});

export const assignShipmentCounterpartyAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const logger = await getLogger();
    const ctx = {
      name: 'shipment.assign-counterparty',
      shipmentId: data.shipmentId,
      userId: user.id,
    };

    try {
      // The acting account is the caller's own: data.accountId decides which relationship counts as valid and which
      // account is notified, so it is checked as getLinkableCounterpartiesAction checks it (TRZ-314).
      const { data: isMember } = await client.rpc('has_role_on_account', {
        account_id: data.accountId,
      });
      if (!isMember) {
        return { success: false, error: 'Not authorized.' };
      }

      // Load the shipment (RLS party policy: only shipper/linked-LSP can read).
      const { data: shipment, error: shipmentError } = await client
        .from('shipments')
        .select('id, account_id, vendor_relationship_id')
        .eq('id', data.shipmentId)
        .single();

      if (shipmentError || !shipment) {
        return { success: false, error: 'Shipment not found or access denied.' };
      }

      const ownerAccountId = shipment.account_id as string;

      // Authorize: caller must be a managing party AND the shipment must not be
      // voided (cancelled) — a cancelled shipment is read-only for everyone and
      // cannot be re-linked (Section 6).
      const { data: canManage } = await client.rpc('is_shipment_manageable', {
        p_shipment_id: data.shipmentId,
      });
      if (!canManage) {
        return {
          success: false,
          error:
            'You do not have permission to assign this shipment, or it has been cancelled.',
        };
      }

      // Validate the chosen relationship: it must belong to the acting account
      // AND connect the shipment's owner account (integrity).
      if (data.vendorRelationshipId) {
        const { data: rel } = await client
          .from('vendor_relationships')
          .select('id, shipper_account_id, vendor_account_id')
          .eq('id', data.vendorRelationshipId)
          .maybeSingle();

        const involves = (id: string) =>
          rel?.shipper_account_id === id || rel?.vendor_account_id === id;

        if (!rel || !involves(data.accountId) || !involves(ownerAccountId)) {
          return { success: false, error: 'Invalid counterparty for this shipment.' };
        }
      }

      // Guard: a shipment may only be assigned to an LSP that has a PO assigned
      // to it, and once an LSP has ACCEPTED a PO the assignment is locked to that
      // LSP (it cannot be reassigned elsewhere).
      {
        const admin = getSupabaseServerAdminClient();
        const { relationshipIds, acceptedRelationshipId, hasMatchedPo } =
          await getShipmentAssignmentOptions(admin, ownerAccountId, data.shipmentId);

        if (
          acceptedRelationshipId &&
          data.vendorRelationshipId !== acceptedRelationshipId
        ) {
          const counterparties = await getCounterparties(admin, ownerAccountId);
          const lspName =
            counterparties.find(
              (c) => c.relationshipId === acceptedRelationshipId,
            )?.counterpartyName ?? 'the assigned LSP';
          return {
            success: false,
            error: `This shipment's PO has already been accepted by ${lspName}, so it can't be reassigned to another LSP.`,
          };
        }

        if (
          data.vendorRelationshipId &&
          !relationshipIds.includes(data.vendorRelationshipId)
        ) {
          return {
            success: false,
            error: hasMatchedPo
              ? 'Please assign this PO to an LSP first, then you can assign the LSP to this shipment.'
              : 'You can only assign this shipment to an LSP that has a PO assigned to it.',
          };
        }
      }

      const { error: updateError } = await client
        .from('shipments')
        .update({
          vendor_relationship_id: data.vendorRelationshipId,
          updated_by: user.id,
        })
        .eq('id', data.shipmentId);

      if (updateError) throw updateError;

      // Notify the newly-linked counterparty account (non-fatal).
      if (data.vendorRelationshipId) {
        try {
          const admin = getSupabaseServerAdminClient();
          const counterparties = await getCounterparties(admin, data.accountId);
          const cp = counterparties.find(
            (c) => c.relationshipId === data.vendorRelationshipId,
          );
          if (cp) {
            await admin.from('notifications').insert({
              account_id: cp.counterpartyAccountId,
              type: 'info',
              body: `A shipment was shared with you`,
              link: null,
            });
          }
        } catch (notifyError) {
          logger.warn({ ...ctx, error: notifyError }, 'Failed to notify counterparty');
        }
      }

      revalidatePath(`/home/[account]/shipments/${data.shipmentId}`, 'page');
      revalidatePath('/home/[account]/shipments', 'page');

      return { success: true };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Failed to assign shipment counterparty');
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to assign shipment.',
      };
    }
  },
  {
    auth: true,
    schema: AssignCounterpartySchema,
  },
);

/** List the counterparties the current account can link a shipment to. */
export const getLinkableCounterpartiesAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    // Authorize: caller must be a member of the account.
    const { data: isMember } = await client.rpc('has_role_on_account', {
      account_id: data.accountId,
    });
    if (!isMember) return { success: false as const, error: 'Not authorized.' };

    const admin = getSupabaseServerAdminClient();
    const counterparties = await getCounterparties(admin, data.accountId);
    return { success: true as const, data: counterparties };
  },
  {
    auth: true,
    schema: z.object({ accountId: z.string().uuid() }),
  },
);
