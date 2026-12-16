import { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { getLogger } from '@kit/shared/logger';
import { Database } from '@kit/supabase/database';

type PartnerInvitation = Database['public']['Tables']['partner_invitations']['Row'];

const invitePath = '/auth/accept-partner-invitation';

const siteURL = process.env.NEXT_PUBLIC_SITE_URL;
const productName = process.env.NEXT_PUBLIC_PRODUCT_NAME ?? '';
const emailSender = process.env.EMAIL_SENDER;

const env = z
  .object({
    invitePath: z
      .string({
        required_error: 'The property invitePath is required',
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
    invitePath,
    siteURL,
    productName,
    emailSender,
  });

export function createPartnerInvitationsWebhookService(
  client: SupabaseClient<Database>,
) {
  return new PartnerInvitationsWebhookService(client);
}

class PartnerInvitationsWebhookService {
  private namespace = 'partner.invitations.webhook';

  constructor(private readonly adminClient: SupabaseClient<Database>) {}

  /**
   * @name handlePartnerInvitationWebhook
   * @description Handles the webhook event for partner invitations
   * @param invitation
   */
  async handlePartnerInvitationWebhook(invitation: PartnerInvitation) {
    return this.dispatchPartnerInvitationEmail(invitation);
  }

  private async dispatchPartnerInvitationEmail(invitation: PartnerInvitation) {
    const logger = await getLogger();

    logger.info(
      { invitationId: invitation.id, name: this.namespace },
      'Handling partner invitation webhook event...',
    );

    // partner_invitations.created_by can be NULL after the creating user is deleted
    // (Phase 32 ON DELETE SET NULL). Skip the webhook if the inviter is no longer
    // available — there is no one to render "inviter" metadata from.
    if (!invitation.created_by) {
      logger.warn(
        { invitationId: invitation.id, name: this.namespace },
        'Partner invitation has null created_by (inviter was deleted); skipping email dispatch',
      );
      return;
    }

    // Get inviter details from created_by field
    const inviter = await this.adminClient
      .from('accounts')
      .select('email, name')
      .eq('id', invitation.created_by)
      .single();

    if (inviter.error) {
      logger.error(
        {
          error: inviter.error,
          name: this.namespace,
        },
        'Failed to fetch inviter details',
      );

      throw inviter.error;
    }

    // Get LSP account details
    const lsp = await this.adminClient
      .from('accounts')
      .select('name, picture_url')
      .eq('id', invitation.primary_lsp_account_id)
      .single();

    if (lsp.error) {
      logger.error(
        {
          error: lsp.error,
          name: this.namespace,
        },
        'Failed to fetch LSP details',
      );

      throw lsp.error;
    }

    const ctx = {
      invitationId: invitation.id,
      name: this.namespace,
    };

    logger.info(ctx, 'Invitation retrieved. Sending partner invitation email...');

    try {
      const { renderPartnerInviteEmail } = await import('@kit/email-templates');
      const { getMailer } = await import('@kit/mailers');

      const mailer = await getMailer();
      const link = this.getInvitationLink(
        invitation.invitation_token,
        invitation.partner_email,
      );

      const { html, subject } = await renderPartnerInviteEmail({
        link,
        invitedCompanyEmail: invitation.partner_email,
        inviter: inviter.data.name ?? inviter.data.email ?? '',
        productName: env.productName,
        lspName: lsp.data.name,
        lspLogo: lsp.data.picture_url ?? undefined,
        message: invitation.invitation_message || undefined,
      });

      await mailer
        .sendEmail({
          from: env.emailSender,
          to: invitation.partner_email,
          subject,
          html,
        })
        .then(() => {
          logger.info(ctx, 'Partner invitation email successfully sent!');
        })
        .catch((error) => {
          console.error(error);

          logger.error({ error, ...ctx }, 'Failed to send partner invitation email');
        });

      return {
        success: true,
      };
    } catch (error) {
      console.error(error);
      logger.warn({ error, ...ctx }, 'Failed to invite partner');

      return {
        error,
        success: false,
      };
    }
  }

  private getInvitationLink(token: string, email: string) {
    const searchParams = new URLSearchParams({
      token: token,
    }).toString();

    const href = new URL(env.invitePath, env.siteURL).href;

    return `${href}?${searchParams}`;
  }
}