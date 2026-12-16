'use client';

import { useState, useTransition } from 'react';

import { MoreHorizontal, Trash2 } from 'lucide-react';

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@kit/ui/alert-dialog';
import { Button } from '@kit/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@kit/ui/dropdown-menu';
import { toast } from '@kit/ui/sonner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';

import type { Currency } from '../_lib/server/currency-actions';
import { deleteCurrencyAction } from '../_lib/server/currency-actions';

interface CurrenciesTableProps {
  currencies: Currency[];
}

export function CurrenciesTable({ currencies }: CurrenciesTableProps) {
  const [deleting, setDeleting] = useState<Currency | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleDelete = () => {
    if (!deleting) return;

    startTransition(async () => {
      const result = await deleteCurrencyAction({ id: deleting.id });

      if (result.success) {
        toast.success(`${deleting.currency_code} deleted`);
        setDeleting(null);
      } else {
        toast.error(result.error || 'Failed to delete currency');
      }
    });
  };

  return (
    <>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[120px]">Code</TableHead>
              <TableHead>Description</TableHead>
              <TableHead className="w-[180px]">Last Modified</TableHead>
              <TableHead className="w-[70px]" />
            </TableRow>
          </TableHeader>

          <TableBody>
            {currencies.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="h-24 text-center">
                  No currencies found.
                </TableCell>
              </TableRow>
            ) : (
              currencies.map((currency) => (
                <TableRow key={currency.id} data-test={`currency-row-${currency.currency_code}`}>
                  <TableCell className="font-mono font-medium">
                    {currency.currency_code}
                  </TableCell>
                  <TableCell>{currency.description ?? '-'}</TableCell>
                  <TableCell className="text-muted-foreground text-sm">
                    {new Date(currency.last_modified).toLocaleDateString()}
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="sm">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onClick={() => setDeleting(currency)}
                          className="text-destructive"
                          data-test={`delete-currency-${currency.currency_code}`}
                        >
                          <Trash2 className="mr-2 h-4 w-4" />
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <AlertDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Currency</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete{' '}
              <span className="font-semibold">
                {deleting?.description} ({deleting?.currency_code})
              </span>
              ? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <AlertDialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleting(null)}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={isPending}
              data-test="confirm-delete-currency"
            >
              {isPending ? 'Deleting...' : 'Delete'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
