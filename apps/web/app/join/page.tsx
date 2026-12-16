import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

import { ArrowLeft } from 'lucide-react';

import { AuthLayoutShell } from '@kit/auth/shared';
import { getLogger } from '@kit/shared/logger';
import { MultiFactorAuthError, requireUser } from '@kit/supabase/require-user';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { createTeamAccountsApi } from '@kit/team-accounts/api';
import {
  AcceptInvitationContainer,
  SignOutInvitationButton,
} from '@kit/team-accounts/components';
import { Button } from '@kit/ui/button';
import { Heading } from '@kit/ui/heading';
import { Trans } from '@kit/ui/trans';

import { AppLogo } from '~/components/app-logo';
import authConfig from '~/config/auth.config';
import pathsConfig from '~/config/paths.config';
import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';

import {
  existingUserSignInPath,
  prepareInvitationSignIn,
} from '~/lib/server/invitation-sign-in';

interface JoinTeamAccountPageProps {
  searchParams: Promise<{
    invite_token?: string;
    type?: 'invite' | 'magic-link';
    email?: string;
    is_new_user?: string;
  }>;
}

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();

  return {
    title: i18n.t('teams:joinTeamAccount'),
  };
};

async function JoinTeamAccountPage(props: JoinTeamAccountPageProps) {
  const searchParams = await props.searchParams;
  const token = searchParams.invite_token;

  // No token. /join/accept also lands here, with only `error`, when the link has expired (#429).
  if (!token) {
    return <InviteNotFoundOrExpiredPage />;
  }

  const client = getSupabaseServerClient();
  const auth = await requireUser(client);

  // if the user is not logged in or there is an error
  // redirect to the sign up page with the invite token
  // so that they will get back to this page after signing up
  if (auth.error ?? !auth.data) {
    if (auth.error instanceof MultiFactorAuthError) {
      const urlParams = new URLSearchParams({
        next: `${pathsConfig.app.joinTeam}?invite_token=${token}&email=${searchParams.email ?? ''}`,
      });

      const verifyMfaUrl = `${pathsConfig.auth.verifyMfa}?${urlParams.toString()}`;

      // if the user needs to verify MFA
      // redirect them to the MFA verification page
      redirect(verifyMfaUrl);
    } else {
      // A new address is signed in from a fresh invite link through
      // /auth/verify-email (bypasses PKCE). An existing user is sent to the
      // normal sign-in and comes back here to accept (see prepareInvitationSignIn).
      const adminClient = getSupabaseServerAdminClient();
      const logger = await getLogger();

      // Look up the invitation to get the email
      const { data: invitation } = await adminClient
        .from('invitations')
        .select('email')
        .eq('invite_token', token)
        .gte('expires_at', new Date().toISOString())
        .single();

      // An expired link says so, as it does for a signed-in invitee below, not a bare 404 (#429).
      if (!invitation?.email) {
        return <InviteNotFoundOrExpiredPage />;
      }

      // redirect() and notFound() throw, so the failure is caught here rather
      // than with a try block around them.
      const signIn = await prepareInvitationSignIn(
        adminClient,
        invitation.email,
      ).catch((error: unknown) => {
        logger.error({ name: 'join-page', error }, 'Failed to prepare invitation sign-in');

        return null;
      });

      if (!signIn) {
        notFound();
      }

      if (signIn.kind === 'existing-user') {
        redirect(existingUserSignInPath(token));
      }

      // Build redirect: verify-email → /join?invite_token=xxx
      const joinUrl = `${pathsConfig.app.joinTeam}?${new URLSearchParams({
        invite_token: token,
        is_new_user: 'true',
      }).toString()}`;

      const verifyParams = new URLSearchParams({
        token_hash: signIn.tokenHash,
        type: 'invite',
        next: joinUrl,
      });

      redirect(`/auth/verify-email?${verifyParams.toString()}`);
    }
  }

  // get api to interact with team accounts
  const adminClient = getSupabaseServerAdminClient();
  const api = createTeamAccountsApi(client);

  // the user is logged in, we can now check if the token is valid
  const invitation = await api.getInvitation(adminClient, token);

  if (!invitation) {
    return <InviteNotFoundOrExpiredPage />;
  }

  // The invitation is valid but was sent to another address (case insensitive). It is neither missing nor
  // expired, so say so and offer to switch account (#433). The invited address is not shown: holding the link
  // does not make you its owner.
  const isForSignedInUser =
    invitation.email.toLowerCase() === auth.data.email.toLowerCase();

  if (!isForSignedInUser) {
    return (
      <AuthLayoutShell Logo={AppLogo}>
        <InviteForAnotherAddress
          signedInEmail={auth.data.email}
          signInNext={existingUserSignInPath(token)}
        />
      </AuthLayoutShell>
    );
  }

  // we need to verify the user isn't already in the account
  // we do so by checking if the user can read the account
  // if the user can read the account, then they are already in the account
  const { data: isAlreadyTeamMember } = await client.rpc(
    'is_account_team_member',
    {
      target_account_id: invitation.account.id,
    },
  );

  // if the user is already in the account redirect to the home page
  if (isAlreadyTeamMember) {
    const { getLogger } = await import('@kit/shared/logger');
    const logger = await getLogger();

    logger.warn(
      {
        name: 'join-team-account',
        accountId: invitation.account.id,
        userId: auth.data.id,
      },
      'User is already in the account. Redirecting to account page.',
    );

    // if the user is already in the account redirect to the home page
    redirect(pathsConfig.app.home);
  }

  const email = auth.data.email ?? '';
  
  // if the user decides to sign in with a different account
  // we redirect them to the sign in page with the invite token
  const signOutNext = `${pathsConfig.auth.signIn}?invite_token=${token}`;

  // Check if this is a vendor invitation
  const { data: vendorInvitation } = await client
    .from('vendor_invitations')
    .select('*')
    .eq('vendor_email', email)
    .eq('shipper_account_id', invitation.account.id)
    .eq('status', 'pending')
    .single();

  // Determine redirect destination after accepting
  let accountHome = pathsConfig.app.accountHome.replace(
    '[account]',
    invitation.account.slug,
  );

  // If this is a vendor invitation, redirect to vendor onboarding after accepting
  // This allows vendors to complete their profile/company details
  if (vendorInvitation) {
    accountHome = `/auth/vendor-onboarding?token=${vendorInvitation.invitation_token}&redirect=${encodeURIComponent(accountHome)}`;
  }

  // Determine if we should show the account setup step (Step 2)
  // Decision logic:
  // 1. Only show for new accounts (is_new_user === 'true' or linkType === 'invite')
  // 2. Only if we don't support email only auth (magic link or OTP)
  // 3. Users can always skip and set up auth later in account settings
  const linkType = searchParams.type;
  const isNewUserParam = searchParams.is_new_user === 'true';

  // if the app supports email only auth, we don't need to setup any other auth methods
  const supportsEmailOnlyAuth =
    authConfig.providers.magicLink || authConfig.providers.otp;

  const isNewAccount = isNewUserParam || linkType === 'invite';
  const shouldSetupAccount = isNewAccount && !supportsEmailOnlyAuth;

  // Determine redirect destination after joining:
  // - If shouldSetupAccount: redirect to /identities with next param (Step 2)
  // - Otherwise: redirect directly to team home (skip Step 2)
  const nextPath = shouldSetupAccount
    ? `/identities?next=${encodeURIComponent(accountHome)}`
    : accountHome;

  return (
    <AuthLayoutShell Logo={AppLogo}>
      <AcceptInvitationContainer
        email={email}
        inviteToken={token}
        invitation={invitation}
        paths={{
          signOutNext,
          nextPath,
        }}
      />
    </AuthLayoutShell>
  );
}

