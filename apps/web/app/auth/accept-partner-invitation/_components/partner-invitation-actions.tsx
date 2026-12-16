'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@kit/ui/button';
import { Trans } from '@kit/ui/trans';
import { Spinner } from '@kit/ui/spinner';
import { toast } from '@kit/ui/sonner';
import { fetchWithCsrf } from '~/lib/csrf';

interface PartnerInvitationActionsProps {
  token: string;
  markupPercentage: number;
}

export function PartnerInvitationActions({ token, markupPercentage }: PartnerInvitationActionsProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [actionType, setActionType] = useState<'accept' | 'decline' | null>(null);

  const handleAction = async (action: 'accept' | 'decline') => {
    setActionType(action);
    
    startTransition(async () => {
      try {
        const endpoint = `/api/auth/partner-invitations/${action}`;
        const response = await fetchWithCsrf(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            token,
            ...(action === 'accept' && { markup: markupPercentage }),
          }),
        });

        if (!response.ok) {
          const error = await response.text();
          throw new Error(error || `Failed to ${action} invitation`);
        }

        const data = await response.json();
        
        if (action === 'accept') {
          toast.success('Partner invitation accepted successfully!');
          // Redirect to the partner's dashboard or home
          router.push(data.redirectUrl || '/home');
        } else {
          toast.success('Partner invitation declined');
          router.push('/home');
        }
      } catch (error) {
        console.error(`Error ${action}ing invitation:`, error);
        toast.error(
          error instanceof Error 
            ? error.message 
            : `Failed to ${action} invitation. Please try again.`
        );
        setActionType(null);
      }
    });
  };

  return (
    <div className="flex gap-3">
      <Button
        type="button"
        variant="outline"
        className="flex-1"
        onClick={() => handleAction('decline')}
        disabled={isPending}
      >
        {isPending && actionType === 'decline' ? (
          <>
            <Spinner className="mr-2 h-4 w-4" />
            <Trans i18nKey="common:declining" defaults="Declining..." />
          </>
        ) : (
          <Trans i18nKey="common:declineInvitation" defaults="Decline" />
        )}
      </Button>
      
      <Button
        type="button"
        className="flex-1"
        onClick={() => handleAction('accept')}
        disabled={isPending}
      >
        {isPending && actionType === 'accept' ? (
          <>
            <Spinner className="mr-2 h-4 w-4" />
            <Trans i18nKey="common:accepting" defaults="Accepting..." />
          </>
        ) : (
          <Trans i18nKey="common:acceptInvitation" defaults="Accept Invitation" />
        )}
      </Button>
    </div>
  );
}