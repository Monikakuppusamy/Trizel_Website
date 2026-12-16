'use server';

import 'server-only';

import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getLogger } from '@kit/shared/logger';

import { PERMISSIONS } from '~/lib/permissions';
import { createAccountInvitationsService } from '@kit/team-accounts/server/services';

import { matchCustomerInvitationExpiry } from './match-customer-invitation-expiry';

// Environment variable validation for email sending
const customerInvitePath = '/join';

const siteURL = process.env.NEXT_PUBLIC_SITE_URL;
const productName = process.env.NEXT_PUBLIC_PRODUCT_NAME ?? 'Trizel';
const emailSender = process.env.EMAIL_SENDER;

const emailEnv = z
  .object({
    customerInvitePath: z
      .string({
        required_error: 'The property customerInvitePath is required',
      })
      .min(1),
    siteURL: z
      .string({
        required_error: 'NEXT_PUBLIC_SITE_URL is required',
      })
      .min(1),
    productName: z
      .string({
        required_error: 'NEXT_PUBLIC_PRODUCT_NAME is required',
      })
      .min(1),
    emailSender: z
      .string({
        required_error: 'EMAIL_SENDER is required',
      })
      .min(1),
  })
  .parse({
    customerInvitePath,
    siteURL,
    productName,
    emailSender,
  });

function getCustomerInvitationLink(inviteToken: string) {
  const searchParams = new URLSearchParams({
    invite_token: inviteToken,
  }).toString();

  const href = new URL(emailEnv.customerInvitePath, emailEnv.siteURL).href;

  return `${href}?${searchParams}`;
}

interface SendCustomerInvitationEmailParams {
  invitation: {
    invite_token: string;
    email: string;
    name: string;
    message?: string | null;
  };
  lspName: string;
  logger: Awaited<ReturnType<typeof getLogger>>;
}

async function sendCustomerInvitationEmail({
  invitation,
  lspName,
  logger,
}: SendCustomerInvitationEmailParams): Promise<{ success: boolean; error?: string }> {
  const ctx = {
    name: 'customer.invitation.email',
    customerEmail: invitation.email,
    lspName,
  };

  logger.info(ctx, 'Sending customer invitation email...');

  try {
    const { renderCustomerInviteEmail } = await import('@kit/email-templates');
    const { getMailer } = await import('@kit/mailers');

    const mailer = await getMailer();
    const link = getCustomerInvitationLink(invitation.invite_token);

    const { html, subject } = await renderCustomerInviteEmail({
      lspName,
      customerName: invitation.name || 'Customer',
      customerEmail: invitation.email,
      message: invitation.message,
      link,
      productName: emailEnv.productName,
    });

    await mailer.sendEmail({
      from: emailEnv.emailSender,
      to: invitation.email,
      subject,
      html,
    });

    logger.info(ctx, 'Customer invitation email successfully sent!');
    return { success: true };
  } catch (error) {
    logger.error({ error, ...ctx }, 'Failed to send customer invitation email');
    return { success: false, error: 'Failed to send email' };
  }
}

const InviteCustomerSchema = z.object({
  accountSlug: z.string(),
  email: z.string().email(),
  customerName: z.string(),
  message: z.string().optional(),
});

/**
 * Create a customer invitation record
 * This complements the standard team invitation by tracking customer-specific data
 */
