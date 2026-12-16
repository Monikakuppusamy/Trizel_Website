'use client';

import { useState, useTransition } from 'react';

import { useRouter } from 'next/navigation';
import { X } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { toast } from '@kit/ui/sonner';

import {
  lspLevelRows,
  unmatchedLspsForOptions,
  type LspDirectoryEntry,
  type UnmatchedLspRow,
} from '../_lib/lsp-assign-rows';
import { bulkAssignPosToLspAction } from '../_lib/server/po-bulk-assignment-actions';
import type { MatchedLaneOption } from '../_lib/server/po-assignment-queries';
import { VendorComparisonDrawer } from './vendor-comparison-drawer';

interface PoBulkAssignBarProps {
  accountId: string;
  count: number;
  selectedIds: string[];
  sameRoute: boolean;
  sharedOptions: MatchedLaneOption[];
  lspDirectory?: LspDirectoryEntry[];
  onClear: () => void;
}

export function PoBulkAssignBar({
  accountId,
  count,
  selectedIds,
  sameRoute,
  sharedOptions,
  lspDirectory = [],
  onClear,
}: PoBulkAssignBarProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [busyLaneId, setBusyLaneId] = useState<string | null>(null);
  const [busyLspId, setBusyLspId] = useState<string | null>(null);

  if (count === 0) return null;

  // Same route across the selection -> full per-lane comparison + the LSPs with
  // no matching lane. Mixed routes -> lanes aren't comparable, so show every LSP
  // at LSP level (assign with no lane).
  const matchedOptions = sameRoute ? sharedOptions : [];
  const unmatched: UnmatchedLspRow[] = sameRoute
    ? unmatchedLspsForOptions(sharedOptions, lspDirectory)
    : lspLevelRows(lspDirectory);

  const canAssign = lspDirectory.length > 0 || matchedOptions.length > 0;

  const finish = (
    label: string,
    ok: boolean,
    data?: { assigned: number; skipped: unknown[] },
    error?: string,
  ) => {
    if (ok) {
      const { assigned, skipped } = data ?? { assigned: 0, skipped: [] };
      toast.success(
        `Assigned ${assigned} PO${assigned === 1 ? '' : 's'} to ${label}` +
          (skipped.length ? ` · ${skipped.length} skipped` : ''),
      );
      setOpen(false);
      onClear();
      router.refresh();
    } else {
      toast.error(error ?? 'Failed to assign');
    }
  };

  const handleBulkAssign = (option: MatchedLaneOption) => {
    setBusyLaneId(option.lane_pair_id);
    startTransition(async () => {
      const result = await bulkAssignPosToLspAction({
        accountId,
        purchaseOrderIds: selectedIds,
        lspAccountId: option.lsp_account_id,
        vendorRelationshipId: option.vendor_relationship_id ?? undefined,
        rateCardId: option.rate_card_id,
        lanePairId: option.lane_pair_id,
      });
      setBusyLaneId(null);
      finish(option.lsp_name, result.success, result.data, result.error);
    });
  };

  // Assign all selected POs to an LSP with no specific lane (no match / mixed route).
  const handleBulkAssignLsp = (row: UnmatchedLspRow) => {
    setBusyLspId(row.lsp_account_id);
    startTransition(async () => {
      const result = await bulkAssignPosToLspAction({
        accountId,
        purchaseOrderIds: selectedIds,
        lspAccountId: row.lsp_account_id,
        vendorRelationshipId: row.vendor_relationship_id ?? undefined,
        rateCardId: null,
        lanePairId: null,
      });
      setBusyLspId(null);
      finish(row.lsp_name, result.success, result.data, result.error);
    });
  };

  const subtitle = sameRoute
    ? 'The chosen lane is applied to every selected PO on this route.'
    : 'Selected POs span different routes — assign all of them to one LSP (no specific lane).';

  return (
    <>
      <div
        className="bg-background fixed inset-x-0 bottom-0 z-40 border-t px-4 py-3 shadow-lg"
        data-test="po-bulk-assign-bar"
      >
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3">
          <span className="text-sm font-medium">
            {count} PO{count === 1 ? '' : 's'} selected
          </span>

          <div className="flex-1" />

          <Button variant="ghost" size="sm" onClick={onClear}>
            <X className="mr-1 h-4 w-4" /> Clear
          </Button>
          <Button
            size="sm"
            disabled={!canAssign || isPending}
            onClick={() => setOpen(true)}
            data-test="po-bulk-compare-btn"
          >
            Compare &amp; assign LSP
          </Button>
        </div>
      </div>

      <VendorComparisonDrawer
        open={open}
        onOpenChange={setOpen}
        title={`Assign ${count} POs to an LSP`}
        subtitle={subtitle}
        options={matchedOptions}
        actionLabel={`Assign to ${count} POs`}
        onAction={handleBulkAssign}
        busyLaneId={busyLaneId}
        unmatchedLsps={unmatched}
        onAssignLsp={handleBulkAssignLsp}
        busyLspId={busyLspId}
        disabled={isPending}
      />
    </>
  );
}
