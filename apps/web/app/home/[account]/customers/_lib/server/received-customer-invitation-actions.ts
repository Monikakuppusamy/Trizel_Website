'use server';

import 'server-only';

import { z } from 'zod';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';

import { PERMISSIONS } from '~/lib/permissions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

// Schema definitions
const GetReceivedCustomerInvitationsSchema = z.object({
  accountId: z.string().uuid(),
});

const AcceptReceivedCustomerInvitationSchema = z.object({
  invitationId: z.string().uuid(),
  acceptingAccountId: z.string().uuid(),
});

const DeclineReceivedCustomerInvitationSchema = z.object({
  invitationId: z.string().uuid(),
});

// Types for the return values
export type ReceivedCustomerInvitation = {
  id: string;
  lsp_account_id: string;
  customer_email: string;
  customer_name: string;
  invitation_message: string | null;
  created_at: string;
  expires_at: string;
  lsp_name: string;
  lsp_email: string | null;
  lsp_picture_url: string | null;
  lsp_slug: string | null;
};

// Response type from accept RPC
type AcceptInvitationResult = {
  success: boolean;
  lsp_name: string;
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
 * Get received customer invitations for a shipper account
 * These are invitations sent by LSPs to the shipper to become their customer
 */
export const getReceivedCustomerInvitationsAction = enhanceAction(
  async function (data, user) {
    // ACCEPTS A CALLER-SUPPLIED ACCOUNT ID, and that is safe only because the function validates
    // it. `data.accountId` comes from the client and is passed straight to
    // `get_received_customer_invitations(p_account_id)`, which is SECURITY DEFINER and opens with
    // `IF NOT public.has_role_on_account(p_account_id) THEN RAISE EXCEPTION 'Access denied'`.
    // Defined in 20251209093451_fix_ambiguous_id_in_invitation_functions.sql.
    // NO has_permission CHECK HERE, DELIBERATELY: membership is the gate for a read of your own
    // received invitations. NOTE FOR PORTS: this is the ONE place in this slice that takes an
    // account id from the caller. ADR-019 section 4 rule 1 says resolve it from the route slug
    // instead. Copy the validated-in-SQL shape or the slug shape, never the account id alone.
    const client = getSupabaseServerClient();
    const logger = await getLogger();

    const ctx = {
      name: 'customer.received-invitations.get',
      accountId: data.accountId,
      userId: user.id,
    };

    try {
      logger.info(ctx, 'Fetching received customer invitations');

      // Call the RPC function to get received customer invitations
      // Note: Using type assertion as the RPC function types need to be regenerated
      const { data: invitations, error } = await (client.rpc as CallableFunction)(
        'get_received_customer_invitations',
        {
          p_account_id: data.accountId,
        }
      );

      if (error) {
        logger.error({ ...ctx, error }, 'Failed to fetch received customer invitations');
        return {
          success: false,
          error: (error as { message?: string }).message || 'Failed to fetch received invitations',
        };
      }

      const invitationList = invitations as
        | (ReceivedCustomerInvitation & { invitation_token?: string })[]
        | null;

      logger.info(
        { ...ctx, invitationCount: invitationList?.length || 0 },
        'Successfully fetched received customer invitations'
      );

      return {
        success: true,
        // The function returns the invitation token too; it is a credential the screen never needs.
        data: (invitationList || []).map(
          ({ invitation_token: _token, ...invitation }) => invitation,
        ),
      };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Unexpected error fetching received customer invitations');
      return {
        success: false,
        error: 'An unexpected error occurred',
      };
    }
  },
  {
    auth: true,
    schema: GetReceivedCustomerInvitationsSchema,
  }
);

/**
 * Accept a received customer invitation
 * This creates a customer relationship between the LSP and the accepting shipper account
 */
export const acceptReceivedCustomerInvitationAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    // RLS BYPASS, and why. Used for exactly one thing below: inserting a `notifications` row into
    // the INVITING LSP's account, which is not the caller's account and so is correctly forbidden
    // to the session client.
    // SAFE ONLY BECAUSE the acceptance itself runs through the session client's RPC, and
    // has_permission is checked above. The account id written to is read from the invitation via
    // the session client, so RLS has already proved the caller may see that invitation.
    const adminClient = getSupabaseServerAdminClient();
    const logger = await getLogger();

    const ctx = {
      name: 'customer.received-invitation.accept',
      invitationId: data.invitationId,
      acceptingAccountId: data.acceptingAccountId,
      userId: user.id,
    };

    try {
      logger.info(ctx, 'Accepting received customer invitation');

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
        'accept_received_customer_invitation',
        {
          p_invitation_id: data.invitationId,
          p_accepting_account_id: data.acceptingAccountId,
        }
      );

      if (error) {
        logger.error({ ...ctx, error }, 'Failed to accept received customer invitation');
        return {
          success: false,
          error: (error as { message?: string }).message || 'Failed to accept invitation',
        };
      }

      // Extract LSP account ID from result to send notification
      const resultData = result as AcceptInvitationResult;

      // Get the invitation to find the LSP account ID for notification
      const { data: invitation } = await client
        .from('customer_invitations')
        .select('lsp_account_id')
        .eq('id', data.invitationId)
        .single();

      if (invitation?.lsp_account_id && acceptingAccount?.name) {
        // Create notification for the sender (LSP)
        try {
          await adminClient.from('notifications').insert({
            account_id: invitation.lsp_account_id,
            type: 'info',
            body: `${acceptingAccount.name} accepted your customer invitation`,
            link: `/home/${invitation.lsp_account_id}/customers`,
          });
          logger.info(ctx, 'Notification sent to LSP about accepted invitation');
        } catch (notifyError) {
          // Log but don't fail the operation if notification fails
          logger.warn({ ...ctx, error: notifyError }, 'Failed to send notification to LSP');
        }
      }

      logger.info(
        { ...ctx, result: resultData },
        'Successfully accepted received customer invitation'
      );

      return {
        success: true,
        data: resultData,
      };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Unexpected error accepting received customer invitation');
      return {
        success: false,
        error: 'An unexpected error occurred',
      };
    }
  },
  {
    auth: true,
    schema: AcceptReceivedCustomerInvitationSchema,
  }
);