export const inviteCustomerAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    // RLS BYPASS, and why. An invitation crosses the tenant boundary by design: the invitee is
    // not a member of this account yet, so the caller's session client cannot read the auth user
    // list, write `invitations`, or insert a `notifications` row into the invitee's account. Those
    // are the only things this client is used for below (auth.admin.listUsers, invitations,
    // add_invitations_to_account, notifications).
    // SAFE ONLY BECAUSE, in this order, above: the account was resolved from the route slug on
    // `client` and never from the payload, its account_type was checked, and
    // has_permission(PERMISSIONS.invitesManage) passed. Move any of those below this line and the
    // action becomes a cross-tenant write with no gate.
    const adminClient = getSupabaseServerAdminClient();
    const logger = await getLogger();

    const ctx = {
      name: 'customer.invite',
      accountSlug: data.accountSlug,
      email: data.email,
      userId: user.id,
    };

    try {
      logger.info(ctx, 'Inviting customer');

      // Get LSP account
      const { data: lspAccount, error: accountError } = await client
        .from('accounts')
        .select('id, name, slug, account_type')
        .eq('slug', data.accountSlug)
        .single();

      if (accountError || !lspAccount) {
        logger.error({ ...ctx, error: accountError }, 'LSP account not found');
        return { error: 'Account not found' };
      }

      if (lspAccount.account_type !== 'lsp') {
        logger.error(ctx, 'Account is not an LSP account');
        return { error: 'This feature is only available for LSP accounts' };
      }

      // Check if user has permission to invite
      const { data: hasPerm } = await client.rpc('has_permission', {
        user_id: user.id,
        account_id: lspAccount.id,
        permission_name: PERMISSIONS.invitesManage,
      });

      if (!hasPerm) {
        logger.error(ctx, 'User lacks permission to send invitations');
        return { error: 'You do not have permission to send invitations' };
      }

      // Check for existing pending invitation
      const { data: existingInvitation } = await client
        .from('customer_invitations')
        .select('id')
        .eq('lsp_account_id', lspAccount.id)
        .eq('customer_email', data.email)
        .eq('status', 'pending')
        .single();

      if (existingInvitation) {
        logger.warn(ctx, 'Pending invitation already exists');
        return { error: 'A pending invitation already exists for this email' };
      }

      // Check for cross-invitation: Has the customer (shipper) already invited this LSP as a vendor?
      // We need to find if there's a pending vendor invitation from a shipper account with this email
      // to any account associated with this LSP
      if ((lspAccount as any).email) {
        // Check if there's a shipper account with the customer email that has sent a vendor invitation to this LSP
        const { data: crossInvitation } = await client
          .from('vendor_invitations')
          .select(`
            id,
            shipper_account:shipper_account_id (email)
          `)
          .eq('vendor_email', (lspAccount as any).email)
          .eq('status', 'pending')
          .single();

        if (crossInvitation?.shipper_account &&
            ((crossInvitation as any).shipper_account as { email: string }).email === data.email) {
          logger.warn(ctx, 'Cross-invitation detected: shipper has already sent vendor invitation');
          return { error: 'This party has already sent you a vendor invitation. Please respond to that invitation first.' };
        }
      }

      // Check for existing relationships by finding shipper team accounts the invited user belongs to
      // The invited email could be a user who is a member of shipper team accounts

      // Find user by email
      const { data: userData } = await adminClient.auth.admin.listUsers();
      const invitedUser = userData?.users?.find(u => u.email === data.email);

      if (invitedUser) {
        // Get all team accounts this user is a member of
        const { data: memberships } = await adminClient
          .from('accounts_memberships')
          .select(`
            account:account_id (
              id,
              account_type
            )
          `)
          .eq('user_id', invitedUser.id);

        // Filter to only shipper accounts
        const shipperAccountIds = memberships
          ?.filter(m => (m.account as { account_type: string })?.account_type === 'shipper')
          ?.map(m => (m.account as { id: string }).id) ?? [];

        for (const shipperAccountId of shipperAccountIds) {
          // Check if this shipper is already a customer of the LSP
          const { data: existingCustomerRelationship } = await client
            .from('customer_relationships')
            .select('id')
            .eq('lsp_account_id', lspAccount.id)
            .eq('customer_account_id', shipperAccountId)
            .single();

          if (existingCustomerRelationship) {
            logger.warn(ctx, 'Existing customer relationship found');
            return { error: 'This shipper is already connected as your customer.' };
          }

          // Check reverse relationship: Is the LSP already a vendor for this shipper?
          const { data: existingVendorRelationship } = await client
            .from('vendor_relationships')
            .select('id')
            .eq('shipper_account_id', shipperAccountId)
            .eq('vendor_account_id', lspAccount.id)
            .single();

          if (existingVendorRelationship) {
            logger.warn(ctx, 'Existing vendor relationship found (reverse)');
            return { error: 'You are already connected as a vendor for this shipper.' };
          }
        }
      }

      // Create customer invitation record
      const { data: invitation, error: inviteError } = await client
        .from('customer_invitations')
        .insert({
          lsp_account_id: lspAccount.id,
          customer_email: data.email,
          customer_name: data.customerName,
          invitation_message: data.message,
          created_by: user.id,
        })
        .select()
        .single();

      if (inviteError) {
        logger.error({ ...ctx, error: inviteError }, 'Failed to create customer invitation');
        return { error: 'Failed to create invitation' };
      }

      logger.info({ ...ctx, invitationId: invitation.id }, 'Customer invitation created');

      // Create a team invitation in the invitations table using RPC
      // This is needed for the /join auth flow
      const { data: teamInvitations, error: teamInviteError } = await adminClient.rpc('add_invitations_to_account', {
        account_slug: lspAccount.slug!,
        invitations: [{
          email: data.email,
          role: 'customer', // Customer role with limited permissions
        }],
        invited_by: user.id,
      });

      if (teamInviteError) {
        logger.error({ ...ctx, error: teamInviteError }, 'Failed to create team invitation for customer');
        // Don't fail the entire operation - the customer invitation record was created
      } else {
        logger.info({ ...ctx, teamInvitationsCount: teamInvitations?.length || 0 }, 'Team invitation created for customer');

        // Get the team invitation to retrieve the invite_token
        const { data: teamInvite } = await adminClient
          .from('invitations')
          .select('invite_token, expires_at')
          .eq('email', data.email)
          .eq('account_id', lspAccount.id)
          .single();

        if (teamInvite?.expires_at) {
          // The list and the in-app card show the link's expiry, not a 30-day date of their own (#429).
          const { error: expiryError } = await matchCustomerInvitationExpiry(client, {
            customerInvitationId: invitation.id,
            linkExpiresAt: teamInvite.expires_at,
          });

          if (expiryError) {
            logger.warn({ ...ctx, error: expiryError }, 'Could not match the customer invitation expiry to the link');
          }
        }

        if (teamInvite?.invite_token) {
          // Send customer-specific email
          await sendCustomerInvitationEmail({
            invitation: {
              invite_token: teamInvite.invite_token,
              email: data.email,
              name: data.customerName,
              message: data.message,
            },
            lspName: lspAccount.name,
            logger,
          });
        } else {
          logger.warn(ctx, 'Could not retrieve team invite token for email sending');
        }
      }

      // Check if the invited email belongs to an existing account (shipper)
      // If so, send them an in-app notification about the received invitation
      try {
        const { data: existingAccounts } = await adminClient
          .from('accounts')
          .select('id, name, account_type')
          .eq('email', data.email)
          .eq('account_type', 'shipper');

        if (existingAccounts && existingAccounts.length > 0) {
          // Send notification to each matching shipper account
          const notifications = existingAccounts.map((account) => ({
            account_id: account.id,
            type: 'info' as const,
            body: `${lspAccount.name} has invited you to become their customer`,
            link: `/home/${account.id}/vendors`,
          }));

          await adminClient.from('notifications').insert(notifications);
          logger.info(
            { ...ctx, notifiedAccounts: existingAccounts.length },
            'Sent notifications to existing shipper accounts'
          );
        }
      } catch (notifyError) {
        // Log but don't fail if notification fails
        logger.warn({ ...ctx, error: notifyError }, 'Failed to send notification to existing accounts');
      }

      // No token goes back to the browser: it is a credential and reaches the invitee by email.
      return {
        success: true,
        invitationId: invitation.id,
      };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Unexpected error during customer invitation');
      return { error: 'An unexpected error occurred' };
    }
  },
  {
    auth: true,
    schema: InviteCustomerSchema,
  }
);

