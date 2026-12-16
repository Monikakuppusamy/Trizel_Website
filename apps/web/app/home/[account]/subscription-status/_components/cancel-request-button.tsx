'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';

import { Button } from '@kit/ui/button';
import { toast } from '@kit/ui/sonner';
import { Trans } from '@kit/ui/trans';
import { 
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@kit/ui/alert-dialog';
import { X } from 'lucide-react';

import { cancelSubscriptionRequestAction } from '../_lib/server/subscription-request-actions';

export function CancelRequestButton({ requestId }: { requestId: string }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const handleCancel = () => {
    startTransition(async () => {
      try {
        await cancelSubscriptionRequestAction(requestId);
        
        toast.success(
          <Trans i18nKey="teams:subscription.status.cancelSuccess" />
        );
        
        router.refresh();
      } catch (error) {
        console.error('Error cancelling request:', error);
        toast.error(
          <Trans i18nKey="teams:subscription.status.cancelError" />
        );
      }
    });
  };

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button 
          variant="ghost" 
          size="sm"
          disabled={isPending}
        >
          <X className="h-4 w-4" />
          <Trans i18nKey="teams:subscription.status.cancel" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            <Trans i18nKey="teams:subscription.status.cancelDialog.title" />
          </AlertDialogTitle>
          <AlertDialogDescription>
            <Trans i18nKey="teams:subscription.status.cancelDialog.description" />
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>
            <Trans i18nKey="common:cancel" />
          </AlertDialogCancel>
          <AlertDialogAction onClick={handleCancel}>
            <Trans i18nKey="teams:subscription.status.cancelDialog.confirm" />
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}