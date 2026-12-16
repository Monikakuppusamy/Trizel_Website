import { redirect } from 'next/navigation';
import type { NextRequest } from 'next/server';

import { createAuthCallbackService } from '@kit/supabase/auth';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import pathsConfig from '~/config/paths.config';

export async function GET(request: NextRequest) {
  const client = getSupabaseServerClient();
  const service = createAuthCallbackService(client);
  
  // Check if this is a business account invitation (hex token vs UUID)
  const searchParams = new URL(request.url).searchParams;
  const inviteToken = searchParams.get('invite_token');
  
  let joinPath = pathsConfig.app.joinTeam;
  let isBusinessInvite = false;
  
  // Business account invitations use hex tokens (64 chars), regular team invitations use UUIDs (36 chars)
  if (inviteToken && inviteToken.length === 64 && /^[a-f0-9]+$/i.test(inviteToken)) {
    joinPath = '/claim-business';
    isBusinessInvite = true;
  }

  const { nextPath } = await service.exchangeCodeForSession(request, {
    joinTeamPath: joinPath,
    redirectPath: pathsConfig.app.home,
  });
  
  // If it's a business invitation, we need to modify the final URL structure
  if (isBusinessInvite && nextPath.startsWith('/claim-business')) {
    // The service will have created /claim-business?invite_token=xxx
    // We need to change it to /claim-business/xxx
    const url = new URL(nextPath, request.url);
    if (url.searchParams.has('invite_token')) {
      const token = url.searchParams.get('invite_token');
      return redirect(`/claim-business/${token}`);
    }
  }

  // Check for partner invitation token in callback params
  const partnerToken = searchParams.get('token');
  const next = searchParams.get('next');
  
  // If we have a partner token and next path pointing to accept-partner-invitation,
  // redirect there with the token
  if (partnerToken && next === '/auth/accept-partner-invitation') {
    return redirect(`/auth/accept-partner-invitation?token=${partnerToken}`);
  }

  // Check if user is a vendor who needs to complete onboarding
  const { data: { user } } = await client.auth.getUser();
  
  if (user) {
    // Check if there's a pending vendor invitation
    const { data: vendorInvitation } = await client
      .from('vendor_invitations')
      .select('*, shipper_account:shipper_account_id(slug)')
      .eq('vendor_email', user.email!)
      .eq('status', 'accepted')
      .single();

    if (vendorInvitation) {
      // Get vendor's personal account
      const { data: vendorAccount } = await client
        .from('accounts')
        .select('id')
        .eq('primary_owner_user_id', user.id)
        .eq('is_personal_account', true)
        .single();

      if (vendorAccount) {
        // Check if vendor has completed onboarding
        const { data: vendorRelationship } = await client
          .from('vendor_relationships')
          .select('vendor_data')
          .eq('vendor_account_id', vendorAccount.id)
          .eq('shipper_account_id', vendorInvitation.shipper_account_id)
          .single();

        if (!(vendorRelationship?.vendor_data as any)?.onboarding_completed) {
          // Redirect to vendor onboarding form
          const shipperSlug = (vendorInvitation as any).shipper_account.slug;
          const redirectPath = nextPath.includes(shipperSlug) 
            ? nextPath 
            : `/home/${shipperSlug}`;
            
          return redirect(`/auth/vendor-onboarding?token=${vendorInvitation.invitation_token}&redirect=${encodeURIComponent(redirectPath)}`);
        }
      }
    }
  }

  return redirect(nextPath);
}
