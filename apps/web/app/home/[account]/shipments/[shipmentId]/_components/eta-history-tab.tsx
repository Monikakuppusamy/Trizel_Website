'use client';

import { useEffect, useState, useTransition } from 'react';
import { Badge } from '@kit/ui/badge';
import { Spinner } from '@kit/ui/spinner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import {
  fetchEtaHistoryAction,
  type EtaHistoryEntry,
} from '../_lib/server/shipment-detail-actions';

// ----------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------

/** Format ISO timestamp to "DD Mon YYYY HH:mm" */
function formatTimestamp(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-AU', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/** Format date string (YYYY-MM-DD) to "DD Mon YYYY" */
function formatDate(dateStr: string | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr + 'T00:00:00');
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-AU', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

// ----------------------------------------------------------------
// Component
// ----------------------------------------------------------------

interface EtaHistoryTabProps {
  shipmentId: string;
  accountId: string;
}

export function EtaHistoryTab({ shipmentId, accountId }: EtaHistoryTabProps) {
  const [entries, setEntries] = useState<EtaHistoryEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [, startTransition] = useTransition();

  useEffect(() => {
    setIsLoading(true);
    startTransition(async () => {
      try {
        const result = await fetchEtaHistoryAction({ shipmentId, accountId });
        setEntries(result);
      } catch (_err) {
        // Error silently — empty state shown
      } finally {
        setIsLoading(false);
      }
    });
  }, [shipmentId, accountId]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Spinner className="h-6 w-6" />
      </div>
    );
  }

  if (entries.length === 0) {
    return (
      <div
        className="text-muted-foreground rounded-lg border border-dashed p-8 text-center text-sm"
        data-test="eta-history-tab"
      >
        No ETA/ETD changes recorded yet.
      </div>
    );
  }

  return (
    <div data-test="eta-history-tab">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Date Changed</TableHead>
            <TableHead>Field</TableHead>
            <TableHead>Previous Value</TableHead>
            <TableHead>New Value</TableHead>
            <TableHead>Changed By</TableHead>
            <TableHead>Source</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {entries.map((entry) => (
            <TableRow key={entry.id}>
              {/* Date changed */}
              <TableCell className="whitespace-nowrap text-sm">
                {formatTimestamp(entry.createdAt)}
              </TableCell>

              {/* Field (ETD or ETA) */}
              <TableCell className="text-sm font-semibold">
                {entry.fieldName.toUpperCase()}
              </TableCell>

              {/* Previous value */}
              <TableCell className="text-muted-foreground text-sm">
                {entry.isInitial ? (
                  <Badge variant="outline" className="text-xs">
                    Initial
                  </Badge>
                ) : (
                  formatDate(entry.previousValue)
                )}
              </TableCell>

              {/* New value */}
              <TableCell className="text-sm">{formatDate(entry.newValue)}</TableCell>

              {/* Changed by */}
              <TableCell className="text-sm">
                {entry.changedByName ?? 'Unknown'}
              </TableCell>

              {/* Source badge */}
              <TableCell className="text-sm">
                {entry.changeSource === 'system' && (
                  <Badge variant="secondary" className="text-xs">
                    System
                  </Badge>
                )}
                {entry.changeSource === 'template' && (
                  <Badge variant="outline" className="text-xs">
                    Template
                  </Badge>
                )}
                {entry.changeSource === 'manual' && (
                  <span className="text-muted-foreground text-xs">Manual</span>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
