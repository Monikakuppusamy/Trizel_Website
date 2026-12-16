'use client';

import { useEffect, useState } from 'react';

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { Badge } from '@kit/ui/badge';
import { cn } from '@kit/ui/cn';
import { Button } from '@kit/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@kit/ui/tooltip';
import { ChevronLeft, ChevronRight, ArrowUp, ArrowDown, ArrowUpDown, Clock } from 'lucide-react';
import type { ShipmentListItem } from '../_lib/server/shipment-queries';
import { getLinkableCounterpartiesAction } from '../_lib/server/shipment-link-actions';
import {
  computeAtRiskTier,
  computeBufferDays,
  formatLastUpdated,
  type AtRiskTier,
} from '../_lib/shipment-utils';
import { PoLinkStatusPill } from './po-link-status-pill';

const AT_RISK_CLASSES: Record<AtRiskTier, string> = {
  delayed: 'bg-red-100 text-red-800 hover:bg-red-200',
  at_risk: 'bg-amber-100 text-amber-800 hover:bg-amber-200',
  on_time: 'bg-green-100 text-green-800 hover:bg-green-200',
};

const AT_RISK_LABELS: Record<AtRiskTier, string> = {
  delayed: 'Delayed',
  at_risk: 'At Risk',
  on_time: 'On Time',
};

const STATUS_VARIANTS: Record<string, 'default' | 'destructive' | 'secondary' | 'outline'> = {
  created: 'default',
  booked: 'default',
  in_transit: 'secondary',
  arrived: 'secondary',
  customs: 'secondary',
  last_mile: 'secondary',
  delivered: 'outline',
  completed: 'outline',
  cancelled: 'destructive',
};

