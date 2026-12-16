import { useState, useTransition } from 'react';

import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@kit/ui/alert-dialog';
import { Button } from '@kit/ui/button';
import { If } from '@kit/ui/if';
import { Trans } from '@kit/ui/trans';

import { resendInvitationAction } from '../../server/actions/team-invitations-server-actions';

export function ResendInvitationDialog({
  isOpen,
  setIsOpen,
  invitationId,
  email,
}: {
  isOpen: boolean;
  setIsOpen: (isOpen: boolean) => void;
  invitationId: number;
  email: string;
}) {
  return (
    <AlertDialog open={isOpen} onOpenChange={setIsOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            <Trans i18nKey="teams:resendInvitation" />
          </AlertDialogTitle>

          <AlertDialogDescription>
            <Trans
              i18nKey="teams:resendInvitationDialogDescription"
              values={{ email }}
            />
          </AlertDialogDescription>
        </AlertDialogHeader>

        <ResendInvitationForm
          setIsOpen={setIsOpen}
          invitationId={invitationId}
        />
      </AlertDialogContent>
    </AlertDialog>
  );
}

function ResendInvitationForm({
  invitationId,
  setIsOpen,
}: {
  invitationId: number;
  setIsOpen: (isOpen: boolean) => void;
}) {
  const [isSubmitting, startTransition] = useTransition();
  const [error, setError] = useState<boolean>();
  const [success, setSuccess] = useState<boolean>();

  const onResendInvitation = () => {
    startTransition(async () => {
      try {
        await resendInvitationAction({ invitationId });

        setSuccess(true);

        // Close after a short delay to show success message
        setTimeout(() => {
          setIsOpen(false);
        }, 1500);
      } catch {
        setError(true);
      }
    });
  };

  return (
    <form action={onResendInvitation}>
      <div className={'flex flex-col space-y-6'}>
        <p className={'text-muted-foreground text-sm'}>
          <Trans i18nKey={'common:modalConfirmationQuestion'} />
        </p>

        <If condition={error}>
          <ResendInvitationErrorAlert />
        </If>

        <If condition={success}>
          <ResendInvitationSuccessAlert />
        </If>

        <AlertDialogFooter>
          <AlertDialogCancel>
            <Trans i18nKey={'common:cancel'} />
          </AlertDialogCancel>

          <Button
            data-test={'confirm-resend-invitation'}
            disabled={isSubmitting || success}
          >
            {isSubmitting ? (
              <Trans i18nKey={'teams:resendingInvitation'} />
            ) : (
              <Trans i18nKey={'teams:resendInvitation'} />
            )}
          </Button>
        </AlertDialogFooter>
      </div>
    </form>
  );
}

function ResendInvitationErrorAlert() {
  return (
    <Alert variant={'destructive'}>
      <AlertTitle>
        <Trans i18nKey={'teams:resendInvitationErrorTitle'} />
      </AlertTitle>

      <AlertDescription>
        <Trans i18nKey={'teams:resendInvitationErrorDescription'} />
      </AlertDescription>
    </Alert>
  );
}

function ResendInvitationSuccessAlert() {
  return (
    <Alert variant={'default'} className="border-green-500 bg-green-50 dark:bg-green-950">
      <AlertTitle className="text-green-700 dark:text-green-300">
        <Trans i18nKey={'teams:resendInvitationSuccessTitle'} />
      </AlertTitle>

      <AlertDescription className="text-green-600 dark:text-green-400">
        <Trans i18nKey={'teams:resendInvitationSuccessDescription'} />
      </AlertDescription>
    </Alert>
  );
}
