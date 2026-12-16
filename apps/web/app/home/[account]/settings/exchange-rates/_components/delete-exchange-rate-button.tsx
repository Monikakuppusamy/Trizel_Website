'use client';

import { useTransition } from 'react';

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
import { Button } from '@kit/ui/button';
import { toast } from '@kit/ui/sonner';

import { deleteAccountExchangeRateAction } from '../_lib/server/exchange-rate-actions';

interface DeleteExchangeRateButtonProps {
  id: string;
  currencyPair: string;
}

export function DeleteExchangeRateButton({
  id,
  currencyPair,
}: DeleteExchangeRateButtonProps) {
  const [isPending, startTransition] = useTransition();

  const handleDelete = () => {
    startTransition(async () => {
      try {
        const result = await deleteAccountExchangeRateAction({ id });

        if (result.success) {
          toast.success('Exchange rate deleted successfully');
        }
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to delete exchange rate'
        );
      }
    });
  };

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="sm" disabled={isPending}>
          {isPending ? '...' : 'Delete'}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete Exchange Rate</AlertDialogTitle>
          <AlertDialogDescription>
            Are you sure you want to delete the exchange rate for{' '}
            <span className="font-medium">{currencyPair}</span>? This action
            cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={handleDelete} disabled={isPending}>
            {isPending ? 'Deleting...' : 'Delete'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
