'use client';

import { Ship } from 'lucide-react';

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@kit/ui/sheet';

import type { UnmatchedLspRow } from '../_lib/lsp-assign-rows';
import type { MatchedLaneOption } from '../_lib/server/po-assignment-queries';
import { UnmatchedLspList } from './unmatched-lsp-list';
import { VendorCompareTable } from './vendor-compare-table';

interface VendorComparisonDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  options: MatchedLaneOption[];
  actionLabel: string;
  onAction: (option: MatchedLaneOption) => void;
  busyLaneId?: string | null;
  disabled?: boolean;
  // "Assign ANY LSP": LSPs with no comparable lane for this PO/selection. Still
  // assignable (lane = null).
  unmatchedLsps?: UnmatchedLspRow[];
  onAssignLsp?: (row: UnmatchedLspRow) => void;
  busyLspId?: string | null;
}

/**
 * Slide-over panel that hosts the sortable vendor-lane comparison plus the list
 * of LSPs with no matching lane. Used by both the per-row "Vendors" cell and the
 * bulk action bar.
 */
export function VendorComparisonDrawer({
  open,
  onOpenChange,
  title,
  subtitle,
  options,
  actionLabel,
  onAction,
  busyLaneId,
  disabled,
  unmatchedLsps = [],
  onAssignLsp,
  busyLspId,
}: VendorComparisonDrawerProps) {
  const hasMatched = options.length > 0;
  const hasUnmatched = unmatchedLsps.length > 0 && Boolean(onAssignLsp);
  const isEmpty = !hasMatched && !hasUnmatched;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full overflow-y-auto sm:max-w-xl"
        data-test="vendor-comparison-drawer"
      >
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          {subtitle ? <SheetDescription>{subtitle}</SheetDescription> : null}
        </SheetHeader>

        <div className="mt-4 flex flex-col gap-5">
          {isEmpty ? (
            <div className="py-12 text-center">
              <Ship className="text-muted-foreground mx-auto mb-3 h-8 w-8" />
              <p className="text-sm font-medium">No LSPs available</p>
              <p className="text-muted-foreground mt-1 text-sm">
                Add an LSP relationship to assign this purchase order.
              </p>
            </div>
          ) : null}

          {hasMatched ? (
            <VendorCompareTable
              options={options}
              actionLabel={actionLabel}
              onAction={onAction}
              busyLaneId={busyLaneId}
              disabled={disabled}
            />
          ) : null}

          {hasUnmatched ? (
            <div className="flex flex-col gap-2">
              {hasMatched ? (
                <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
                  Other LSPs
                </p>
              ) : null}
              <UnmatchedLspList
                rows={unmatchedLsps}
                actionLabel={actionLabel}
                onAssign={onAssignLsp!}
                busyLspId={busyLspId}
                disabled={disabled}
              />
            </div>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