/**
 * Decline a received customer invitation
 * This updates the invitation status to 'declined'
 */
export const declineReceivedCustomerInvitationAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    // RLS BYPASS, and why. Used for exactly one thing below: inserting a `notifications` row into
    // the inviting LSP's account, which is not the caller's.
    // NO has_permission CHECK HERE, DELIBERATELY, and this is what gates it instead: declining an
    // invitation addressed to you is not a privileged operation, the decline itself is performed by
    // `client.rpc('decline_received_invitation')` on the SESSION client so RLS and the function's
    // own checks apply, and the account id written to is read from the invitation through the
    // session client, so RLS has already proved the caller may see it. If this action ever does
    // anything beyond notifying, it needs a permission check.
    const adminClient = getSupabaseServerAdminClient();
    const logger = await getLogger();

    const ctx = {
      name: 'customer.received-invitation.decline',
      invitationId: data.invitationId,
      userId: user.id,
    };

    try {
      logger.info(ctx, 'Declining received customer invitation');

      // Get the invitation details first for notification purposes
      const { data: invitation } = await client
        .from('customer_invitations')
        .select('lsp_account_id, customer_email, customer_name')
        .eq('id', data.invitationId)
        .single();

      // Get the user's account name for the notification
      // We need to find which account the user belongs to that matches the invitation
      const { data: userAccounts } = await client
        .from('accounts_memberships')
        .select('account_id, accounts:account_id(name)')
        .eq('user_id', user.id);

      let declinerName = 'A customer';
      if (userAccounts && userAccounts.length > 0) {
        // Try to find the shipper account the user belongs to
        const shipperAccount = userAccounts[0]?.accounts as unknown as { name: string } | null;
        if (shipperAccount?.name) {
          declinerName = shipperAccount.name;
        }
      }

      // Call the RPC function to decline the invitation
      // Note: Using type assertion as the RPC function types need to be regenerated
      const { data: result, error } = await (client.rpc as CallableFunction)(
        'decline_received_invitation',
        {
          p_invitation_id: data.invitationId,
          p_invitation_type: 'customer',
        }
      );

      if (error) {
        logger.error({ ...ctx, error }, 'Failed to decline received customer invitation');
        return {
          success: false,
          error: (error as { message?: string }).message || 'Failed to decline invitation',
        };
      }

      // Send notification to the LSP
      if (invitation?.lsp_account_id) {
        try {
          await adminClient.from('notifications').insert({
            account_id: invitation.lsp_account_id,
            type: 'info',
            body: `${declinerName} declined your customer invitation`,
            link: `/home/${invitation.lsp_account_id}/customers`,
          });
          logger.info(ctx, 'Notification sent to LSP about declined invitation');
        } catch (notifyError) {
          // Log but don't fail the operation if notification fails
          logger.warn({ ...ctx, error: notifyError }, 'Failed to send notification to LSP');
        }
      }

      const resultData = result as DeclineInvitationResult;

      logger.info(
        { ...ctx, result: resultData },
        'Successfully declined received customer invitation'
      );

      return {
        success: true,
        data: resultData,
      };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Unexpected error declining received customer invitation');
      return {
        success: false,
        error: 'An unexpected error occurred',
      };
    }
  },
  {
    auth: true,
    schema: DeclineReceivedCustomerInvitationSchema,
  }
);
