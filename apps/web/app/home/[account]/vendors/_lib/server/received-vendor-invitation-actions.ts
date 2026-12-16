'use server';

import 'server-only';

import { z } from 'zod';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

import { PERMISSIONS } from '~/lib/permissions';

// Schema definitions
const GetReceivedVendorInvitationsSchema = z.object({
  accountId: z.string().uuid(),
});

const AcceptReceivedVendorInvitationSchema = z.object({
  invitationId: z.string().uuid(),
  acceptingAccountId: z.string().uuid(),
});

const DeclineReceivedVendorInvitationSchema = z.object({
  invitationId: z.string().uuid(),
});

// Types for the return values
export type ReceivedVendorInvitation = {
  id: string;
  shipper_account_id: string;
  vendor_email: string;
  vendor_name: string;
  invitation_message: string | null;
  created_at: string;
  expires_at: string;
  shipper_name: string;
  shipper_email: string | null;
  shipper_picture_url: string | null;
  shipper_slug: string | null;
};

// Response type from accept RPC
type AcceptInvitationResult = {
  success: boolean;
  shipper_name: string;
  relationship_id: string;
  message: string;
};

// Response type from decline RPC
type DeclineInvitationResult = {
  success: boolean;
  sender_name: string;
  message: string;
};

/**
 * Get received vendor invitations for an LSP account
 * These are invitations sent by shippers to the LSP to become their vendor
 */
export const getReceivedVendorInvitationsAction = enhanceAction(
  async function (data, user) {
    // NO has_permission CHECK HERE, DELIBERATELY. The gate is IN THE SQL FUNCTION, which is the
    // stronger place: `get_received_vendor_invitations` is SECURITY DEFINER and raises
    // 'Access denied: You do not have permission to view invitations for this account' unless
    // has_role_on_account(p_account_id) passes. Defined in
    // 20251209093451_fix_ambiguous_id_in_invitation_functions.sql line 29. A check in SQL applies
    // to every caller, not only to this route, so duplicating it here would add nothing.
    // NOTE FOR PORTS: this is the ONE place in this slice where a caller-supplied account id is
    // the subject of a query, and it is safe only because the function validates it. ADR-019
    // section 4 rule 1 says resolve the account from the route slug instead. Copy the
    // validated-in-SQL shape or the slug shape, never the account id alone.
    const client = getSupabaseServerClient();
    const logger = await getLogger();

    const ctx = {
      name: 'vendor.received-invitations.get',
      accountId: data.accountId,
      userId: user.id,
    };

    try {
      logger.info(ctx, 'Fetching received vendor invitations');

      // Call the RPC function to get received vendor invitations
      // Note: Using type assertion as the RPC function types need to be regenerated
      const { data: invitations, error } = await (client.rpc as CallableFunction)(
        'get_received_vendor_invitations',
        {
          p_account_id: data.accountId,
        }
      );

      if (error) {
        logger.error({ ...ctx, error }, 'Failed to fetch received vendor invitations');
        return {
          success: false,
          error: (error as { message?: string }).message || 'Failed to fetch received invitations',
        };
      }

      const invitationList = invitations as
        | (ReceivedVendorInvitation & { invitation_token?: string })[]
        | null;

      logger.info(
        { ...ctx, invitationCount: invitationList?.length || 0 },
        'Successfully fetched received vendor invitations'
      );

      return {
        success: true,
        // The function returns the invitation token too; it is a credential the screen never needs.
        data: (invitationList || []).map(
          ({ invitation_token: _token, ...invitation }) => invitation,
        ),
      };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Unexpected error fetching received vendor invitations');
      return {
        success: false,
        error: 'An unexpected error occurred',
      };
    }
  },
  {
    auth: true,
    schema: GetReceivedVendorInvitationsSchema,
  }
);

/**
 * Accept a received vendor invitation
 * This creates a vendor relationship between the shipper and the accepting LSP account
 */
export const acceptReceivedVendorInvitationAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    // RLS BYPASS, and why. The notification below is written INTO THE SHIPPER'S account, and the
    // accepting LSP user is not a member of it, so the session client cannot insert that row.
    // Writing `notifications` is the only thing this client is used for in this action.
    // SAFE ONLY BECAUSE, in this order, above: has_permission(PERMISSIONS.invitesManage) passed on
    // the accepting account, `accept_received_vendor_invitation` then re-checked the same
    // permission in SQL, and the shipper account id is read back from the invitation through the
    // SESSION client, so RLS has already proved the caller may see it. Move any of those below
    // this line and the action becomes a cross-tenant write with no gate.
    const adminClient = getSupabaseServerAdminClient();
    const logger = await getLogger();

    const ctx = {
      name: 'vendor.received-invitation.accept',
      invitationId: data.invitationId,
      acceptingAccountId: data.acceptingAccountId,
      userId: user.id,
    };

    try {
      logger.info(ctx, 'Accepting received vendor invitation');

      // Verify user has permission on the accepting account
      const { data: hasPermission } = await client.rpc('has_permission', {
        user_id: user.id,
        account_id: data.acceptingAccountId,
        permission_name: PERMISSIONS.invitesManage,
      });

      if (!hasPermission) {
        logger.error(ctx, 'User lacks permission to accept invitations for this account');
        return {
          success: false,
          error: 'You do not have permission to manage invitations for this account',
        };
      }

      // Get the accepting account name for notification
      const { data: acceptingAccount } = await client
        .from('accounts')
        .select('name')
        .eq('id', data.acceptingAccountId)
        .single();

      // Call the RPC function to accept the invitation
      // Note: Using type assertion as the RPC function types need to be regenerated
      const { data: result, error } = await (client.rpc as CallableFunction)(
        'accept_received_vendor_invitation',
        {
          p_invitation_id: data.invitationId,
          p_accepting_account_id: data.acceptingAccountId,
        }
      );

      if (error) {
        logger.error({ ...ctx, error }, 'Failed to accept received vendor invitation');
        return {
          success: false,
          error: (error as { message?: string }).message || 'Failed to accept invitation',
        };
      }

      // Extract shipper account ID from result to send notification
      // The result is a JSONB object with shipper_name
      const resultData = result as AcceptInvitationResult;

      // Get the invitation to find the shipper account ID for notification
      const { data: invitation } = await client
        .from('vendor_invitations')
        .select('shipper_account_id')
        .eq('id', data.invitationId)
        .single();

      if (invitation?.shipper_account_id && acceptingAccount?.name) {
        // Create notification for the sender (shipper)
        try {
          await adminClient.from('notifications').insert({
            account_id: invitation.shipper_account_id,
            type: 'info',
            body: `${acceptingAccount.name} accepted your vendor invitation`,
            link: `/home/${invitation.shipper_account_id}/vendors`,
          });
          logger.info(ctx, 'Notification sent to shipper about accepted invitation');
        } catch (notifyError) {
          // Log but don't fail the operation if notification fails
          logger.warn({ ...ctx, error: notifyError }, 'Failed to send notification to shipper');
        }
      }

      logger.info(
        { ...ctx, result: resultData },
        'Successfully accepted received vendor invitation'
      );

      return {
        success: true,
        data: resultData,
      };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Unexpected error accepting received vendor invitation');
      return {
        success: false,
        error: 'An unexpected error occurred',
      };
    }
  },
  {
    auth: true,
    schema: AcceptReceivedVendorInvitationSchema,
  }
);

/**
 * Decline a received vendor invitation
 * This updates the invitation status to 'declined'
 */
export const declineReceivedVendorInvitationAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    // NO has_permission CHECK HERE, DELIBERATELY, and this is what gates it instead: declining an
    // invitation addressed to you is not a privileged operation, the decline itself is performed by
    // `client.rpc('decline_received_invitation')` on the SESSION client, and that function is
    // SECURITY DEFINER and raises 'Access denied: You do not have permission to decline this
    // invitation' unless the caller either has a role on an account whose email matches the
    // invitation, or is the auth.uid() user whose own email matches. Defined in
    // 20251207111328_add_received_invitations_functions.sql, the p_invitation_type = 'vendor'
    // branch. If this action ever does anything beyond notifying, it needs a permission check.
    //
    // RLS BYPASS, and why. The notification below is written INTO THE SHIPPER'S account, which the
    // declining user is not a member of, so the session client cannot insert it. That row is the
    // only thing this client is used for here.
    // SAFE ONLY BECAUSE the invitation was read on the SESSION client above, so RLS proved the
    // caller may see it, and the account written to is taken from that row rather than the payload.
    const adminClient = getSupabaseServerAdminClient();
    const logger = await getLogger();

    const ctx = {
      name: 'vendor.received-invitation.decline',
      invitationId: data.invitationId,
      userId: user.id,
    };

    try {
      logger.info(ctx, 'Declining received vendor invitation');

      // Get the invitation details first for notification purposes
      const { data: invitation } = await client
        .from('vendor_invitations')
        .select('shipper_account_id, vendor_email, vendor_name')
        .eq('id', data.invitationId)
        .single();

      // Get the user's account name for the notification
      // We need to find which account the user belongs to that matches the invitation
      const { data: userAccounts } = await client
        .from('accounts_memberships')
        .select('account_id, accounts:account_id(name)')
        .eq('user_id', user.id);

      let declinerName = 'A vendor';
      if (userAccounts && userAccounts.length > 0) {
        // Try to find the LSP account the user belongs to
        const lspAccount = userAccounts[0]?.accounts as unknown as { name: string } | null;
        if (lspAccount?.name) {
          declinerName = lspAccount.name;
        }
      }

      // Call the RPC function to decline the invitation
      // Note: Using type assertion as the RPC function types need to be regenerated
      const { data: result, error } = await (client.rpc as CallableFunction)(
        'decline_received_invitation',
        {
          p_invitation_id: data.invitationId,
          p_invitation_type: 'vendor',
        }
      );

      if (error) {
        logger.error({ ...ctx, error }, 'Failed to decline received vendor invitation');
        return {
          success: false,
          error: (error as { message?: string }).message || 'Failed to decline invitation',
        };
      }

      // Send notification to the shipper
      if (invitation?.shipper_account_id) {
        try {
          await adminClient.from('notifications').insert({
            account_id: invitation.shipper_account_id,
            type: 'info',
            body: `${declinerName} declined your vendor invitation`,
            link: `/home/${invitation.shipper_account_id}/vendors`,
          });
          logger.info(ctx, 'Notification sent to shipper about declined invitation');
        } catch (notifyError) {
          // Log but don't fail the operation if notification fails
          logger.warn({ ...ctx, error: notifyError }, 'Failed to send notification to shipper');
        }
      }

      const resultData = result as DeclineInvitationResult;

      logger.info(
        { ...ctx, result: resultData },
        'Successfully declined received vendor invitation'
      );

      return {
        success: true,
        data: resultData,
      };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Unexpected error declining received vendor invitation');
      return {
        success: false,
        error: 'An unexpected error occurred',
      };
    }
  },
  {
    auth: true,
    schema: DeclineReceivedVendorInvitationSchema,
  }
);
