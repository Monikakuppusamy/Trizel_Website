'use client';

import { useEffect, useState, useTransition } from 'react';

import { useRouter, useSearchParams } from 'next/navigation';

import { useSupabase } from '@kit/supabase/hooks/use-supabase';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Button } from '@kit/ui/button';
import { Heading } from '@kit/ui/heading';
import { Spinner } from '@kit/ui/spinner';

/**
 * Client-side email verification page.
 *
 * Email clients pre-fetch links for security scanning, which consumes
 * single-use tokens in server-side routes. This client-side page prevents
 * that because pre-fetchers don't execute JavaScript.
 *
 * URL format from email template:
 *   /auth/verify-email?token_hash=xxx&type=signup&next=/claim-business/xxx
 *
 * The `next` param may be a full callback URL like:
 *   /auth/callback?next=/claim-business/xxx
 * In that case, we extract the nested `next` as our final destination.
 */
export default function VerifyEmailPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const supabase = useSupabase();

  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type') ?? 'signup';
  const rawNext = searchParams.get('next');

  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;

    async function verifyToken() {
      if (!tokenHash) {
        startTransition(() =>
          setErrorMessage('Invalid verification link. No token provided.'),
        );
        return;
      }

      try {
        const { error } = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: type as
            | 'signup'
            | 'email'
            | 'invite'
            | 'magiclink'
            | 'recovery'
            | 'email_change',
        });

        if (cancelled) return;

        if (error) {
          console.error('Email verification error:', error);

          startTransition(() =>
            setErrorMessage(
              error.message.includes('expired') ||
                error.code === 'otp_expired'
                ? 'This verification link has expired. Please request a new one.'
                : error.message || 'Verification failed. Please try again.',
            ),
          );
          return;
        }

        // Verification successful — figure out where to redirect
        const finalDestination = extractFinalDestination(rawNext);

        // Email change: show success message instead of redirecting
        // (Supabase may require both old+new email confirmation)
        if (type === 'email_change') {
          startTransition(() =>
            setSuccessMessage(
              'Your email address has been updated successfully. You can close this page.',
            ),
          );
          return;
        }

        // New users (invite type) need to set a password first
        if (type === 'invite') {
          const setPasswordUrl = `/update-password?callback=${encodeURIComponent(finalDestination)}`;
          router.replace(setPasswordUrl);
        } else {
          router.replace(finalDestination);
        }
      } catch (err) {
        if (cancelled) return;

        console.error('Unexpected verification error:', err);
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

  if (successMessage) {
    return (
      <div className="flex flex-col items-center space-y-4 py-8">
        <Alert className="max-w-md">
          <AlertTitle>Success</AlertTitle>
          <AlertDescription>{successMessage}</AlertDescription>
        </Alert>

        <Button variant="outline" onClick={() => router.push('/home')}>
          Go to Dashboard
        </Button>
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div className="flex flex-col items-center space-y-4 py-8">
        <Alert variant="destructive" className="max-w-md">
          <AlertTitle>Verification Failed</AlertTitle>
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
      <Heading level={6}>Verifying your email...</Heading>
      <p className="text-muted-foreground text-sm">
        Please wait while we confirm your email address.
      </p>
    </div>
  );
}

/**
 * Extract the final redirect destination from the `next` parameter.
 *
 * The `next` param from {{ .RedirectTo }} may be:
 *   - A simple path: `/claim-business/xxx`
 *   - A callback URL: `https://dev.trizel.ai/auth/callback?next=/claim-business/xxx`
 *   - URL-encoded version of the above
 *
 * We extract the innermost `next` path as the final destination.
 */
function extractFinalDestination(rawNext: string | null): string {
  const fallback = '/home';

  if (!rawNext) return fallback;

  try {
    // Decode if URL-encoded
    const decoded = decodeURIComponent(rawNext);

    // If it's a full URL (from RedirectTo), parse it and look for nested `next`
    if (decoded.startsWith('http')) {
      const url = new URL(decoded);
      const nestedNext = url.searchParams.get('next');

      if (nestedNext) {
        // Double-decode in case of double encoding
        return decodeURIComponent(nestedNext);
      }

      // No nested next — use the pathname
      return url.pathname;
    }

    // If it starts with `/auth/callback`, parse as relative URL
    if (decoded.includes('/auth/callback')) {
      const url = new URL(decoded, 'http://localhost');
      const nestedNext = url.searchParams.get('next');

      if (nestedNext) {
        return decodeURIComponent(nestedNext);
      }
    }

    // Simple path — use directly
    if (decoded.startsWith('/')) {
      return decoded;
    }
  } catch {
    // If parsing fails, fall back
  }

  return fallback;
}
