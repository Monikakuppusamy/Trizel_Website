'use client';

// Test selectors emitted at runtime:
//   data-test="unmatched-pos-table"
//   data-test="unmatched-pos-row-<shipmentId>"
//   data-test="unmatched-pos-confirm-<shipmentId>"
//   data-test="unmatched-pos-empty-state"
import { useState, useTransition } from 'react';

import { Loader2 } from 'lucide-react';

import { Button } from '@kit/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { toast } from '@kit/ui/sonner';
import { Trans } from '@kit/ui/trans';

import { resolvePoMapping } from '../_lib/server/mapping-actions';

import { PoAutocompleteCombobox } from './po-autocomplete-combobox';
import { PoLinkStatusPill } from './po-link-status-pill';

export type UnmatchedRow = {
  id: string;
  shipment_number: string | null;
  po_link_status: 'matched' | 'unmatched' | 'no_po';
  raw_po_reference: string | null;
  eta: string | null;
  container_number: string | null;
};

interface UnmatchedPosTableProps {
  accountId: string;
  rows: UnmatchedRow[];
}

type RowSelection = { id: string; po_number: string };

/**
 * Phase 46 Plan 04 (POOPT-MAP-01..03) — UnmatchedPosTable
 *
 * Per-row state map (D-05): selectedPoByRow keyed by shipmentId. Confirm is
 * disabled until that row's selection is non-null. Per-row pending (D-07):
 * pendingRowId allows other rows to remain interactive.
 *
 * NOTE: Plan 46-05 will add a `mappingMode` prop to PoAutocompleteCombobox
 * to suppress the free-text fallback. Until that lands, this table relies
 * solely on the Confirm-disabled gate (D-05) for "must-pick-real-PO"
 * enforcement and ignores any free-text emission (selectedPoId === null
 * branch in onValueChange).
 */
export function UnmatchedPosTable({
  accountId,
  rows: initialRows,
}: UnmatchedPosTableProps) {
  const [rows, setRows] = useState(initialRows);
  const [selectedPoByRow, setSelectedPoByRow] = useState<
    Record<string, RowSelection | null>
  >({});
  const [pendingRowId, setPendingRowId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const handleConfirm = (shipmentId: string) => {
    const selected = selectedPoByRow[shipmentId];
    if (!selected) return;

    setPendingRowId(shipmentId);

    startTransition(async () => {
      try {
        await resolvePoMapping({
          accountId,
          shipmentId,
          purchaseOrderId: selected.id,
        });

        toast.success('Shipment mapped to PO.');

        // Optimistic local-state removal (D-04). The server action
        // revalidatePath() will reconcile on next render.
        setRows((prev) => prev.filter((r) => r.id !== shipmentId));
      } catch (err) {
        toast.error(
          `Could not map shipment: ${
            err instanceof Error ? err.message : 'Unknown error'
          }`,
        );
      } finally {
        setPendingRowId(null);
      }
    });
  };

  if (rows.length === 0) {
    return (
      <div
        className="flex w-full justify-center p-12"
        data-test="unmatched-pos-empty-state"
      >
        <p className="text-muted-foreground text-sm">
          <Trans
            i18nKey="teams:unmatchedPos.emptyState"
            defaults="All shipments are mapped to a PO."
          />
        </p>
      </div>
    );
  }

  return (
    <Table data-test="unmatched-pos-table">
      <TableHeader>
        <TableRow>
          <TableHead>
            <Trans
              i18nKey="teams:unmatchedPos.col.shipment"
              defaults="Shipment"
            />
          </TableHead>
          <TableHead>
            <Trans
              i18nKey="teams:unmatchedPos.col.status"
              defaults="Status"
            />
          </TableHead>
          <TableHead>
            <Trans
              i18nKey="teams:unmatchedPos.col.rawPo"
              defaults="Raw PO"
            />
          </TableHead>
          <TableHead>
            <Trans i18nKey="teams:unmatchedPos.col.eta" defaults="ETA" />
          </TableHead>
          <TableHead>
            <Trans
              i18nKey="teams:unmatchedPos.col.container"
              defaults="Container"
            />
          </TableHead>
          <TableHead>
            <Trans
              i18nKey="teams:unmatchedPos.col.assignPo"
              defaults="Assign PO"
            />
          </TableHead>
          <TableHead>
            <Trans
              i18nKey="teams:unmatchedPos.col.action"
              defaults="Action"
            />
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const selected = selectedPoByRow[row.id] ?? null;
          const isPending = pendingRowId === row.id;
          const isDisabled = !selected || isPending;

          return (
            <TableRow
              key={row.id}
              data-test={`unmatched-pos-row-${row.id}`}
            >
              <TableCell>{row.shipment_number ?? '—'}</TableCell>
              <TableCell>
                <PoLinkStatusPill
                  status={row.po_link_status}
                  rawPoReference={row.raw_po_reference}
                />
              </TableCell>
              <TableCell>{row.raw_po_reference ?? '—'}</TableCell>
              <TableCell>{row.eta ?? '—'}</TableCell>
              <TableCell>{row.container_number ?? '—'}</TableCell>
              <TableCell>
                <PoAutocompleteCombobox
                  accountId={accountId}
                  value={selected?.po_number ?? ''}
                  selectedPoId={selected?.id ?? null}
                  mappingMode
                  onValueChange={(poNumber, poId) => {
                    setSelectedPoByRow((prev) => ({
                      ...prev,
                      [row.id]: poId
                        ? { id: poId, po_number: poNumber }
                        : null,
                    }));
                  }}
                  disabled={isPending}
                />
              </TableCell>
              <TableCell>
                <Button
                  type="button"
                  size="sm"
                  disabled={isDisabled}
                  onClick={() => handleConfirm(row.id)}
                  data-test={"unmatched-pos-confirm-" + row.id}
                >
                  {isPending ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : null}
                  <Trans
                    i18nKey="teams:unmatchedPos.confirm"
                    defaults="Confirm"
                  />
                </Button>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
