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

import { deleteAccountTaxRateAction } from '../_lib/tax-rate-actions';

interface DeleteTaxRateButtonProps {
  id: string;
  taxTypeName: string;
}

export function DeleteTaxRateButton({
  id,
  taxTypeName,
}: DeleteTaxRateButtonProps) {
  const [isPending, startTransition] = useTransition();

  const handleDelete = () => {
    startTransition(async () => {
      try {
        const result = await deleteAccountTaxRateAction({ id });

        if (result.success) {
          toast.success('Tax rate deleted successfully');
        }
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to delete tax rate'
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
          <AlertDialogTitle>Delete Tax Rate</AlertDialogTitle>
          <AlertDialogDescription>
            Are you sure you want to delete the tax rate for{' '}
            <span className="font-medium">{taxTypeName}</span>? This action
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
