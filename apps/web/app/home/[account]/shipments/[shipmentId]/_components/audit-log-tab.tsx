'use client';

import { useEffect, useState, useTransition } from 'react';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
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
  fetchAuditLogAction,
  type AuditLogEntry,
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

/** Convert snake_case field name to "Title Case With Spaces" */
function humanizeFieldName(field: string): string {
  return field
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

// ----------------------------------------------------------------
// Component
// ----------------------------------------------------------------

interface AuditLogTabProps {
  shipmentId: string;
  accountId: string;
}

export function AuditLogTab({ shipmentId, accountId }: AuditLogTabProps) {
  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  // Initial load on mount
  useEffect(() => {
    setIsLoading(true);
    startTransition(async () => {
      try {
        const result = await fetchAuditLogAction({
          shipmentId,
          accountId,
          offset: 0,
          limit: 20,
        });
        setEntries(result.entries);
        setHasMore(result.hasMore);
      } catch (_err) {
        // Error silently — empty state shown
      } finally {
        setIsLoading(false);
      }
    });
  }, [shipmentId, accountId]);

  // Load more handler — appends next page
  function handleLoadMore() {
    startTransition(async () => {
      try {
        const result = await fetchAuditLogAction({
          shipmentId,
          accountId,
          offset: entries.length,
          limit: 20,
        });
        setEntries((prev) => [...prev, ...result.entries]);
        setHasMore(result.hasMore);
      } catch (_err) {
        // Error silently
      }
    });
  }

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
        data-test="audit-log-tab"
      >
        No changes recorded yet.
      </div>
    );
  }

  return (
    <div data-test="audit-log-tab">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Date</TableHead>
            <TableHead>User</TableHead>
            <TableHead>Field Changed</TableHead>
            <TableHead>Old Value</TableHead>
            <TableHead>New Value</TableHead>
            <TableHead>Reason</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {entries.map((entry) => (
            <TableRow key={entry.id}>
              {/* Date */}
              <TableCell className="whitespace-nowrap text-sm">
                {formatTimestamp(entry.createdAt)}
              </TableCell>

              {/* User + source badge */}
              <TableCell className="text-sm">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span>{entry.changedByName ?? 'Unknown'}</span>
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
                </div>
              </TableCell>

              {/* Field */}
              <TableCell className="text-sm">
                {humanizeFieldName(entry.fieldName)}
              </TableCell>

              {/* Old value */}
              <TableCell className="text-muted-foreground text-sm">
                {entry.oldValue || '—'}
              </TableCell>

              {/* New value */}
              <TableCell className="text-sm">{entry.newValue || '—'}</TableCell>

              {/* Reason */}
              <TableCell className="text-muted-foreground text-sm">
                {entry.reason || '—'}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {/* Load more */}
      {hasMore && (
        <div className="mt-4 flex justify-center">
          <Button
            variant="outline"
            size="sm"
            onClick={handleLoadMore}
            disabled={isPending}
            data-test="load-more-audit"
          >
            {isPending ? (
              <>
                <Spinner className="mr-2 h-4 w-4" />
                Loading…
              </>
            ) : (
              'Load more'
            )}
          </Button>
        </div>
      )}
    </div>
  );
}
