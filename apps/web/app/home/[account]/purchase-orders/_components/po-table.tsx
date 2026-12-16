'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRouter } from 'next/navigation';

import { Button } from '@kit/ui/button';
import { Checkbox } from '@kit/ui/checkbox';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';

import type { LspDirectoryEntry } from '../_lib/lsp-assign-rows';
import type { PurchaseOrderListItem } from '../_lib/po-schemas';
import type { AssignableVendorsMap } from '../_lib/server/po-assignable-vendors';
import { PoStatusBadge, PoTypeBadge } from './po-status-badge';
import { PoVendorsCell } from './po-vendors-cell';

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '--';
  return new Date(dateStr).toLocaleDateString('en-AU', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

interface PoTableProps {
  purchaseOrders: PurchaseOrderListItem[];
  accountSlug: string;
  accountId?: string;
  canAssign?: boolean;
  assignable?: AssignableVendorsMap;
  lspDirectory?: LspDirectoryEntry[];
  isSelected?: (id: string) => boolean;
  onToggleSelect?: (id: string) => void;
  onToggleAll?: (ids: string[]) => void;
  /** 1-based page currently rendered. */
  page: number;
  pageSize: number;
  /** Rows matching the active filters across all pages, not just this one. */
  totalCount: number;
  onPageChange: (page: number) => void;
}

export function PoTable({
  purchaseOrders,
  accountSlug,
  accountId,
  canAssign,
  assignable,
  lspDirectory = [],
  isSelected,
  onToggleSelect,
  onToggleAll,
  page,
  pageSize,
  totalCount,
  onPageChange,
}: PoTableProps) {
  const router = useRouter();
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  // A PO is bulk-selectable when it has no active assignment and the shipper has
  // at least one LSP to assign to (matched lanes are no longer required).
  const isRowAssignable = (id: string) => {
    const info = assignable?.[id];
    return Boolean(
      canAssign &&
        info &&
        !info.assignment_status &&
        (info.options.length > 0 || lspDirectory.length > 0),
    );
  };

  const assignableIds = purchaseOrders.filter((po) => isRowAssignable(po.id)).map((po) => po.id);
  const allSelected =
    assignableIds.length > 0 && assignableIds.every((id) => isSelected?.(id));

  const head = 'text-muted-foreground text-[11px] uppercase tracking-wide';

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-md border" data-test="po-table">
      <Table>
        <TableHeader>
          <TableRow>
            {canAssign && (
              <TableHead className="w-10">
                <Checkbox
                  checked={allSelected}
                  onCheckedChange={() => onToggleAll?.(assignableIds)}
                  aria-label="Select all assignable purchase orders on this page"
                  data-test="po-select-all"
                />
              </TableHead>
            )}
            <TableHead className={head}>PO #</TableHead>
            <TableHead className={head}>Store</TableHead>
            <TableHead className={head}>Country</TableHead>
            <TableHead className={head}>PO Type</TableHead>
            <TableHead className={head}>Status</TableHead>
            {canAssign && <TableHead className={head}>Vendors / Best lane</TableHead>}
            <TableHead className={head}>Line Items</TableHead>
            <TableHead className={head}>Upload Date</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {purchaseOrders.map((po) => (
            <TableRow
              key={po.id}
              data-test="po-table-row"
              data-selected={isSelected?.(po.id) ? 'true' : undefined}
              className="cursor-pointer hover:bg-muted/50 data-[selected=true]:bg-muted/40"
              onClick={() => router.push(`/home/${accountSlug}/purchase-orders/${po.id}`)}
            >
              {canAssign && (
                <TableCell onClick={(e) => e.stopPropagation()}>
                  <Checkbox
                    checked={isSelected?.(po.id) ?? false}
                    onCheckedChange={() => onToggleSelect?.(po.id)}
                    disabled={!isRowAssignable(po.id)}
                    aria-label={`Select ${po.po_number}`}
                    data-test="po-row-checkbox"
                  />
                </TableCell>
              )}
              <TableCell className="font-medium">{po.po_number}</TableCell>
              <TableCell>{po.store_name ?? '--'}</TableCell>
              <TableCell>{po.country ?? '--'}</TableCell>
              <TableCell>
                <PoTypeBadge poType={po.po_type} />
              </TableCell>
              <TableCell>
                <PoStatusBadge status={po.status} />
              </TableCell>
              {canAssign && (
                <TableCell onClick={(e) => e.stopPropagation()}>
                  {accountId ? (
                    <PoVendorsCell
                      accountId={accountId}
                      poId={po.id}
                      poNumber={po.po_number}
                      info={assignable?.[po.id]}
                      lspDirectory={lspDirectory}
                    />
                  ) : null}
                </TableCell>
              )}
              <TableCell>{po.line_item_count}</TableCell>
              <TableCell>{formatDate(po.created_at)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between" data-test="po-pagination">
          <p className="text-muted-foreground text-sm">
            Showing {Math.min((page - 1) * pageSize + 1, totalCount)}–
            {Math.min(page * pageSize, totalCount)} of {totalCount}
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onPageChange(page - 1)}
              disabled={page <= 1}
              aria-label="Previous page"
              data-test="pagination-prev"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="text-sm">
              Page {page} of {totalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onPageChange(page + 1)}
              disabled={page >= totalPages}
              aria-label="Next page"
              data-test="pagination-next"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
