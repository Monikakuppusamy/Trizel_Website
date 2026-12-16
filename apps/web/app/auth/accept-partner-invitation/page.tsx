import { Suspense } from 'react';
import { redirect } from 'next/navigation';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Heading } from '@kit/ui/heading';
// Removed If import - using plain conditional rendering instead
import { Trans } from '@kit/ui/trans';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { ExclamationTriangleIcon, CheckCircledIcon } from '@radix-ui/react-icons';
import { Spinner } from '@kit/ui/spinner';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';
import pathsConfig from '~/config/paths.config';

import { PartnerInvitationActions } from './_components/partner-invitation-actions';

interface AcceptPartnerInvitationPageProps {
  searchParams: Promise<{
    token?: string;
  }>;
}

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  const title = i18n.t('teams:acceptPartnerInvitation.pageTitle', 'Accept Partner Invitation');

  return {
    title,
  };
};

async function AcceptPartnerInvitationPageContent({ searchParams }: AcceptPartnerInvitationPageProps) {
  const params = await searchParams;
  const token = params?.token;

  if (!token) {
    redirect(pathsConfig.auth.signIn);
  }

  const client = getSupabaseServerClient();
  const adminClient = getSupabaseServerAdminClient();

  // Get current user
  const {
    data: { user },
  } = await client.auth.getUser();

  // Get invitation details using admin client (since user might not have access yet)
  const { data: invitation, error: invitationError } = await adminClient
    .from('partner_invitations')
    .select(`
      id,
      primary_lsp_account_id,
      partner_email,
      partner_name,
      invitation_message,
      status,
      expires_at,
      primary_lsp_account:accounts!partner_invitations_primary_lsp_account_id_fkey (
        id,
        name,
        picture_url
      )
    `)
    .eq('invitation_token', token)
    .single();

  // Check if invitation exists and is valid
  if (invitationError || !invitation) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle className="text-destructive">
              <Trans i18nKey="teams:acceptPartnerInvitation.invalidTitle" defaults="Invalid Invitation" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Alert variant="destructive">
              <ExclamationTriangleIcon className="h-4 w-4" />
              <AlertDescription>
                <Trans 
                  i18nKey="teams:acceptPartnerInvitation.invalidDescription" 
                  defaults="This invitation link is invalid or has expired." 
                />
              </AlertDescription>
            </Alert>
            <div className="mt-4">
              <Button asChild className="w-full">
                <a href={pathsConfig.auth.signIn}>
                  <Trans i18nKey="auth:signIn" defaults="Sign In" />
                </a>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Check if invitation has expired
  if (new Date(invitation.expires_at) < new Date()) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle className="text-destructive">
              <Trans i18nKey="teams:acceptPartnerInvitation.expiredTitle" defaults="Invitation Expired" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Alert variant="destructive">
              <ExclamationTriangleIcon className="h-4 w-4" />
              <AlertDescription>
                <Trans 
                  i18nKey="teams:acceptPartnerInvitation.expiredDescription" 
                  defaults="This invitation has expired. Please contact the sender for a new invitation." 
                />
              </AlertDescription>
            </Alert>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Check if invitation is already accepted
  if (invitation.status === 'accepted') {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>
              <Trans i18nKey="teams:acceptPartnerInvitation.alreadyAcceptedTitle" defaults="Already Accepted" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Alert>
              <CheckCircledIcon className="h-4 w-4" />
              <AlertDescription>
                <Trans 
                  i18nKey="teams:acceptPartnerInvitation.alreadyAcceptedDescription" 
                  defaults="This invitation has already been accepted." 
                />
              </AlertDescription>
            </Alert>
            {!!user && (
              <div className="mt-4">
                <Button asChild className="w-full">
                  <a href={pathsConfig.app.home}>
                    <Trans i18nKey="common:routes.dashboard" defaults="Go to Dashboard" />
                  </a>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // If user is not logged in, redirect to sign up with the invitation token
  // This allows new users to create an account first
  if (!user) {
    const urlParams = new URLSearchParams({
      token: token,
      email: invitation.partner_email,
      next: `/auth/accept-partner-invitation`
    });

    const signUpPath = `${pathsConfig.auth.signUp}?${urlParams.toString()}`;
    redirect(signUpPath);
  }

  // Extract markup percentage from invitation message
  let markupPercentage = 0;
  if (invitation.invitation_message) {
    const markupMatch = invitation.invitation_message.match(/Proposed markup: (\d+)%/);
    if (markupMatch) {
      markupPercentage = parseInt(markupMatch[1]!, 10);
    }
  }

  // Check if user's email matches the invitation (optional - can be removed for flexibility)
  if (user.email !== invitation.partner_email) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle className="text-destructive">
              <Trans i18nKey="teams:acceptPartnerInvitation.wrongEmailTitle" defaults="Wrong Email Address" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Alert variant="destructive">
              <ExclamationTriangleIcon className="h-4 w-4" />
              <AlertDescription>
                <Trans 
                  i18nKey="teams:acceptPartnerInvitation.wrongEmailDescription" 
                  defaults="Please sign in with the email address that received this invitation: {{email}}"
                  values={{ email: invitation.partner_email }} 
                />
              </AlertDescription>
            </Alert>
            <div className="mt-4">
              <form action="/api/auth/signout" method="POST">
                <Button type="submit" variant="outline" className="w-full">
                  <Trans i18nKey="auth:signOut" defaults="Sign Out" />
                </Button>
              </form>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Show invitation details and accept/decline buttons
  return (
    <div className="flex flex-col items-center justify-center min-h-screen p-4">
      <Card className="w-full max-w-2xl">
        <CardHeader className="text-center">
          {!!invitation.primary_lsp_account?.picture_url && (
            <div className="flex justify-center mb-4">
              <img 
                src={invitation.primary_lsp_account.picture_url} 
                alt={invitation.primary_lsp_account.name}
                className="w-20 h-20 rounded-full object-cover"
              />
            </div>
          )}
          <CardTitle>
            <Trans 
              i18nKey="teams:acceptPartnerInvitation.title" 
              defaults="Partner Invitation"
            />
          </CardTitle>
          <CardDescription>
            <Trans 
              i18nKey="teams:acceptPartnerInvitation.description" 
              defaults="{{company}} has invited you to join as a partner"
              values={{ company: invitation.primary_lsp_account.name }}
            />
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {!!invitation.invitation_message && (
            <div className="bg-muted p-4 rounded-lg">
              <p className="text-sm font-medium mb-2">
                <Trans i18nKey="teams:acceptPartnerInvitation.messageLabel" defaults="Message from {{company}}" values={{ company: invitation.primary_lsp_account.name }} />
              </p>
              <p className="text-sm text-muted-foreground">{invitation.invitation_message}</p>
            </div>
          )}

          <div className="space-y-3">
            {markupPercentage > 0 && (
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">
                  <Trans i18nKey="teams:acceptPartnerInvitation.markupLabel" defaults="Default Markup" />
                </span>
                <span className="text-sm font-medium">
                  {markupPercentage}%
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-sm text-muted-foreground">
                <Trans i18nKey="teams:acceptPartnerInvitation.yourCompanyLabel" defaults="Your Company" />
              </span>
              <span className="text-sm font-medium">
                {invitation.partner_name}
              </span>
            </div>
          </div>

          <Alert>
            <AlertDescription>
              {markupPercentage > 0 ? (
                <Trans 
                  i18nKey="teams:acceptPartnerInvitation.acceptInfo" 
                  defaults="By accepting this invitation, you'll be able to provide logistics services through {{company}}'s platform with a {{markup}}% markup on your rates."
                  values={{ 
                    company: invitation.primary_lsp_account.name,
                    markup: markupPercentage
                  }}
                />
              ) : (
                <Trans 
                  i18nKey="teams:acceptPartnerInvitation.acceptInfoNoMarkup" 
                  defaults="By accepting this invitation, you'll be able to provide logistics services through {{company}}'s platform."
                  values={{ company: invitation.primary_lsp_account.name }}
                />
              )}
            </AlertDescription>
          </Alert>

          <PartnerInvitationActions 
            token={token} 
            markupPercentage={markupPercentage} 
          />
        </CardContent>
      </Card>
    </div>
  );
}

function AcceptPartnerInvitationPage(props: AcceptPartnerInvitationPageProps) {
  return (
    <Suspense 
      fallback={
        <div className="flex flex-col items-center justify-center min-h-screen">
          <Card className="w-full max-w-md">
            <CardContent className="p-6">
              <div className="flex flex-col items-center justify-center space-y-4">
                <Spinner className="h-8 w-8" />
                <p className="text-sm text-muted-foreground">
                  <Trans i18nKey="common:loading" defaults="Loading..." />
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      }
    >
      <AcceptPartnerInvitationPageContent {...props} />
    </Suspense>
  );
}

export default withI18n(AcceptPartnerInvitationPage);