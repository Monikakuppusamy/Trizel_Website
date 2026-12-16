'use client';

import { Ship } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { If } from '@kit/ui/if';
import { Spinner } from '@kit/ui/spinner';

import type { UnmatchedLspRow, UnmatchedRateStatus } from '../_lib/lsp-assign-rows';

interface UnmatchedLspListProps {
  rows: UnmatchedLspRow[];
  actionLabel: string;
  onAssign: (row: UnmatchedLspRow) => void;
  busyLspId?: string | null;
  disabled?: boolean;
}

const HINTS: Record<UnmatchedRateStatus, string> = {
  no_match_for_route: 'No rate for this route',
  no_rate_card: 'No rate card on file',
  rates_by_route: 'Rates vary by route — assign at LSP level',
};

/**
 * Lists LSPs the shipper can assign without a comparable lane (no matching rate,
 * no rate card, or a mixed-route bulk selection). Each is still assignable; the
 * assignment is recorded with lane = null.
 */
export function UnmatchedLspList({
  rows,
  actionLabel,
  onAssign,
  busyLspId,
  disabled,
}: UnmatchedLspListProps) {
  if (rows.length === 0) return null;

  return (
    <div className="flex flex-col gap-2" data-test="unmatched-lsp-list">
      {rows.map((row) => {
        const busy = busyLspId === row.lsp_account_id;
        return (
          <div
            key={row.lsp_account_id}
            className="flex items-center justify-between gap-3 rounded-lg border border-dashed p-3"
            data-test="unmatched-lsp-row"
          >
            <div className="flex min-w-0 items-center gap-2">
              <Ship className="text-muted-foreground h-4 w-4 shrink-0" />
              <div className="min-w-0">
                <p className="truncate font-medium">{row.lsp_name}</p>
                <p className="text-muted-foreground text-xs">
                  {HINTS[row.rate_status]}
                </p>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={disabled || busy}
              onClick={() => onAssign(row)}
              data-test="unmatched-lsp-assign"
            >
              <If condition={busy}>
                <Spinner className="mr-2 h-4 w-4" />
              </If>
              {actionLabel}
            </Button>
          </div>
        );
      })}
    </div>
  );
}
