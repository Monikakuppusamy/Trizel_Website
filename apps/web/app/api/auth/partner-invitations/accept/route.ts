import { NextRequest, NextResponse } from 'next/server';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import pathsConfig from '~/config/paths.config';

export async function POST(request: NextRequest) {
  // Handle both JSON and FormData
  let token: string;
  let markup: number | undefined;
  
  const contentType = request.headers.get('content-type');
  
  if (contentType?.includes('application/json')) {
    const body = await request.json();
    token = body.token;
    markup = body.markup;
  } else {
    const formData = await request.formData();
    token = formData.get('token') as string;
    const markupValue = formData.get('markup');
    markup = markupValue ? parseInt(markupValue as string, 10) : undefined;
  }

  if (!token) {
    return NextResponse.json({ error: 'Invalid token' }, { status: 400 });
  }

  const client = getSupabaseServerClient();
  const adminClient = getSupabaseServerAdminClient();

  // Get current user
  const {
    data: { user },
  } = await client.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  // Get invitation details
  const { data: invitation, error: invitationError } = await adminClient
    .from('partner_invitations')
    .select('*')
    .eq('invitation_token', token)
    .eq('status', 'pending')
    .single();

  if (invitationError || !invitation) {
    return NextResponse.json({ error: 'Invalid or expired invitation' }, { status: 400 });
  }

  // Check if invitation has expired
  if (new Date(invitation.expires_at) < new Date()) {
    return NextResponse.json({ error: 'Invitation has expired' }, { status: 400 });
  }

  // Start a transaction to accept the invitation
  try {
    // Call the accept_partner_invitation function
    const { data, error } = await client.rpc('accept_partner_invitation', {
      p_invitation_token: token
    });

    if (error) {
      console.error('Error accepting invitation:', error);
      return NextResponse.json({ error: 'Failed to accept invitation' }, { status: 500 });
    }

    // Get the partner relationship for redirect
    const { data: relationship } = await client
      .from('partner_relationships')
      .select(`
        primary_lsp_account:accounts!partner_relationships_primary_lsp_account_id_fkey (
          slug
        )
      `)
      .eq('partner_user_id', user.id)
      .eq('primary_lsp_account_id', invitation.primary_lsp_account_id)
      .single();

    // Return success with redirect URL
    const redirectUrl = relationship?.primary_lsp_account?.slug 
      ? `/home/${relationship.primary_lsp_account.slug}`
      : pathsConfig.app.home;

    return NextResponse.json({ 
      success: true, 
      redirectUrl,
      message: 'Partner invitation accepted successfully'
    });
  } catch (error) {
    console.error('Error in accept invitation flow:', error);
    return NextResponse.json({ error: 'An unexpected error occurred' }, { status: 500 });
  }
}