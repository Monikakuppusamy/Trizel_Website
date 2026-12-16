'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { toast } from '@kit/ui/sonner';

import {
  claimBusinessAccountAction,
  generateAuthLinkAction,
} from '../_lib/server/server-actions';

interface ClaimBusinessFormProps {
  inviteToken: string;
  accountSlug: string;
  isAuthenticated: boolean;
}

export function ClaimBusinessForm({
  inviteToken,
  accountSlug,
  isAuthenticated,
}: ClaimBusinessFormProps) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const handleSubmit = () => {
    startTransition(async () => {
      if (!isAuthenticated) {
        try {
          // The server decides how to sign in from the token alone: a new
          // address gets a link through verify-email, an existing user the
          // normal sign-in page.
          const result = await generateAuthLinkAction({
            inviteToken,
          });

          if ('error' in result) {
            toast.error(result.error);
            return;
          }

          router.push(result.redirectUrl);
        } catch (error) {
          console.error('Auth redirect error:', error);
          toast.error('An unexpected error occurred. Please try again.');
        }
        return;
      }

      try {
        const result = await claimBusinessAccountAction({
          inviteToken,
        });

        if ('error' in result) {
          toast.error(result.error);
          return;
        }

        toast.success('Account claimed successfully!');
        const redirectSlug = result.accountSlug || accountSlug;
        router.push(`/home/${redirectSlug}`);
      } catch (error) {
        console.error('Form submission error:', error);
        toast.error('An unexpected error occurred. Please try again.');
      }
    });
  };

  return (
    <Button
      onClick={handleSubmit}
      disabled={isPending}
      size="lg"
      className="w-full"
    >
      {isPending ? 'Processing...' : 'Accept Invitation & Continue'}
      {!isPending && <ArrowRight className="ml-2 h-4 w-4" />}
    </Button>
  );
}
