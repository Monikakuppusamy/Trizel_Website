import { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { getLogger } from '@kit/shared/logger';
import { Database } from '@kit/supabase/database';

type VendorInvitation = Database['public']['Tables']['vendor_invitations']['Row'];

const invitePath = '/vendor-onboarding';

const siteURL = process.env.NEXT_PUBLIC_SITE_URL;
const productName = process.env.NEXT_PUBLIC_PRODUCT_NAME ?? 'Trizel';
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

export function createVendorInvitationsWebhookService(
  client: SupabaseClient<Database>,
) {
  return new VendorInvitationsWebhookService(client);
}

class VendorInvitationsWebhookService {
  private namespace = 'vendor.invitations.webhook';

  constructor(private readonly adminClient: SupabaseClient<Database>) {}

  /**
   * @name handleVendorInvitationWebhook
   * @description Handles the webhook event for vendor invitations
   * @param invitation
   */
  async handleVendorInvitationWebhook(invitation: VendorInvitation) {
    return this.dispatchVendorInvitationEmail(invitation);
  }

  private async dispatchVendorInvitationEmail(invitation: VendorInvitation) {
    const logger = await getLogger();

    logger.info(
      { invitationId: invitation.id, name: this.namespace },
      'Handling vendor invitation webhook event...',
    );

    // Get shipper account details
    const shipper = await this.adminClient
      .from('accounts')
      .select('name, email')
      .eq('id', invitation.shipper_account_id)
      .single();

    if (shipper.error) {
      logger.error(
        {
          error: shipper.error,
          name: this.namespace,
        },
        'Failed to fetch shipper details',
      );

      throw shipper.error;
    }

    const ctx = {
      invitationId: invitation.id,
      vendorEmail: invitation.vendor_email,
      shipperName: shipper.data.name,
      name: this.namespace,
    };

    logger.info(ctx, 'Invitation retrieved. Sending vendor invitation email...');

    try {
      const { renderVendorInviteEmail } = await import('@kit/email-templates');
      const { getMailer } = await import('@kit/mailers');

      const mailer = await getMailer();
      const link = this.getInvitationLink(invitation.invitation_token);

      const { html, subject } = await renderVendorInviteEmail({
        shipperName: shipper.data.name,
        vendorName: invitation.vendor_name || 'Vendor',
        vendorEmail: invitation.vendor_email,
        message: invitation.invitation_message,
        link,
        productName: env.productName,
      });

      await mailer
        .sendEmail({
          from: env.emailSender,
          to: invitation.vendor_email,
          subject,
          html,
        })
        .then(() => {
          logger.info(ctx, 'Vendor invitation email successfully sent!');
        })
        .catch((error) => {
          console.error(error);

          logger.error({ error, ...ctx }, 'Failed to send vendor invitation email');
        });

      return {
        success: true,
      };
    } catch (error) {
      console.error(error);
      logger.warn({ error, ...ctx }, 'Failed to invite vendor');

      return {
        error,
        success: false,
      };
    }
  }

  private getInvitationLink(token: string) {
    const searchParams = new URLSearchParams({
      token: token,
    }).toString();

    const href = new URL(env.invitePath, env.siteURL).href;

    return `${href}?${searchParams}`;
  }
}
