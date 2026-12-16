import { NextResponse } from 'next/server';

import { enhanceRouteHandler } from '@kit/next/routes';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { z } from 'zod';
import { isSuperAdmin } from '@kit/admin';
import { getMailer } from '@kit/mailers';
import { renderBusinessInvitationEmail, renderBusinessInvitationEmailSimple } from '@kit/email-templates';
import { getLogger } from '@kit/shared/logger';

// Module-load Zod-validated EMAIL_FROM (Phase 49 EMDOMAIN-02 / D-03 hard-fail).
const EMAIL_FROM = z
  .string({ required_error: 'EMAIL_FROM is required' })
  .min(1)
  .parse(process.env.EMAIL_FROM);

// Schema for request body
const ResendInvitationSchema = z.object({
  accountId: z.string().uuid(),
});

export const POST = enhanceRouteHandler(
  async ({ body }) => {
    // Check if user is super admin
    const client = getSupabaseServerClient();
    const isAdmin = await isSuperAdmin(client);

    if (!isAdmin) {
      return NextResponse.json(
        { error: 'Unauthorized. Only super admins can resend invitations.' },
        { status: 403 }
      );
    }

    // Resend the invitation using the database function
    const { data: rpcData, error } = await client.rpc('resend_business_invitation', {
      p_account_id: body.accountId,
    });

    const data = rpcData as any as { account_id: string; account_slug: string; invitation_url: string; contact_email: string; expires_at: string; message: string };

    if (error) {
      console.error('Error resending business invitation:', error);
      return NextResponse.json(
        { error: 'Failed to resend invitation' },
        { status: 500 }
      );
    }

    // Get account details for the email
    const adminClient = getSupabaseServerAdminClient();
    const { data: account } = await adminClient
      .from('accounts')
      .select('name, account_type')
      .eq('id', body.accountId)
      .single();

    if (!account) {
      return NextResponse.json(
        { error: 'Account not found' },
        { status: 404 }
      );
    }

    // Send the new invitation email
    const logger = await getLogger();
    const ctx = {
      name: 'admin.resend-business-invitation',
      accountId: body.accountId,
      contactEmail: data.contact_email,
    };

    try {
      logger.info(ctx, 'Resending business invitation email...');

      // Fix the invitation URL to use the correct site URL
      const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
      const invitationPath = data.invitation_url?.replace(/^https?:\/\/[^/]+/, '') || data.invitation_url;
      const fullInvitationUrl = invitationPath?.startsWith('http') 
        ? invitationPath 
        : `${siteUrl}${invitationPath}`;

      const emailData = {
        invitationUrl: fullInvitationUrl,
        accountName: account.name,
        accountType: account.account_type as 'shipper' | 'lsp',
        inviterName: 'Trizel Admin',
        expiresAt: data.expires_at,
        productName: process.env.NEXT_PUBLIC_PRODUCT_NAME || 'Trizel AI',
        language: 'en',
      };

      console.log('RESEND - Rendering business invitation email with data:', { ...emailData, invitationUrl: undefined });
      
      // Temporarily use simple template for testing
      const USE_SIMPLE_TEMPLATE = false;
      
      const { html, subject } = USE_SIMPLE_TEMPLATE 
        ? await renderBusinessInvitationEmailSimple(emailData)
        : await renderBusinessInvitationEmail(emailData);
      
      console.log('RESEND - Email rendered successfully');
      console.log('RESEND - Using template:', USE_SIMPLE_TEMPLATE ? 'SIMPLE' : 'FULL');
      console.log('RESEND - Subject:', subject);
      console.log('RESEND - HTML length:', html.length);

      const mailer = await getMailer();
      
      const emailPayload = {
        to: data.contact_email,
        from: EMAIL_FROM,
        subject,
        html,
      };
      
      console.log('RESEND - Sending email with payload:', {
        ...emailPayload,
        html: `${emailPayload.html.substring(0, 200)}... (truncated)`
      });
      
      await mailer.sendEmail(emailPayload);

      logger.info(ctx, 'Business invitation email resent successfully');
    } catch (emailError) {
      logger.error({ ...ctx, error: emailError }, 'Failed to resend business invitation email');
      
      // Don't fail the resend if email fails
      // The invitation link is still valid
      console.error('Failed to resend email but invitation is valid:', emailError);
    }

    // Return the invitation details
    return NextResponse.json({
      accountId: data.account_id,
      accountSlug: data.account_slug,
      invitationUrl: data.invitation_url,
      contactEmail: data.contact_email,
      expiresAt: data.expires_at,
      message: data.message,
    });
  },
  {
    schema: ResendInvitationSchema,
    auth: true,
  }
);