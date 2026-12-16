'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';

import { Button } from '@kit/ui/button';

interface InvoiceListPaginationProps {
  page: number;
  pageSize: number;
  totalCount: number;
  disabled?: boolean;
  onPageChange: (page: number) => void;
}

/**
 * TRZ-522 · pages through the shipper's "All Invoices" list, and (TRZ-523) the LSP's invoice list. The caller passes
 * the total: counted in the database for the shipper, the full merged list for the LSP.
 */
export function InvoiceListPagination({
  page,
  pageSize,
  totalCount,
  disabled = false,
  onPageChange,
}: InvoiceListPaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  if (totalPages <= 1) {
    return null;
  }

  const first = Math.min((page - 1) * pageSize + 1, totalCount);
  const last = Math.min(page * pageSize, totalCount);

  return (
    <div
      className="flex items-center justify-between"
      data-test="invoice-list-pagination"
    >
      <p className="text-muted-foreground text-sm">
        Showing {first.toLocaleString()}–{last.toLocaleString()} of{' '}
        {totalCount.toLocaleString()}
      </p>

      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onPageChange(page - 1)}
          disabled={disabled || page <= 1}
          aria-label="Previous page"
          data-test="invoice-list-pagination-prev"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>

        <span className="text-sm" data-test="invoice-list-pagination-page">
          Page {page} of {totalPages}
        </span>

        <Button
          variant="outline"
          size="sm"
          onClick={() => onPageChange(page + 1)}
          disabled={disabled || page >= totalPages}
          aria-label="Next page"
          data-test="invoice-list-pagination-next"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
