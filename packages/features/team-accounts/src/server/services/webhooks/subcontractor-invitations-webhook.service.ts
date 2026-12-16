import { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { getLogger } from '@kit/shared/logger';
import { Database } from '@kit/supabase/database';

type SubcontractorInvitation = Database['public']['Tables']['subcontractor_invitations']['Row'];

const invitePath = '/auth/accept-subcontractor-invitation';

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

export function createSubcontractorInvitationsWebhookService(
  client: SupabaseClient<Database>,
) {
  return new SubcontractorInvitationsWebhookService(client);
}

class SubcontractorInvitationsWebhookService {
  private namespace = 'subcontractor.invitations.webhook';

  constructor(private readonly adminClient: SupabaseClient<Database>) {}

  /**
   * @name handleSubcontractorInvitationWebhook
   * @description Handles the webhook event for subcontractor invitations
   * @param invitation
   */
  async handleSubcontractorInvitationWebhook(invitation: SubcontractorInvitation) {
    return this.dispatchSubcontractorInvitationEmail(invitation);
  }

  private async dispatchSubcontractorInvitationEmail(invitation: SubcontractorInvitation) {
    const logger = await getLogger();

    logger.info(
      { invitationId: invitation.id, name: this.namespace },
      'Handling subcontractor invitation webhook event...',
    );

    // Get inviter details from created_by field
    if (!invitation.created_by) {
      throw new Error('Invitation has no created_by field');
    }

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

    logger.info(ctx, 'Invitation retrieved. Sending subcontractor invitation email...');

    try {
      const { renderSubcontractorInviteEmail } = await import('@kit/email-templates');
      const { getMailer } = await import('@kit/mailers');

      const mailer = await getMailer();
      const link = this.getInvitationLink(
        invitation.invitation_token,
        invitation.subcontractor_email,
      );

      const { html, subject } = await renderSubcontractorInviteEmail({
        link,
        invitedCompanyEmail: invitation.subcontractor_email,
        inviter: inviter.data.name ?? inviter.data.email ?? '',
        productName: env.productName,
        lspName: lsp.data.name,
        lspLogo: lsp.data.picture_url ?? undefined,
        message: invitation.invitation_message || undefined,
      });

      await mailer
        .sendEmail({
          from: env.emailSender,
          to: invitation.subcontractor_email,
          subject,
          html,
        })
        .then(() => {
          logger.info(ctx, 'Subcontractor invitation email successfully sent!');
        })
        .catch((error) => {
          console.error(error);

          logger.error({ error, ...ctx }, 'Failed to send subcontractor invitation email');
        });

      return {
        success: true,
      };
    } catch (error) {
      console.error(error);
      logger.warn({ error, ...ctx }, 'Failed to invite subcontractor');

      return {
        error,
        success: false,
      };
    }
  }

  private getInvitationLink(token: string, email: string) {
    const searchParams = new URLSearchParams({
      token: token,  // Changed from invite_token to token
    }).toString();

    const href = new URL(env.invitePath, env.siteURL).href;

    return `${href}?${searchParams}`;
  }
}