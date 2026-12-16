import { NextRequest, NextResponse } from 'next/server';

import { createAuthCallbackService } from '@kit/supabase/auth';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import pathsConfig from '~/config/paths.config';

export async function GET(request: NextRequest) {
  const service = createAuthCallbackService(getSupabaseServerClient());
  
  // Check if this is a business account invitation (hex token vs UUID)
  const url = new URL(request.url);
  const callbackParam = url.searchParams.get('next') ?? url.searchParams.get('callback');
  const callbackUrl = callbackParam ? new URL(callbackParam, request.url) : null;
  const inviteToken = callbackUrl?.searchParams.get('invite_token');
  
  let joinPath = pathsConfig.app.joinTeam;
  
  // Business account invitations use hex tokens (64 chars), regular team invitations use UUIDs (36 chars)
  if (inviteToken && inviteToken.length === 64 && /^[a-f0-9]+$/i.test(inviteToken)) {
    // For business invitations, we use a base path and let the service add the token as a param
    joinPath = '/claim-business';
  }

  const redirectUrl = await service.verifyTokenHash(request, {
    joinTeamPath: joinPath,
    redirectPath: pathsConfig.app.home,
  });
  
  // If it's a business invitation, we need to modify the final URL structure
  if (inviteToken && inviteToken.length === 64 && /^[a-f0-9]+$/i.test(inviteToken)) {
    // The service will have created /claim-business?invite_token=xxx
    // We need to change it to /claim-business/xxx
    const finalUrl = new URL(redirectUrl);
    if (finalUrl.pathname === '/claim-business' && finalUrl.searchParams.has('invite_token')) {
      const token = finalUrl.searchParams.get('invite_token');
      finalUrl.pathname = `/claim-business/${token}`;
      finalUrl.searchParams.delete('invite_token');
      return NextResponse.redirect(finalUrl);
    }
  }

  return NextResponse.redirect(redirectUrl);
}
