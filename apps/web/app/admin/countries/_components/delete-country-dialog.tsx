'use client';

import { useTransition } from 'react';

import { AlertTriangle } from 'lucide-react';

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@kit/ui/alert-dialog';
import { Button } from '@kit/ui/button';
import { toast } from '@kit/ui/sonner';

import { deleteCountryAction } from '../_lib/server/country-actions';
import type { Country } from '../_lib/server/country-actions';

interface DeleteCountryDialogProps {
  country: Country;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function DeleteCountryDialog({
  country,
  open,
  onOpenChange,
}: DeleteCountryDialogProps) {
  const [isPending, startTransition] = useTransition();

  const handleDelete = () => {
    startTransition(async () => {
      const result = await deleteCountryAction({ id: country.id });

      if (result.success) {
        toast.success('Country deleted successfully');
        onOpenChange(false);
      } else {
        toast.error(result.error || 'Failed to delete country');
      }
    });
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-destructive" />
            Delete Country
          </AlertDialogTitle>
          <AlertDialogDescription>
            Are you sure you want to delete{' '}
            <span className="font-semibold">
              {country.country_name} ({country.country_code})
            </span>
            ? This action cannot be undone.
            <br />
            <br />
            <span className="text-destructive">
              Note: Countries with associated locations cannot be deleted.
              Remove or reassign locations first.
            </span>
          </AlertDialogDescription>
        </AlertDialogHeader>

        <AlertDialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isPending}
            data-test="delete-country-cancel-button"
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={handleDelete}
            disabled={isPending}
            data-test="delete-country-confirm-button"
          >
            {isPending ? 'Deleting...' : 'Delete Country'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
