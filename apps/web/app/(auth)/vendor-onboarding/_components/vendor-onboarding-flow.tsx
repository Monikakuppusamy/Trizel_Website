'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { User } from '@supabase/supabase-js';
import { 
  Building2, 
  ChevronRight, 
  LogIn,
  UserPlus,
  AlertCircle
} from 'lucide-react';

import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { Badge } from '@kit/ui/badge';
import { Separator } from '@kit/ui/separator';

import { VendorOnboardingForm } from './vendor-onboarding-form';

interface VendorOnboardingFlowProps {
  invitation: any;
  user: User | null;
  userAccount: any;
}

export function VendorOnboardingFlow({ 
  invitation, 
  user, 
  userAccount 
}: VendorOnboardingFlowProps) {
  const router = useRouter();
  const [showOnboardingForm, setShowOnboardingForm] = useState(false);

  // Case 1: User is not logged in
  if (!user) {
    return (
      <Card className="max-w-lg mx-auto">
        <CardHeader>
          <CardTitle>Vendor Invitation</CardTitle>
          <CardDescription>
            You&apos;ve been invited by {invitation.shipper_account.name}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <Alert>
            <Building2 className="h-4 w-4" />
            <AlertDescription>
              <strong>{invitation.shipper_account.name}</strong> has invited you to join as a vendor partner.
              To accept this invitation, you need to sign in or create an account.
            </AlertDescription>
          </Alert>

          {invitation.invitation_message && (
            <div className="bg-muted/50 rounded-lg p-4">
              <p className="text-sm font-medium mb-1">Message from {invitation.shipper_account.name}:</p>
              <p className="text-sm text-muted-foreground">{invitation.invitation_message}</p>
            </div>
          )}

          <div className="space-y-4">
            <div>
              <h3 className="font-medium mb-2">Already have an account?</h3>
              <Link 
                href={`/auth/sign-in?redirect=/vendor-onboarding?token=${invitation.invitation_token}`}
              >
                <Button className="w-full">
                  <LogIn className="mr-2 h-4 w-4" />
                  Sign In to Continue
                </Button>
              </Link>
            </div>

            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <Separator />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-background px-2 text-muted-foreground">Or</span>
              </div>
            </div>

            <div>
              <h3 className="font-medium mb-2">New to Trizel?</h3>
              <Link 
                href={`/auth/sign-up?type=lsp&vendor_token=${invitation.invitation_token}&email=${encodeURIComponent(invitation.vendor_email)}&redirect=/vendor-onboarding?token=${invitation.invitation_token}`}
              >
                <Button variant="outline" className="w-full">
                  <UserPlus className="mr-2 h-4 w-4" />
                  Create LSP Account
                </Button>
              </Link>
              <p className="text-xs text-muted-foreground mt-2">
                You&apos;ll need to create an LSP (Logistics Service Provider) account to accept vendor invitations.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Case 2: User is logged in but has a Shipper account
  if (userAccount && userAccount.account_type === 'shipper') {
    return (
      <Card className="max-w-lg mx-auto">
        <CardHeader>
          <CardTitle>Account Type Mismatch</CardTitle>
          <CardDescription>
            Unable to accept vendor invitation
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>
              You&apos;re currently logged in with a <strong>Shipper</strong> account. 
              Only LSP (Logistics Service Provider) accounts can accept vendor invitations.
            </AlertDescription>
          </Alert>

          <div className="bg-muted/50 rounded-lg p-4 space-y-2">
            <p className="text-sm font-medium">Current Account:</p>
            <div className="flex items-center gap-2">
              <Badge variant="secondary">Shipper</Badge>
              <span className="text-sm">{userAccount.name}</span>
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              To accept this vendor invitation from {invitation.shipper_account.name}, you need to:
            </p>
            <ol className="list-decimal list-inside space-y-1 text-sm text-muted-foreground">
              <li>Sign out of your current shipper account</li>
              <li>Create a new LSP account or sign in with an existing LSP account</li>
              <li>Return to this invitation link</li>
            </ol>
          </div>

          <div className="flex gap-3">
            <Button 
              variant="outline" 
              onClick={() => router.push('/home')}
              className="flex-1"
            >
              Go to Dashboard
            </Button>
            <Link href="/auth/sign-out" className="flex-1">
              <Button className="w-full">
                Sign Out
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Case 3: User is logged in with LSP account - show the form
  if (userAccount && userAccount.account_type === 'lsp') {
    return <VendorOnboardingForm invitation={invitation} />;
  }

  // Case 4: User exists but no account (shouldn't happen)
  return (
    <Card className="max-w-lg mx-auto">
      <CardHeader>
        <CardTitle>Account Setup Required</CardTitle>
        <CardDescription>
          Complete your account setup to continue
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            Your account setup is incomplete. Please contact support for assistance.
          </AlertDescription>
        </Alert>
        
        <Link href="/home">
          <Button className="w-full">
            Go to Dashboard
          </Button>
        </Link>
      </CardContent>
    </Card>
  );
}