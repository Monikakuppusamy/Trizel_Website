'use server';

import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

import { partnerInvitationExpiresAt } from '~/lib/partners/invitation-lifetime';

// Module-load Zod-validated EMAIL_SENDER (Phase 49 EMDOMAIN-02 / D-03 hard-fail).
const EMAIL_SENDER = z
  .string({ required_error: 'EMAIL_SENDER is required' })
  .min(1)
  .parse(process.env.EMAIL_SENDER);

const ResendPartnerInvitationSchema = z.object({
  invitationId: z.string().uuid(),
  accountId: z.string().uuid(),
});

const CancelPartnerInvitationSchema = z.object({
  invitationId: z.string().uuid(),
  accountId: z.string().uuid(),
});

/**
 * Resend a partner invitation
 */
export const resendPartnerInvitationAction = enhanceAction(
  async (data, user) => {
    const client = getSupabaseServerClient();
    const adminClient = getSupabaseServerAdminClient();

    try {
      // Check if user has permission to manage partners
      const { data: hasPermission } = await client.rpc('has_permission', {
        user_id: user.id,
        account_id: data.accountId,
        permission_name: 'partners.manage',
      });

      if (!hasPermission) {
        return {
          success: false,
          error: 'You do not have permission to manage partners',
        };
      }

      // Get the partner invitation
      const { data: invitation, error: invitationError } = await client
        .from('partner_invitations')
        .select('*')
        .eq('id', data.invitationId)
        .eq('primary_lsp_account_id', data.accountId)
        .eq('status', 'pending')
        .single();

      if (invitationError || !invitation) {
        return {
          success: false,
          error: 'Invitation not found or already processed',
        };
      }

      // A renewal moves the expiry one lifetime ahead. The database issues the new token (dom178), so the link sent
      // before stops working, and refuses a renewal past the cap (dom177); the new token is read back from the row.
      const newExpiresAt = partnerInvitationExpiresAt();

      const { data: updatedRows, error: updateError } = await client
        .from('partner_invitations')
        .update({
          expires_at: newExpiresAt.toISOString(),
          updated_at: new Date().toISOString(),
          updated_by: user.id,
        })
        .eq('id', data.invitationId)
        .select('id, invitation_token');

      // RLS filters rather than raises, so the rows that changed are read back: none means nothing was updated.
      const newToken = updatedRows?.[0]?.invitation_token;

      if (updateError || !updatedRows || updatedRows.length === 0 || !newToken) {
        console.error('Error updating invitation:', updateError);
        return {
          success: false,
          error: 'Failed to update invitation',
        };
      }

      // Send the invitation email directly
      try {
        const invitationUrl = `${process.env.NEXT_PUBLIC_SITE_URL}/auth/accept-partner-invitation?token=${newToken}`;
        
        // Get LSP account details
        const { data: lspAccount } = await client
          .from('accounts')
          .select('name, picture_url')
          .eq('id', data.accountId)
          .single();

        // Send email using mailer
        const { renderPartnerInviteEmail } = await import('@kit/email-templates');
        const { getMailer } = await import('@kit/mailers');

        const mailer = await getMailer();
        const { html, subject } = await renderPartnerInviteEmail({
          link: invitationUrl,
          invitedCompanyEmail: invitation.partner_email,
          inviter: (user as any).displayName || user.email || '',
          productName: process.env.NEXT_PUBLIC_PRODUCT_NAME || '',
          lspName: lspAccount?.name || '',
          lspLogo: lspAccount?.picture_url ?? undefined,
          message: invitation.invitation_message || undefined,
        });

        await mailer.sendEmail({
          from: EMAIL_SENDER,
          to: invitation.partner_email,
          subject,
          html,
        });
      } catch (emailError) {
        console.error('Error sending invitation email:', emailError);
        // Don't fail the whole operation if email fails
      }

      // Log for debugging, without the token or the link that carries it
      console.log('\n====================================');
      console.log('SUBCONTRACTOR INVITATION RESENT');
      console.log('====================================');
      console.log('Email:', invitation.partner_email);
      console.log('Name:', invitation.partner_name);
      console.log('====================================\n');

      return {
        success: true,
        message: 'Invitation resent successfully',
      };
    } catch (error) {
      console.error('Error resending partner invitation:', error);
      return {
        success: false,
        error: 'An unexpected error occurred',
      };
    }
  },
  {
    auth: true,
    schema: ResendPartnerInvitationSchema,
  }
);

/**
 * Cancel a partner invitation
 */
export const cancelPartnerInvitationAction = enhanceAction(
  async (data, user) => {
    const client = getSupabaseServerClient();

    try {
      // Check if user has permission to manage partners
      const { data: hasPermission } = await client.rpc('has_permission', {
        user_id: user.id,
        account_id: data.accountId,
        permission_name: 'partners.manage',
      });

      if (!hasPermission) {
        return {
          success: false,
          error: 'You do not have permission to manage partners',
        };
      }

      // Update invitation status to declined (cancelled by sender)
      const { data: cancelledRows, error: updateError } = await client
        .from('partner_invitations')
        .update({
          status: 'declined',
          declined_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          updated_by: user.id,
        })
        .eq('id', data.invitationId)
        .eq('primary_lsp_account_id', data.accountId)
        .eq('status', 'pending')
        .select('id');

      // RLS filters rather than raises, so the rows that changed are read back: none means nothing was cancelled
      // (already processed, or not this account's).
      if (updateError || !cancelledRows || cancelledRows.length === 0) {
        console.error('Error cancelling invitation:', updateError);
        return {
          success: false,
          error: 'Failed to cancel invitation',
        };
      }

      return {
        success: true,
        message: 'Invitation cancelled successfully',
      };
    } catch (error) {
      console.error('Error cancelling partner invitation:', error);
      return {
        success: false,
        error: 'An unexpected error occurred',
      };
    }
  },
  {
    auth: true,
    schema: CancelPartnerInvitationSchema,
  }
);