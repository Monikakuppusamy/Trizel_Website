'use client';

import { useEffect, useState, useTransition } from 'react';

import { useRouter, useSearchParams } from 'next/navigation';

import { useSupabase } from '@kit/supabase/hooks/use-supabase';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Button } from '@kit/ui/button';
import { Heading } from '@kit/ui/heading';
import { Spinner } from '@kit/ui/spinner';

/**
 * Client-side invite acceptance page.
 *
 * Corporate email scanners pre-fetch links and consume single-use auth tokens
 * before the user clicks. Verifying the token in a client-side useEffect
 * defeats this because pre-fetchers do not execute JavaScript.
 *
 * Mirrors the PR #203 reset-password-accept pattern.
 *
 * URL format from /join/accept:
 *   /auth/invite-accept?token_hash=xxx&type=invite&invite_token=yyy&is_new_user=true
 *   /auth/invite-accept?token_hash=xxx&type=magiclink&invite_token=yyy
 *
 * After verification, redirects to /join?invite_token=yyy[&is_new_user=true].
 */
export default function InviteAcceptPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const supabase = useSupabase();

  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type');
  const inviteToken = searchParams.get('invite_token');
  const isNewUser = searchParams.get('is_new_user');

  const [errorMessage, setErrorMessage] = useState('');
  const [, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;

    async function verifyToken() {
      if (!tokenHash || !inviteToken) {
        startTransition(() =>
          setErrorMessage('Invalid invitation link. Missing required token.'),
        );
        return;
      }

      if (type !== 'invite' && type !== 'magiclink') {
        startTransition(() =>
          setErrorMessage('Invalid invitation link. Unsupported token type.'),
        );
        return;
      }

      try {
        const { error } = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type,
        });

        if (cancelled) return;

        if (error) {
          console.error('Invite verification error:', error);

          startTransition(() =>
            setErrorMessage(
              error.message.includes('expired') ||
                error.code === 'otp_expired'
                ? 'This invitation link has expired. Please request a new one.'
                : error.message || 'Invitation verification failed. Please try again.',
            ),
          );
          return;
        }

        const joinUrl = new URLSearchParams();
        joinUrl.set('invite_token', inviteToken);

        if (isNewUser === 'true') {
          joinUrl.set('is_new_user', 'true');
        }

        router.replace(`/join?${joinUrl.toString()}`);
      } catch (err) {
        if (cancelled) return;

        console.error('Unexpected invite verification error:', err);
        startTransition(() =>
          setErrorMessage(
            err instanceof Error
              ? err.message
              : 'An unexpected error occurred',
          ),
        );
      }
    }

    void verifyToken();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (errorMessage) {
    return (
      <div className="flex flex-col items-center space-y-4 py-8">
        <Alert variant="destructive" className="max-w-md">
          <AlertTitle>Invitation Failed</AlertTitle>
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>

        <Button variant="outline" onClick={() => router.push('/auth/sign-in')}>
          Go to Sign In
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center space-y-4 py-8">
      <Spinner className="h-8 w-8" />
      <Heading level={6}>Accepting your invitation...</Heading>
      <p className="text-muted-foreground text-sm">
        Please wait while we verify your invitation.
      </p>
    </div>
  );
}
