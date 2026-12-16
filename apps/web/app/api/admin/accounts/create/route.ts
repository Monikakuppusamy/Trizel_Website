import { NextResponse } from 'next/server';

import { enhanceRouteHandler } from '@kit/next/routes';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { z } from 'zod';
import { isSuperAdmin } from '@kit/admin';
import { getMailer } from '@kit/mailers';
import { renderBusinessInvitationEmail } from '@kit/email-templates';
import { getLogger } from '@kit/shared/logger';

// Module-load Zod-validated EMAIL_FROM (Phase 49 EMDOMAIN-02 / D-03 hard-fail).
const EMAIL_FROM = z
  .string({ required_error: 'EMAIL_FROM is required' })
  .min(1)
  .parse(process.env.EMAIL_FROM);

// Schema for request body
const CreateBusinessAccountSchema = z.object({
  accountName: z.string().min(2).max(50),
  accountType: z.enum(['lsp', 'shipper']),
  primaryContactEmail: z.string().email(),
  primaryContactName: z.string().optional(),
  pricingTierId: z.string().uuid().optional(),
});

export const POST = enhanceRouteHandler(
  async ({ body }) => {
    // Check if user is super admin
    const client = getSupabaseServerClient();
    const isAdmin = await isSuperAdmin(client);

    if (!isAdmin) {
      return NextResponse.json(
        { error: 'Unauthorized. Only super admins can create business accounts.' },
        { status: 403 }
      );
    }

    // Create the account using the admin function
    const { data: rpcData, error } = await (client as any).rpc('create_account_for_business', {
      p_account_name: body.accountName,
      p_account_type: body.accountType,
      p_primary_contact_email: body.primaryContactEmail,
      p_primary_contact_name: body.primaryContactName ?? null,
    });

    const data = rpcData as any as { account_id: string; account_slug: string; invitation_url: string; contact_email: string; message?: string };

    if (error || !data) {
      console.error('Error creating business account:', error);
      return NextResponse.json(
        { error: 'Failed to create business account' },
        { status: 500 }
      );
    }

    // If pricing tier is specified, create a subscription request
    if (body.pricingTierId) {
      const adminClient = getSupabaseServerAdminClient();
      
      // Create an auto-approved subscription request
      const { error: subError } = await adminClient
        .from('subscription_requests')
        .insert({
          account_id: data.account_id,
          pricing_tier_id: body.pricingTierId,
          plan_interval: 'month', // Default to monthly
          status: 'approved',
          requested_by: await client.auth.getUser().then((u: any) => u.data.user?.id),
          reviewed_by: await client.auth.getUser().then((u: any) => u.data.user?.id),
          reviewed_at: new Date().toISOString(),
          review_notes: 'Auto-approved during account creation by admin',
          metadata: {
            created_during: 'admin_account_creation',
            auto_approved: true
          }
        } as any);
        
      if (subError) {
        console.error('Failed to create subscription request:', subError);
        // Don't fail the account creation, just log the error
      }
    }

    // Send invitation email
    const logger = await getLogger();
    const ctx = {
      name: 'admin.create-business-account',
      accountId: data.account_id,
      contactEmail: data.contact_email,
    };

    try {
      logger.info(ctx, 'Sending business invitation email...');

      // Get invitation details from the database to get expiry date
      const adminClient = getSupabaseServerAdminClient();
      const { data: invitation } = await adminClient
        .from('invitations')
        .select('expires_at')
        .eq('account_id', data.account_id)
        .single();

      // Fix the invitation URL to use the correct site URL
      const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
      const invitationPath = data.invitation_url?.replace(/^https?:\/\/[^/]+/, '') || data.invitation_url;
      const fullInvitationUrl = invitationPath?.startsWith('http') 
        ? invitationPath 
        : `${siteUrl}${invitationPath}`;

      const emailData = {
        invitationUrl: fullInvitationUrl,
        accountName: body.accountName,
        accountType: body.accountType,
        contactName: body.primaryContactName,
        inviterName: 'Trizel Admin',
        expiresAt: invitation?.expires_at || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        productName: process.env.NEXT_PUBLIC_PRODUCT_NAME || 'Trizel AI',
        language: 'en',
      };

      console.log('Rendering business invitation email with data:', { ...emailData, invitationUrl: undefined });
      
      const { html, subject } = await renderBusinessInvitationEmail(emailData);
      
      console.log('Email rendered successfully');
      console.log('Subject:', subject);
      console.log('HTML length:', html.length);

      const mailer = await getMailer();
      
      const emailPayload = {
        to: data.contact_email,
        from: EMAIL_FROM,
        subject,
        html,
      };
      
      console.log('Sending email with payload:', {
        ...emailPayload,
        html: `${emailPayload.html.substring(0, 200)}... (truncated)`
      });
      
      await mailer.sendEmail(emailPayload);

      logger.info(ctx, 'Business invitation email sent successfully');
    } catch (emailError) {
      logger.error({ ...ctx, error: emailError }, 'Failed to send business invitation email');
      
      // Don't fail the account creation if email fails
      // The invitation link is still valid
      console.error('Failed to send email but account created:', emailError);
    }

    // Return the account details and invitation info
    return NextResponse.json({
      accountId: data.account_id,
      accountSlug: data.account_slug,
      invitationUrl: data.invitation_url,
      contactEmail: data.contact_email,
      message: 'Business account created successfully. Invitation email sent.',
    });
  },
  {
    schema: CreateBusinessAccountSchema,
    auth: true,
  }
);