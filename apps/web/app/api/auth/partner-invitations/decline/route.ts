import { NextRequest, NextResponse } from 'next/server';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import pathsConfig from '~/config/paths.config';

export async function POST(request: NextRequest) {
  // Handle both JSON and FormData
  let token: string;
  
  const contentType = request.headers.get('content-type');
  
  if (contentType?.includes('application/json')) {
    const body = await request.json();
    token = body.token;
  } else {
    const formData = await request.formData();
    token = formData.get('token') as string;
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

  // Update invitation status to declined (not rejected - following the check constraint)
  const { error } = await adminClient
    .from('partner_invitations')
    .update({ 
      status: 'declined',
      declined_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    })
    .eq('invitation_token', token)
    .eq('status', 'pending');

  if (error) {
    console.error('Error declining invitation:', error);
    return NextResponse.json({ error: 'Failed to decline invitation' }, { status: 500 });
  }

  // Return success response with redirect URL
  return NextResponse.json({ 
    success: true, 
    redirectUrl: pathsConfig.app.home,
    message: 'Partner invitation declined'
  });
}