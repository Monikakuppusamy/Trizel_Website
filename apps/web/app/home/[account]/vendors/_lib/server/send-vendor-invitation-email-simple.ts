import 'server-only';

import { z } from 'zod';
import { getLogger } from '@kit/shared/logger';

const invitePath = '/join';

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

interface SendVendorInvitationEmailParams {
  invitation: {
    id: string;
    vendor_email: string;
    vendor_name: string;
    invitation_message?: string | null;
  };
  shipper: {
    name: string;
    email?: string;
  };
  // The team invitation token (from invitations table)
  inviteToken: string;
}

function getInvitationLink(inviteToken: string, email: string) {
  const searchParams = new URLSearchParams({
    invite_token: inviteToken,
    email: email,
  }).toString();

  const href = new URL(env.invitePath, env.siteURL).href;

  return `${href}?${searchParams}`;
}

export async function sendVendorInvitationEmail({
  invitation,
  shipper,
  inviteToken,
}: SendVendorInvitationEmailParams) {
  const logger = await getLogger();

  const ctx = {
    name: 'vendor.invitation.email',
    invitationId: invitation.id,
    vendorEmail: invitation.vendor_email,
    shipperName: shipper.name,
  };

  const invitationUrl = getInvitationLink(inviteToken, invitation.vendor_email);

  logger.info(ctx, 'Sending vendor invitation email...');

  try {
    const { renderVendorInviteEmail } = await import('@kit/email-templates');
    const { getMailer } = await import('@kit/mailers');

    const mailer = await getMailer();

    const { html, subject } = await renderVendorInviteEmail({
      shipperName: shipper.name,
      vendorName: invitation.vendor_name || 'Vendor',
      vendorEmail: invitation.vendor_email,
      message: invitation.invitation_message,
      link: invitationUrl,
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
        logger.error({ error, ...ctx }, 'Failed to send vendor invitation email');
      });

    return { success: true, invitationUrl };
  } catch (error) {
    logger.error({ error, ...ctx }, 'Failed to send vendor invitation email');

    // Return success anyway - email failure should not fail the invitation
    return { success: true, invitationUrl };
  }
}