const ResendCustomerInvitationSchema = z.object({
  invitationId: z.string().uuid(),
});

/**
 * Resend a customer invitation
 */
export const resendCustomerInvitationAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    // RLS BYPASS, and why. Same boundary as inviteCustomerAction: re-sending means deleting and
    // recreating a row in `invitations` for somebody who is not in this account.
    // SAFE ONLY BECAUSE the slug-resolved account and has_permission(PERMISSIONS.invitesManage)
    // are checked above, on the session client, before this one is used.
    const adminClient = getSupabaseServerAdminClient();
    const logger = await getLogger();

    const ctx = {
      name: 'customer.resend-invite',
      invitationId: data.invitationId,
      userId: user.id,
    };

    try {
      // Get the invitation details
      const { data: invitation, error: invitationError } = await client
        .from('customer_invitations')
        .select('*')
        .eq('id', data.invitationId)
        .single();

      if (invitationError || !invitation) {
        logger.error({ ...ctx, error: invitationError }, 'Invitation not found');
        return { error: 'Invitation not found' };
      }

      // Check permission
      const { data: hasPerm } = await client.rpc('has_permission', {
        user_id: user.id,
        account_id: invitation.lsp_account_id,
        permission_name: PERMISSIONS.invitesManage,
      });

      if (!hasPerm) {
        logger.error(ctx, 'User lacks permission to resend invitations');
        return { error: 'You do not have permission to resend invitations' };
      }

      // Get LSP account details
      const { data: lspAccount, error: accountError } = await client
        .from('accounts')
        .select('id, name, slug')
        .eq('id', invitation.lsp_account_id)
        .single();

      if (accountError || !lspAccount) {
        logger.error({ ...ctx, error: accountError }, 'LSP account not found');
        return { error: 'Account not found' };
      }

      // Update the customer invitation with new token and expiry
      const { data: newToken, error: updateError } = await client.rpc('resend_customer_invitation', {
        p_invitation_id: data.invitationId,
      });

      if (updateError) {
        logger.error({ ...ctx, error: updateError }, 'Failed to update invitation');
        return { error: updateError.message };
      }

      // Check if there's an existing team invitation for this email
      const { data: existingTeamInvite } = await adminClient
        .from('invitations')
        .select('id')
        .eq('email', invitation.customer_email)
        .eq('account_id', lspAccount.id)
        .single();

      if (existingTeamInvite) {
        // Delete the old invitation and create a new one
        await adminClient
          .from('invitations')
          .delete()
          .eq('id', existingTeamInvite.id);

        logger.info({ ...ctx, teamInviteId: existingTeamInvite.id }, 'Old team invitation deleted');
      }

      // Create a new invitation
      const { error: inviteError } = await adminClient.rpc('add_invitations_to_account', {
        account_slug: lspAccount.slug!,
        invitations: [{
          email: invitation.customer_email,
          role: 'customer', // Customer role with limited permissions
        }],
        invited_by: user.id,
      });

      if (inviteError) {
        logger.error({ ...ctx, error: inviteError }, 'Failed to create team invitation');
        return { error: 'Failed to create team invitation' };
      }

      logger.info(ctx, 'New team invitation created');

      // Get the new team invitation token
      const { data: teamInvite } = await adminClient
        .from('invitations')
        .select('invite_token, expires_at')
        .eq('email', invitation.customer_email)
        .eq('account_id', lspAccount.id)
        .single();

      if (teamInvite?.expires_at) {
        // resend_customer_invitation renews the customer invitation for 30 days; the new link has 7 (#429).
        const { error: expiryError } = await matchCustomerInvitationExpiry(client, {
          customerInvitationId: invitation.id,
          linkExpiresAt: teamInvite.expires_at,
        });

        if (expiryError) {
          logger.warn({ ...ctx, error: expiryError }, 'Could not match the customer invitation expiry to the link');
        }
      }

      if (teamInvite?.invite_token) {
        // Send customer-specific email
        await sendCustomerInvitationEmail({
          invitation: {
            invite_token: teamInvite.invite_token,
            email: invitation.customer_email,
            name: invitation.customer_name || 'Customer',
            message: invitation.invitation_message,
          },
          lspName: lspAccount.name,
          logger,
        });
      } else {
        logger.warn(ctx, 'Could not retrieve team invite token for email sending');
      }

      logger.info(ctx, 'Customer invitation resent successfully');

      return { success: true };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Unexpected error during invitation resend');
      return { error: 'Failed to resend invitation' };
    }
  },
  {
    auth: true,
    schema: ResendCustomerInvitationSchema,
  }
);

const CancelCustomerInvitationSchema = z.object({
  invitationId: z.string().uuid(),
});

/**
 * Cancel a customer invitation
 */
export const cancelCustomerInvitationAction = enhanceAction(
  async function (data, user) {
    // NO has_permission CHECK HERE, DELIBERATELY. The gate is IN THE SQL FUNCTION, which is the
    // stronger place: `cancel_customer_invitation` is SECURITY DEFINER and raises
    // 'Insufficient permissions to cancel invitations' unless
    // has_permission(auth.uid(), v_lsp_account_id, 'invites.manage') passes. Defined in
    // 20250719000003_create_customer_relationship_triggers.sql. A check in SQL applies to every
    // caller, not only to this route, so duplicating it here would add nothing.
    const client = getSupabaseServerClient();

    const { data: result, error } = await client.rpc('cancel_customer_invitation', {
      p_invitation_id: data.invitationId,
    });

    if (error) {
      return { error: error.message };
    }

    return { success: true };
  },
  {
    auth: true,
    schema: CancelCustomerInvitationSchema,
  }
);
