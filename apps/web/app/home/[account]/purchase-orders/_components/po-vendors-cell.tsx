'use client';

import { useState, useTransition } from 'react';

import { useRouter } from 'next/navigation';
import { ChevronRight } from 'lucide-react';

import { toast } from '@kit/ui/sonner';

import {
  matchedLspCount,
  unmatchedLspsForOptions,
  type LspDirectoryEntry,
  type UnmatchedLspRow,
} from '../_lib/lsp-assign-rows';
import { assignPoToLspAction } from '../_lib/server/po-assignment-actions';
import type { MatchedLaneOption } from '../_lib/server/po-assignment-queries';
import type { PoAssignableInfo } from '../_lib/server/po-assignable-vendors';
import { PoAssignmentStatusBadge } from './po-assignment-status-badge';
import { VendorComparisonDrawer } from './vendor-comparison-drawer';

interface PoVendorsCellProps {
  accountId: string;
  poId: string;
  poNumber: string;
  info?: PoAssignableInfo;
  // The shipper's full LSP directory — lets us list every LSP (matched or not).
  lspDirectory?: LspDirectoryEntry[];
}

export function PoVendorsCell({
  accountId,
  poId,
  poNumber,
  info,
  lspDirectory = [],
}: PoVendorsCellProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [busyLaneId, setBusyLaneId] = useState<string | null>(null);
  const [busyLspId, setBusyLspId] = useState<string | null>(null);

  const status = info?.assignment_status ?? null;
  const options = info?.options ?? [];

  // Already assigned (pending/accepted) -> show status + which LSP it went to.
  if (status) {
    return (
      <div className="flex items-center gap-2" data-test="po-assigned-cell">
        <PoAssignmentStatusBadge status={status} />
        {info?.assigned_lsp_name ? (
          <span className="text-muted-foreground max-w-[12rem] truncate text-sm">
            {info.assigned_lsp_name}
          </span>
        ) : null}
      </div>
    );
  }

  const unmatched = unmatchedLspsForOptions(options, lspDirectory);

  // Nothing to assign to at all (no LSP relationships).
  if (options.length === 0 && unmatched.length === 0) {
    return <span className="text-muted-foreground text-sm">—</span>;
  }

  const refreshAfterAssign = (label: string, ok: boolean, error?: string) => {
    if (ok) {
      toast.success(`${poNumber} assigned to ${label}`);
      setOpen(false);
      router.refresh();
    } else {
      toast.error(error ?? 'Failed to assign');
    }
  };

  const handleAssign = (option: MatchedLaneOption) => {
    setBusyLaneId(option.lane_pair_id);
    startTransition(async () => {
      const result = await assignPoToLspAction({
        accountId,
        purchaseOrderId: poId,
        lspAccountId: option.lsp_account_id,
        vendorRelationshipId: option.vendor_relationship_id ?? undefined,
        rateCardId: option.rate_card_id,
        lanePairId: option.lane_pair_id,
      });
      setBusyLaneId(null);
      refreshAfterAssign(option.lsp_name, result.success, result.error);
    });
  };

  // Assign an LSP with no matching lane — lane/rate left null.
  const handleAssignLsp = (row: UnmatchedLspRow) => {
    setBusyLspId(row.lsp_account_id);
    startTransition(async () => {
      const result = await assignPoToLspAction({
        accountId,
        purchaseOrderId: poId,
        lspAccountId: row.lsp_account_id,
        vendorRelationshipId: row.vendor_relationship_id ?? undefined,
        rateCardId: null,
        lanePairId: null,
      });
      setBusyLspId(null);
      refreshAfterAssign(row.lsp_name, result.success, result.error);
    });
  };

  const totalLsps = matchedLspCount(options) + unmatched.length;
  const matched = matchedLspCount(options);
  const best =
    info?.best_total != null
      ? ` · from ${info.best_currency ?? ''} ${info.best_total.toLocaleString()}`
      : '';

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className="text-primary hover:bg-muted/60 flex items-center gap-1 rounded px-2 py-1 text-sm"
        data-test="po-vendors-cell-trigger"
      >
        <span>
          {totalLsps} LSP{totalLsps === 1 ? '' : 's'}
          {matched > 0 ? ` · ${matched} matched` : ''}
          {best}
        </span>
        <ChevronRight className="h-3 w-3" />
      </button>

      <VendorComparisonDrawer
        open={open}
        onOpenChange={setOpen}
        title={`Assign ${poNumber} to an LSP`}
        subtitle={info?.route_label ?? undefined}
        options={options}
        actionLabel="Assign"
        onAction={handleAssign}
        busyLaneId={busyLaneId}
        unmatchedLsps={unmatched}
        onAssignLsp={handleAssignLsp}
        busyLspId={busyLspId}
        disabled={isPending}
      />
    </>
  );
}