function formatStatus(status: string): string {
  return status.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '--';
  return new Date(dateStr).toLocaleDateString('en-AU', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

interface ShipmentTableProps {
  shipments: ShipmentListItem[];
  totalCount: number;
  page: number;
  pageSize: number;
  accountId: string;
  accountSlug: string;
  onRowClick: (id: string) => void;
  onPageChange: (page: number) => void;
  sortBy?: 'eta' | 'etd' | 'at_risk' | null;
  sortDirection?: 'asc' | 'desc' | null;
  onSortChange?: (column: 'eta' | 'etd' | 'at_risk') => void;
}

export function ShipmentTable({
  shipments,
  totalCount,
  page,
  pageSize,
  accountId,
  onRowClick,
  onPageChange,
  sortBy,
  sortDirection,
  onSortChange,
}: ShipmentTableProps) {
  const totalPages = Math.ceil(totalCount / pageSize);

  function renderSortableHeader(column: 'eta' | 'etd' | 'at_risk', label: string) {
    const isActive = sortBy === column;
    const ariaSort = isActive
      ? sortDirection === 'asc'
        ? 'ascending'
        : 'descending'
      : 'none';
    const Icon = isActive ? (sortDirection === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;

    return (
      <TableHead
        className="text-muted-foreground text-[11px] uppercase tracking-wide"
        aria-sort={ariaSort as React.AriaAttributes['aria-sort']}
      >
        <button
          type="button"
          onClick={() => onSortChange?.(column)}
          className="hover:text-foreground inline-flex items-center gap-1"
          data-test={`shipment-sort-${column}`}
        >
          {label}
          <Icon className={cn('h-3 w-3', isActive ? 'text-foreground' : 'text-muted-foreground/60')} />
        </button>
      </TableHead>
    );
  }

  // Resolve counterparty names for shared shipments (Model 2 badge).
  const [counterpartyNames, setCounterpartyNames] = useState<
    Record<string, string>
  >({});
  useEffect(() => {
    getLinkableCounterpartiesAction({ accountId }).then((res) => {
      if (res.success) {
        setCounterpartyNames(
          Object.fromEntries(
            res.data.map((c) => [c.relationshipId, c.counterpartyName]),
          ),
        );
      }
    });
  }, [accountId]);

  return (
    <div className="space-y-4">
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="text-muted-foreground text-[11px] uppercase tracking-wide">Purchase Order #</TableHead>
              <TableHead className="text-muted-foreground text-[11px] uppercase tracking-wide">Pick Name</TableHead>
              <TableHead className="text-muted-foreground text-[11px] uppercase tracking-wide">Shipment # (HBL)</TableHead>
              <TableHead className="text-muted-foreground text-[11px] uppercase tracking-wide">Container</TableHead>
              <TableHead className="text-muted-foreground text-[11px] uppercase tracking-wide">Destination</TableHead>
              <TableHead className="text-muted-foreground text-[11px] uppercase tracking-wide">Status</TableHead>
              {renderSortableHeader('etd', 'ETD')}
              <TableHead className="text-muted-foreground text-[11px] uppercase tracking-wide">ATD</TableHead>
              {renderSortableHeader('eta', 'ETA')}
              <TableHead className="text-muted-foreground text-[11px] uppercase tracking-wide">ATA</TableHead>
              {renderSortableHeader('at_risk', 'At Risk')}
              <TableHead className="text-muted-foreground w-12 text-[11px] uppercase tracking-wide">Updated</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shipments.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={12}
                  className="text-muted-foreground py-12 text-center"
                >
                  No shipments found
                </TableCell>
              </TableRow>
            ) : (
              shipments.map((shipment) => {
                const atRiskTier = computeAtRiskTier(
                  shipment.eta,
                  shipment.target_delivery_date,
                  shipment.status,
                );
                const atRiskBufferDays = computeBufferDays(
                  shipment.target_delivery_date,
                  shipment.eta,
                );
                return (
                  <TableRow
                    key={shipment.id}
                    className="hover:bg-muted/50 cursor-pointer"
                    onClick={() => onRowClick(shipment.id)}
                    data-test={`shipment-row-${shipment.id}`}
                  >
                    <TableCell className="font-medium">
                      {shipment.po_link_status === 'matched'
                        ? shipment.po_number
                        : (
                          <PoLinkStatusPill
                            status={shipment.po_link_status}
                            rawPoReference={shipment.raw_po_reference}
                          />
                        )}
                    </TableCell>
                    <TableCell>{shipment.pick_name ?? '--'}</TableCell>
                    <TableCell>
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        {shipment.shipment_number ?? '--'}
                        {shipment.vendor_relationship_id ? (
                          <Badge
                            variant="outline"
                            className="text-[10px]"
                            data-test="shipment-shared-badge"
                          >
                            ↔ {counterpartyNames[shipment.vendor_relationship_id] ?? 'Shared'}
                          </Badge>
                        ) : null}
                      </span>
                    </TableCell>
                    <TableCell>{shipment.container_number ?? '--'}</TableCell>
                    <TableCell>{shipment.destination_location ?? '--'}</TableCell>
                    <TableCell>
                      <Badge variant={STATUS_VARIANTS[shipment.status] ?? 'outline'}>
                        {formatStatus(shipment.status)}
                      </Badge>
                    </TableCell>
                    <TableCell>{formatDate(shipment.etd)}</TableCell>
                    <TableCell>{formatDate(shipment.atd)}</TableCell>
                    <TableCell>{formatDate(shipment.eta)}</TableCell>
                    <TableCell>{formatDate(shipment.ata)}</TableCell>
                    <TableCell>
                      {atRiskTier === null ? (
                        <span className="text-muted-foreground">--</span>
                      ) : (
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span
                                className={cn(
                                  'inline-flex cursor-help items-center rounded-full px-2.5 py-0.5 text-xs font-semibold',
                                  AT_RISK_CLASSES[atRiskTier],
                                )}
                              >
                                {atRiskBufferDays !== null
                                  ? `${atRiskBufferDays}d`
                                  : AT_RISK_LABELS[atRiskTier]}
                              </span>
                            </TooltipTrigger>
                            <TooltipContent side="top" className="max-w-xs">
                              <p className="text-xs">{AT_RISK_LABELS[atRiskTier]}</p>
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      )}
                    </TableCell>
                    {/*
                      Icon-only: this table already carries eleven columns and
                      scrolls horizontally, so the timestamp lives in the
                      tooltip rather than taking a column's worth of width.
                    */}
                    <TableCell className="w-12">
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span
                              className="text-muted-foreground inline-flex cursor-help items-center"
                              data-test="shipment-last-updated"
                            >
                              <Clock className="h-3.5 w-3.5" />
                              <span className="sr-only">
                                Last updated {formatLastUpdated(shipment.last_modified)}
                              </span>
                            </span>
                          </TooltipTrigger>
                          <TooltipContent side="top">
                            <p className="text-xs">
                              Last update on: {formatLastUpdated(shipment.last_modified)}
                            </p>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-muted-foreground text-sm">
            Showing{' '}
            {Math.min((page - 1) * pageSize + 1, totalCount)}–
            {Math.min(page * pageSize, totalCount)} of {totalCount}
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onPageChange(page - 1)}
              disabled={page <= 1}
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
