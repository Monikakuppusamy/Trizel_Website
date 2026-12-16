import { redirect } from 'next/navigation';

import { Alert, AlertDescription } from '@kit/ui/alert';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Building2, Package } from 'lucide-react';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { ClaimBusinessForm } from '../_components/claim-business-form';

interface BusinessJoinPageProps {
  params: Promise<{
    token: string;
  }>;
}

async function getInvitationDetails(token: string) {
  // Use admin client to bypass RLS for public invitation lookup
  const adminClient = getSupabaseServerAdminClient();

  // Check if invitation is valid
  const { data: invitation, error } = await adminClient
    .from('invitations')
    .select(`
      id,
      email,
      expires_at,
      metadata,
      invitation_type,
      account_id,
      accounts!inner (
        id,
        name,
        slug,
        account_type,
        primary_owner_user_id
      )
    `)
    .eq('invite_token', token)
    .eq('invitation_type', 'account_owner')
    .gte('expires_at', new Date().toISOString())
    .single();

  if (error || !invitation) {
    return null;
  }

  // Check if the account has already been claimed (owner is not the temporary admin)
  const tempOwnerId = (invitation.metadata as any)?.temporary_owner_id;
  const currentOwnerId = invitation.accounts.primary_owner_user_id;

  if (tempOwnerId && currentOwnerId !== tempOwnerId) {
    // Account has already been claimed
    return { alreadyClaimed: true, accountSlug: invitation.accounts.slug };
  }

  return {
    id: invitation.id,
    email: invitation.email,
    expiresAt: invitation.expires_at,
    metadata: invitation.metadata as any,
    account: invitation.accounts,
  };
}

async function checkAuthentication() {
  const client = getSupabaseServerClient();
  const { data: { user } } = await client.auth.getUser();
  return { user };
}

async function attemptAutoClaim(token: string, invitation: any, user: any) {
  if (user && invitation && !('alreadyClaimed' in invitation) && user.email === invitation.email) {
    console.log('Attempting auto-claim for user:', user.email);
    const client = getSupabaseServerClient();

    const { data, error } = await client.rpc('claim_business_account_ownership', {
      p_invite_token: token,
    });

    if (error) {
      console.error('Auto-claim error:', error);
    } else if (data) {
      console.log('Auto-claim successful:', data);
      redirect(`/home/${(data as any).account_slug || invitation.account?.slug}`);
    }
  } else {
    console.log('Auto-claim conditions not met:', {
      hasUser: !!user,
      hasInvitation: !!invitation,
      isAlreadyClaimed: invitation && 'alreadyClaimed' in invitation,
      emailMatch: user?.email === invitation?.email,
      userEmail: user?.email,
      invitationEmail: invitation?.email
    });
  }
}

export default async function BusinessJoinPage(props: BusinessJoinPageProps) {
  const params = await props.params;
  const invitation = await getInvitationDetails(params.token);
  const { user } = await checkAuthentication();

  // Try to auto-claim if conditions are met
  await attemptAutoClaim(params.token, invitation, user);

  if (!invitation) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle>Invalid or Expired Invitation</CardTitle>
            <CardDescription>
              This invitation link is no longer valid. Please contact your administrator for a new invitation.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild className="w-full">
              <a href="/">Go to Homepage</a>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Check if invitation has already been claimed
  if ('alreadyClaimed' in invitation && invitation.alreadyClaimed) {
    redirect(`/home/${invitation.accountSlug}`);
  }

  const Icon = invitation.account?.account_type === 'lsp' ? Building2 : Package;
  const accountTypeLabel = invitation.account?.account_type === 'lsp' ? 'LSP' : 'Shipper';

  return (
    <div className="flex min-h-screen items-center justify-center p-4 bg-gradient-to-br from-background to-muted/20">
      <Card className="max-w-2xl w-full">
        <CardHeader className="text-center space-y-4">
          <div className="mx-auto rounded-full bg-primary/10 p-4 w-fit">
            <Icon className="h-12 w-12 text-primary" />
          </div>
          <div>
            <CardTitle className="text-2xl">
              Welcome to Trizel
            </CardTitle>
            <CardDescription className="text-lg mt-2">
              You&apos;ve been invited to manage <strong>{invitation.account?.name}</strong>
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="space-y-6">
          <div className="rounded-lg border bg-muted/30 p-4 space-y-3">
            <div className="flex justify-between items-center">
              <span className="text-sm text-muted-foreground">Account Type</span>
              <span className="font-medium">{accountTypeLabel} Account</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-sm text-muted-foreground">Company Name</span>
              <span className="font-medium">{invitation.account?.name}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-sm text-muted-foreground">Your Email</span>
              <span className="font-medium">{invitation.email}</span>
            </div>
          </div>

          <Alert>
            <AlertDescription>
              By accepting this invitation, you will become the primary owner of this {accountTypeLabel} account
              with full administrative privileges.
            </AlertDescription>
          </Alert>

          {user && user.email !== invitation.email && (
            <Alert variant="destructive">
              <AlertDescription>
                You are currently signed in as <strong>{user.email}</strong>, but this invitation is for <strong>{invitation.email}</strong>.
                Please sign out and sign in with the correct email address.
              </AlertDescription>
            </Alert>
          )}

          <ClaimBusinessForm
            inviteToken={params.token!}
            accountSlug={invitation.account?.slug ?? ''}
            isAuthenticated={!!user}
          />

          <p className="text-center text-sm text-muted-foreground">
            This invitation expires on {new Date(invitation.expiresAt as string).toLocaleDateString()}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}