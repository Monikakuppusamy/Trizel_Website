import { redirect } from 'next/navigation';
import { Metadata } from 'next';

import { withI18n } from '~/lib/i18n/with-i18n';
import { VendorOnboardingForm } from './_components/vendor-onboarding-form';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

export const metadata: Metadata = {
  title: 'Vendor Onboarding | Trizel',
  description: 'Complete your vendor registration'
};

interface VendorOnboardingPageProps {
  searchParams: Promise<{
    token?: string;
  }>;
}

async function getInvitationDetails(token: string) {
  const adminClient = getSupabaseServerAdminClient();

  const { data: invitation, error } = await adminClient
    .from('vendor_invitations')
    .select(`
      *,
      shipper_account:shipper_account_id (
        id,
        name,
        email,
        picture_url
      )
    `)
    .eq('invitation_token', token)
    .eq('status', 'pending')
    .gte('expires_at', new Date().toISOString())
    .single();

  if (error || !invitation) {
    return null;
  }

  return invitation;
}

/**
 * Check if a user exists in the system by email
 */
async function checkUserExists(email: string): Promise<boolean> {
  const adminClient = getSupabaseServerAdminClient();

  // Check if user exists in accounts table (personal account with this email)
  const { data: account } = await adminClient
    .from('accounts')
    .select('id')
    .eq('email', email)
    .eq('is_personal_account', true)
    .single();

  return !!account;
}

async function VendorOnboardingPage(props: VendorOnboardingPageProps) {
  const searchParams = await props.searchParams;
  const { token } = searchParams;

  if (!token) {
    redirect('/auth/sign-in');
  }

  const invitation = await getInvitationDetails(token);

  if (!invitation) {
    redirect('/auth/sign-in?error=invalid_invitation');
  }

  // Check if current user is authenticated
  const client = getSupabaseServerClient();
  const { data: { user } } = await client.auth.getUser();

  if (!user) {
    // User is not authenticated - check if they exist in the system
    const userExists = await checkUserExists(invitation.vendor_email);

    if (userExists) {
      // User exists but not logged in - redirect to sign in
      const signInUrl = new URL('/auth/sign-in', process.env.NEXT_PUBLIC_SITE_URL);
      signInUrl.searchParams.set('next', `/vendor-onboarding?token=${token}`);
      signInUrl.searchParams.set('email', invitation.vendor_email);
      redirect(signInUrl.pathname + signInUrl.search);
    } else {
      // User doesn't exist - redirect to sign up
      const signUpUrl = new URL('/auth/sign-up', process.env.NEXT_PUBLIC_SITE_URL);
      signUpUrl.searchParams.set('next', `/vendor-onboarding?token=${token}`);
      signUpUrl.searchParams.set('email', invitation.vendor_email);
      signUpUrl.searchParams.set('invite_type', 'vendor');
      // Sign-up shows its form only for a link that carries an open invitation's token (TRZ-316).
      signUpUrl.searchParams.set('vendor_token', token);
      redirect(signUpUrl.pathname + signUpUrl.search);
    }
  }

  // User is authenticated - verify they have a personal account
  const { data: userAccount } = await client
    .from('accounts')
    .select('id, account_type, email')
    .eq('id', user.id)
    .eq('is_personal_account', true)
    .single();

  if (!userAccount) {
    // User doesn't have a personal account yet - something is wrong
    redirect('/auth/sign-in?error=account_not_found');
  }

  // Note: We don't check account_type here because the vendor onboarding
  // process will set the account type to 'lsp' as part of the onboarding flow.
  // This allows new users signing up via vendor invitation to complete onboarding.

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background">
      <div className="mx-auto w-full max-w-2xl space-y-6 px-4">
        <VendorOnboardingForm invitation={invitation} />
      </div>
    </div>
  );
}

export default withI18n(VendorOnboardingPage);