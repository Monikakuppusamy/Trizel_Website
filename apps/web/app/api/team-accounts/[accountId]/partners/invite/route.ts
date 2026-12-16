import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { type PermissionContext, enhanceRouteHandler } from '@kit/next/routes';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { partnerInvitationExpiresAt } from '~/lib/partners/invitation-lifetime';
import { PERMISSIONS } from '~/lib/permissions';

// Module-load Zod-validated EMAIL_SENDER (Phase 49 EMDOMAIN-02 / D-03 hard-fail).
const EMAIL_SENDER = z
  .string({ required_error: 'EMAIL_SENDER is required' })
  .min(1)
  .parse(process.env.EMAIL_SENDER);

const InvitePartnerSchema = z.object({
  email: z.string().email(),
  name: z.string().min(2),
  message: z.string().optional(),
  markup: z.number().min(0).max(100),
});

// The account the permission is checked on. The handler writes to `checkedAccountId`, the id this
// returned, so the account checked is always the account written to.
function accountIdFrom(request: NextRequest) {
  return request.nextUrl.pathname.split('/')[3]!;
}

export const POST = enhanceRouteHandler(
  async ({ body, user, checkedAccountId }) => {
    const accountId = checkedAccountId;
    const client = getSupabaseServerClient();

    // Check if account is an LSP account
    const { data: account, error: accountError } = await client
      .from('accounts')
      .select('account_type')
      .eq('id', accountId)
      .single();

    if (accountError || account?.account_type !== 'lsp') {
      return NextResponse.json(
        { error: 'Only LSP accounts can invite partners' },
        { status: 400 }
      );
    }

    // Check if partner email is already invited or active
    const { data: existingInvitation } = await client
      .from('partner_invitations')
      .select('id, status')
      .eq('primary_lsp_account_id', accountId)
      .eq('partner_email', body.email)
      .in('status', ['pending', 'accepted'])
      .maybeSingle();

    if (existingInvitation) {
      return NextResponse.json(
        { 
          error: existingInvitation.status === 'accepted' 
            ? 'This partner is already active' 
            : 'An invitation is already pending for this email' 
        },
        { status: 400 }
      );
    }

    // Create the invitation. The database issues the token (dom178); it is read back from the inserted row.
    const expiresAt = partnerInvitationExpiresAt();

    // Only store the personal message, not the markup
    const invitationMessage = body.message || null;

    const { data: invitation, error: invitationError } = await client
      .from('partner_invitations')
      .insert({
        primary_lsp_account_id: accountId,
        partner_email: body.email,
        partner_name: body.name,
        invitation_message: invitationMessage,
        expires_at: expiresAt.toISOString(),
        created_by: user.id,
      } as any)
      .select()
      .single();

    if (invitationError || !invitation?.invitation_token) {
      console.error('Error creating invitation:', invitationError);
      return NextResponse.json(
        { error: 'Failed to create invitation' },
        { status: 500 }
      );
    }

    // Send invitation email directly (backup if webhook doesn't work)
    const invitationUrl = `${process.env.NEXT_PUBLIC_SITE_URL}/auth/accept-partner-invitation?token=${invitation.invitation_token}`;
    
    try {
      console.log('Attempting to send partner invitation email directly...');
      
      const { renderPartnerInviteEmail } = await import('@kit/email-templates');
      const { getMailer } = await import('@kit/mailers');
      
      // Get account details for the email
      const { data: lspAccount } = await client
        .from('accounts')
        .select('name, picture_url')
        .eq('id', accountId)
        .single();
      
      const mailer = await getMailer();
      
      const { html, subject } = await renderPartnerInviteEmail({
        link: invitationUrl,
        invitedCompanyEmail: body.email,
        inviter: user.email || 'LSP Admin',
        productName: process.env.NEXT_PUBLIC_PRODUCT_NAME || 'Platform',
        lspName: lspAccount?.name || body.name,
        lspLogo: lspAccount?.picture_url ?? undefined,
        message: body.message,
      });
      
      await mailer.sendEmail({
        from: EMAIL_SENDER,
        to: body.email,
        subject,
        html,
      });
      
      console.log('Partner invitation email sent successfully!');
    } catch (emailError) {
      console.error('Failed to send partner invitation email:', emailError);
      // Don't fail the invitation creation if email fails
    }

    return NextResponse.json({
      success: true,
      invitation: {
        id: invitation.id,
        email: invitation.partner_email,
        name: invitation.partner_name,
        expiresAt: invitation.expires_at,
      },
    });
  },
  {
    schema: InvitePartnerSchema,
    auth: true,
    permission: {
      name: PERMISSIONS.partnersManage,
      accountId: ({ request }: PermissionContext) => accountIdFrom(request),
      message: 'You do not have permission to invite partners',
    },
  }
);