'use client';

import { useState } from 'react';

import { ChevronDown, ChevronRight } from 'lucide-react';

import { Badge } from '@kit/ui/badge';

import type { PoAuditLogEntry } from '../_lib/po-schemas';

const dateFormatter = new Intl.DateTimeFormat('en-AU', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function formatDate(isoString: string): string {
  try {
    return dateFormatter.format(new Date(isoString));
  } catch {
    return isoString;
  }
}

function toTitleCase(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function humanizeFieldName(fieldName: string): string {
  // Special cases
  if (fieldName === 'po_number') return 'PO Number';
  if (fieldName === 'store_name') return 'Store Name';
  if (fieldName === 'store_number') return 'Store Number';

  return fieldName
    .split('_')
    .map((word) => toTitleCase(word))
    .join(' ');
}

function formatChange(entry: PoAuditLogEntry): string {
  if (entry.field_name === 'status') {
    const oldVal = entry.old_value ? toTitleCase(entry.old_value) : '—';
    const newVal = entry.new_value ? toTitleCase(entry.new_value) : '—';
    return `Status: ${oldVal} → ${newVal}`;
  }
  return `${humanizeFieldName(entry.field_name)} updated`;
}

interface PoAuditTrailProps {
  entries: PoAuditLogEntry[];
}

export function PoAuditTrail({ entries }: PoAuditTrailProps) {
  // Collapsed by default
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <div className="rounded-md border">
      {/* Header toggle */}
      <div
        className="cursor-pointer flex items-center gap-2 py-3 px-4"
        onClick={() => setIsExpanded((prev) => !prev)}
        data-test="po-audit-toggle"
      >
        {isExpanded ? (
          <ChevronDown className="h-4 w-4 shrink-0" />
        ) : (
          <ChevronRight className="h-4 w-4 shrink-0" />
        )}
        <span className="font-semibold text-sm">Change History</span>
        <Badge variant="secondary">{entries.length}</Badge>
      </div>

      {/* Expanded content */}
      {isExpanded && (
        <>
          {entries.length === 0 ? (
            <p className="text-muted-foreground rounded-lg border border-dashed m-4 p-8 text-center text-sm">
              No changes recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto border-t">
              <table className="w-full text-sm" data-test="po-audit-table">
                <thead>
                  <tr className="border-b">
                    <th className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground px-4 py-2 text-left w-44">
                      Date
                    </th>
                    <th className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground px-4 py-2 text-left w-40">
                      User
                    </th>
                    <th className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground px-4 py-2 text-left">
                      Change
                    </th>
                    <th className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground px-4 py-2 text-left w-24">
                      Source
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => (
                    <tr
                      key={entry.id}
                      className="border-b last:border-b-0"
                      data-test="po-audit-row"
                    >
                      <td className="px-4 py-2 text-sm w-44">
                        {formatDate(entry.created_at)}
                      </td>
                      <td className="px-4 py-2 text-sm w-40">
                        {entry.changed_by_name ??
                          entry.changed_by_email ??
                          'System'}
                      </td>
                      <td className="px-4 py-2 text-sm">
                        {formatChange(entry)}
                      </td>
                      <td className="px-4 py-2 w-24">
                        {entry.change_source === 'system' ? (
                          <Badge variant="secondary">system</Badge>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