export default withI18n(JoinTeamAccountPage);

function InviteNotFoundOrExpiredPage() {
  return (
    <AuthLayoutShell Logo={AppLogo}>
      <InviteNotFoundOrExpired />
    </AuthLayoutShell>
  );
}

function InviteForAnotherAddress(props: {
  signedInEmail: string;
  signInNext: string;
}) {
  return (
    <div className={'flex flex-col space-y-4'} data-test="invite-for-another-address">
      <Heading level={6}>
        <Trans i18nKey={'teams:inviteForAnotherAddress'} />
      </Heading>

      <p className={'text-muted-foreground text-sm'}>
        <Trans
          i18nKey={'teams:inviteForAnotherAddressDescription'}
          values={{ email: props.signedInEmail }}
        />
      </p>

      <SignOutInvitationButton nextPath={props.signInNext} />

      <Button asChild className={'w-full'} variant={'outline'}>
        <Link href={pathsConfig.app.home}>
          <ArrowLeft className={'mr-2 w-4'} />
          <Trans i18nKey={'teams:backToHome'} />
        </Link>
      </Button>
    </div>
  );
}

function InviteNotFoundOrExpired() {
  return (
    <div className={'flex flex-col space-y-4'}>
      <Heading level={6}>
        <Trans i18nKey={'teams:inviteNotFoundOrExpired'} />
      </Heading>

      <p className={'text-muted-foreground text-sm'}>
        <Trans i18nKey={'teams:inviteNotFoundOrExpiredDescription'} />
      </p>

      <Button asChild className={'w-full'} variant={'outline'}>
        <Link href={pathsConfig.app.home}>
          <ArrowLeft className={'mr-2 w-4'} />
          <Trans i18nKey={'teams:backToHome'} />
        </Link>
      </Button>
    </div>
  );
}
